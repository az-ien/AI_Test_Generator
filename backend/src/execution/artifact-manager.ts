import fs from "node:fs/promises";
import path from "node:path";
import { config } from "../config.js";
import type { ParsedTestResult } from "./result-types.js";

async function copyIfExists(source: string, dest: string): Promise<boolean> {
  try {
    await fs.access(source);
    await fs.mkdir(path.dirname(dest), { recursive: true });
    await fs.copyFile(source, dest);
    return true;
  } catch {
    return false;
  }
}

export async function persistExecutionArtifacts(
  executionId: string,
  sourceDir: string,
  results: ParsedTestResult[] = [],
): Promise<{
  htmlReportPath?: string;
  copied: Map<string, string>;
}> {
  const dest = path.join(config.artifactsDir, "executions", executionId);
  await fs.mkdir(dest, { recursive: true });
  const copied = new Map<string, string>();

  async function walk(current: string) {
    const entries = await fs.readdir(current, { withFileTypes: true }).catch(() => []);
    for (const entry of entries) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) {
        await walk(full);
        continue;
      }

      const relative = path.relative(sourceDir, full);
      const top = relative.split(path.sep)[0];
      if (!["test-results", "playwright-report", "reports"].includes(top)) continue;

      const target = path.join(dest, relative);
      await fs.mkdir(path.dirname(target), { recursive: true });
      await fs.copyFile(full, target);
      copied.set(path.resolve(full), target);
      copied.set(full, target);
    }
  }

  await walk(sourceDir);

  for (const result of results) {
    for (const source of [result.screenshotPath, result.tracePath]) {
      if (!source) continue;
      const resolved = path.isAbsolute(source) ? source : path.resolve(sourceDir, source);
      if (copied.has(resolved) || copied.has(source)) continue;
      const relative = path.relative(sourceDir, resolved);
      const target = relative.startsWith("..")
        ? path.join(dest, "attachments", path.basename(resolved))
        : path.join(dest, relative);
      if (await copyIfExists(resolved, target)) {
        copied.set(resolved, target);
        copied.set(source, target);
      }
    }
  }

  const htmlReportPath = path.join(dest, "playwright-report", "index.html");
  try {
    await fs.access(htmlReportPath);
    return { htmlReportPath, copied };
  } catch {
    return { copied };
  }
}
