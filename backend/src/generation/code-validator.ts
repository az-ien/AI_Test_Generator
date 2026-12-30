import fs from "node:fs/promises";
import path from "node:path";
import { prisma } from "../database/prisma.js";
import { runCommand } from "../execution/spawn-command.js";

export interface ValidationResult {
  ok: boolean;
  errors: string[];
}

export async function validateGeneratedProject(projectId: string, projectDir: string): Promise<ValidationResult> {
  const errors: string[] = [];
  const files = await prisma.generatedFile.findMany({ where: { projectId } });

  if (!files.some((file) => file.fileName === "playwright.config.ts")) {
    errors.push("Missing playwright.config.ts");
  }
  if (!files.some((file) => file.fileName.startsWith("tests/") && file.fileName.endsWith(".spec.ts"))) {
    errors.push("No Playwright spec files were generated.");
  }

  for (const file of files.filter((item) => item.fileName.endsWith(".ts"))) {
    if (file.sourceCode.includes("from '../pages/") || file.sourceCode.includes('from "./pages/')) {
      const importMatch = file.sourceCode.match(/from ['"](\.\.?\/[^'"]+)['"]/g) ?? [];
      for (const statement of importMatch) {
        const relative = statement.replace(/from ['"]/, "").replace(/['"]$/, "");
        const resolved = path.resolve(path.dirname(path.join(projectDir, file.fileName)), `${relative}.ts`);
        try {
          await fs.access(resolved);
        } catch {
          const alt = resolved.replace(/\.ts$/, ".tsx");
          try {
            await fs.access(alt);
          } catch {
            errors.push(`${file.fileName} imports missing module ${relative}`);
          }
        }
      }
    }
    if (!file.sourceCode.includes("test(") && file.fileName.endsWith(".spec.ts")) {
      errors.push(`${file.fileName} does not contain a Playwright test.`);
    }
  }

  const install = await runCommand("npm", ["install", "--no-fund", "--no-audit"], projectDir, 120000);
  if (install.code !== 0) {
    errors.push(`npm install failed: ${install.output.slice(-1500)}`);
    return { ok: false, errors };
  }

  const tsc = await runCommand("npx", ["tsc", "--noEmit", "-p", "tsconfig.json"], projectDir, 60000);
  if (tsc.code !== 0) {
    errors.push(`TypeScript compilation failed: ${tsc.output.slice(-2000)}`);
  }

  return { ok: errors.length === 0, errors };
}
