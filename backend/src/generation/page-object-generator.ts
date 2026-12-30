import type { ExplorationResult, PageSnapshot } from "../types.js";
import { fileSlug, locatorExpression, pageClassName } from "./locator.js";

export interface PageObjectFile {
  className: string;
  fileName: string;
  url: string;
  source: string;
}

function uniqueName(base: string, used: Set<string>): string {
  let name = base || "element";
  let i = 2;
  while (used.has(name)) {
    name = `${base}${i}`;
    i += 1;
  }
  used.add(name);
  return name;
}

function methodName(label: string, prefix: string): string {
  const cleaned = label.replace(/[^a-zA-Z0-9]+/g, " ").trim();
  const parts = cleaned.split(" ").filter(Boolean);
  const camel = parts
    .map((part, index) => (index === 0 ? part.toLowerCase() : part.charAt(0).toUpperCase() + part.slice(1).toLowerCase()))
    .join("");
  return `${prefix}${camel.charAt(0).toUpperCase()}${camel.slice(1) || "Element"}`;
}

export function generatePageObjects(exploration: ExplorationResult): PageObjectFile[] {
  const usedFiles = new Set<string>();
  return exploration.pages.map((page) => generatePageObject(page, usedFiles));
}

function generatePageObject(page: PageSnapshot, usedFiles: Set<string>): PageObjectFile {
  const className = `${pageClassName(page.url, page.title)}Page`;
  let fileName = `pages/${fileSlug(className.replace(/Page$/, ""))}.page.ts`;
  let suffix = 2;
  while (usedFiles.has(fileName)) {
    fileName = `pages/${fileSlug(className.replace(/Page$/, ""))}-${suffix}.page.ts`;
    suffix += 1;
  }
  usedFiles.add(fileName);

  const used = new Set<string>();
  const fields: string[] = [];
  const assignments: string[] = [];
  const methods: string[] = [];

  const addLocator = (label: string, locatorSource: string, kind: "input" | "button" | "link" | "select") => {
    const prop = uniqueName(methodName(label || kind, "").replace(/^./, (c) => c.toLowerCase()) || kind, used);
    const source = locatorSource.replace(/^page\./, "this.page.");
    fields.push(`  readonly ${prop}: Locator;`);
    assignments.push(`    this.${prop} = ${source};`);
    if (kind === "input") {
      methods.push(`  async fill${prop.charAt(0).toUpperCase()}${prop.slice(1)}(value: string) {\n    await this.${prop}.fill(value);\n  }`);
    } else {
      methods.push(`  async click${prop.charAt(0).toUpperCase()}${prop.slice(1)}() {\n    await this.${prop}.click();\n  }`);
    }
  };

  for (const input of page.inputs.slice(0, 12)) {
    addLocator(input.name || input.placeholder || "input", locatorExpression(input.locator), "input");
  }
  for (const button of page.buttons.slice(0, 12)) {
    addLocator(button.name || button.text || "button", locatorExpression(button.locator), "button");
  }
  for (const select of page.selects.slice(0, 6)) {
    addLocator(select.name || "select", locatorExpression(select.locator), "select");
  }

  const source = `import { expect, type Locator, type Page } from '@playwright/test';

export class ${className} {
  readonly page: Page;
  readonly url = ${JSON.stringify(page.url)};
${fields.join("\n")}

  constructor(page: Page) {
    this.page = page;
${assignments.join("\n")}
  }

  async goto() {
    await this.page.goto(this.url);
  }

  async expectLoaded() {
    await expect(this.page).toHaveTitle(${JSON.stringify(page.title)});
  }

${methods.join("\n\n")}
}
`;

  return { className, fileName, url: page.url, source };
}
