import fs from "node:fs/promises";
import path from "node:path";
import { config } from "../config.js";
import { prisma } from "../database/prisma.js";
import { assertSafeRelativePath, sanitizeGeneratedSource } from "../security/execution-sandbox.js";
import type { ExplorationResult, TestStep } from "../types.js";
import { locatorExpression } from "./locator.js";
import { generatePageObjects } from "./page-object-generator.js";

interface StoredCase {
  id: string;
  caseId: string;
  title: string;
  steps: string;
  expectedResult: string;
  associatedPage: string;
  approvalStatus: string;
}

function renderStep(step: TestStep): string {
  const locator = locatorExpression(step.locator);
  switch (step.action) {
    case "goto":
      return `    await page.goto(${JSON.stringify(step.value ?? step.pageUrl ?? "/")});`;
    case "fill":
      return `    await ${locator}.fill(${JSON.stringify(step.value ?? "")});`;
    case "click":
      return `    await ${locator}.click();`;
    case "select":
      return `    await ${locator}.selectOption(${JSON.stringify(step.value ?? "")});`;
    case "expectVisible":
      return `    await expect(${locator}).toBeVisible();`;
    case "expectUrl":
      return `    await expect(page).toHaveURL(${JSON.stringify(step.value ?? "")});`;
    case "expectText":
      return `    await expect(page.getByText(${JSON.stringify(step.value ?? "")}, { exact: false })).toBeVisible();`;
    case "expectTitle":
      return `    await expect(page).toHaveTitle(${JSON.stringify(step.value ?? "")});`;
    default:
      return `    // Unsupported step omitted`;
  }
}

function specFileName(associatedPage: string): string {
  try {
    const segment = new URL(associatedPage).pathname.split("/").filter(Boolean).pop() ?? "site";
    return `tests/${segment.replace(/\.html?$/i, "").replace(/[^a-zA-Z0-9]+/g, "-").toLowerCase() || "site"}.spec.ts`;
  } catch {
    return "tests/site.spec.ts";
  }
}

export async function generateProjectCode(projectId: string, testCaseIds?: string[]) {
  const project = await prisma.project.findUnique({ where: { id: projectId } });
  if (!project) throw new Error("Project not found.");

  const scan = await prisma.websiteScan.findFirst({
    where: { projectId, status: "completed" },
    orderBy: { completedAt: "desc" },
  });
  if (!scan) throw new Error("A completed scan is required before generating code.");

  const cases = (await prisma.testCase.findMany({
    where: {
      projectId,
      approvalStatus: "approved",
      ...(testCaseIds && testCaseIds.length > 0 ? { id: { in: testCaseIds } } : {}),
    },
    orderBy: { caseId: "asc" },
  })) as StoredCase[];

  if (cases.length === 0) {
    throw new Error("Approve at least one test case before generating code.");
  }

  const exploration = JSON.parse(scan.metadata) as ExplorationResult;
  const pageObjects = generatePageObjects(exploration);
  const files = new Map<string, string>();

  files.set(
    "package.json",
    JSON.stringify(
      {
        name: `${project.name.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "generated"}-playwright`,
        version: "1.0.0",
        private: true,
        scripts: {
          test: "playwright test",
          "test:headed": "playwright test --headed",
        },
        devDependencies: {
          "@playwright/test": "^1.51.0",
          "@types/node": "^22.13.10",
          typescript: "^5.8.2",
        },
      },
      null,
      2,
    ),
  );

  files.set(
    "tsconfig.json",
    JSON.stringify(
      {
        compilerOptions: {
          target: "ES2022",
          module: "commonjs",
          moduleResolution: "node",
          strict: true,
          esModuleInterop: true,
          skipLibCheck: true,
          types: ["node"],
        },
        include: ["**/*.ts"],
      },
      null,
      2,
    ),
  );

  files.set(
    "playwright.config.ts",
    `import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './tests',
  fullyParallel: false,
  retries: 0,
  timeout: 30000,
  reporter: [['list'], ['json', { outputFile: 'reports/results.json' }], ['html', { open: 'never', outputFolder: 'playwright-report' }]],
  use: {
    baseURL: ${JSON.stringify(project.url)},
    trace: 'on',
    screenshot: 'only-on-failure',
    video: 'off',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
`,
  );

  files.set(
    "fixtures/test-fixtures.ts",
    `import { test as base, expect } from '@playwright/test';

type Fixtures = {
  startUrl: string;
};

export const test = base.extend<Fixtures>({
  startUrl: ${JSON.stringify(project.url)},
});

export { expect };
`,
  );

  const credentialPage = exploration.pages.find((page) => page.credentialHints.some((hint) => hint.username && hint.password));
  const hint = credentialPage?.credentialHints.find((item) => item.username && item.password);
  files.set(
    "test-data/test-data.ts",
    `export const testData = {
  startUrl: ${JSON.stringify(project.url)},
  credentials: ${JSON.stringify(hint ? { username: hint.username, password: hint.password } : {})},
  invalidUser: { username: 'invalid_user', password: 'invalid_password' },
};
`,
  );

  files.set(
    "README.md",
    `# Generated Playwright TypeScript project

Target: ${project.url}

## Setup

\`\`\`bash
npm install
npx playwright install chromium
npx playwright test
\`\`\`

This project was generated from approved, evidence-based test cases. Review locators before using it against production systems.
`,
  );

  for (const pageObject of pageObjects) {
    files.set(pageObject.fileName, pageObject.source);
  }

  const grouped = new Map<string, StoredCase[]>();
  for (const testCase of cases) {
    const fileName = specFileName(testCase.associatedPage || project.url);
    grouped.set(fileName, [...(grouped.get(fileName) ?? []), testCase]);
  }

  for (const [fileName, group] of grouped) {
    const body = group
      .map((testCase) => {
        const steps = (JSON.parse(testCase.steps) as TestStep[]).map(renderStep).join("\n");
        return `  test(${JSON.stringify(`${testCase.caseId} ${testCase.title}`)}, async ({ page }) => {
${steps}
  });`;
      })
      .join("\n\n");

    files.set(
      fileName,
      `import { test, expect } from '../fixtures/test-fixtures';

test.describe(${JSON.stringify(fileName)}, () => {
${body}
});
`,
    );
  }

  const projectDir = path.join(config.generatedProjectsDir, projectId);
  await fs.rm(projectDir, { recursive: true, force: true });
  await fs.mkdir(projectDir, { recursive: true });

  await prisma.generatedFile.deleteMany({ where: { projectId } });

  for (const [fileName, source] of files) {
    assertSafeRelativePath(fileName);
    const sanitized = fileName.endsWith(".ts") ? sanitizeGeneratedSource(source) : source;
    const fullPath = path.join(projectDir, fileName);
    await fs.mkdir(path.dirname(fullPath), { recursive: true });
    await fs.writeFile(fullPath, sanitized, "utf8");
    await prisma.generatedFile.create({
      data: { projectId, fileName, sourceCode: sanitized },
    });
  }

  return {
    projectDir,
    files: [...files.entries()].map(([fileName, sourceCode]) => ({ fileName, sourceCode })),
  };
}
