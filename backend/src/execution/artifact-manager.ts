import fs from "node:fs/promises";
import path from "node:path";
import { config } from "../config.js";

export async function persistExecutionArtifacts(executionId: string, sourceDir: string): Promise<{
  htmlReportPath?: string;
  screenshots: string[];
  traces: string[];
}> {
  const dest = path.join(config.artifactsDir, "executions", executionId);
  await fs.mkdir(dest, { recursive: true });

  const screenshots: string[] = [];
  const traces: string[] = [];

  async function walk(current: string) {
    const entries = await fs.readdir(current, { withFileTypes: true }).catch(() => []);
    for (const entry of entries) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) {
        await walk(full);
        continue;
      }

      const relative = path.relative(sourceDir, full);
      const inTestResults = relative.split(path.sep)[0] === "test-results";
      const inHtmlReport = relative.split(path.sep)[0] === "playwright-report";
      const inJsonReport = relative.split(path.sep)[0] === "reports";
      if (!inTestResults && !inHtmlReport && !inJsonReport) continue;

      const target = path.join(dest, relative);
      await fs.mkdir(path.dirname(target), { recursive: true });
      await fs.copyFile(full, target);

      if (inTestResults && entry.name.endsWith(".png")) screenshots.push(target);
      if (inTestResults && entry.name.endsWith(".zip")) traces.push(target);
    }
  }

  await walk(sourceDir);
  const htmlReportPath = path.join(dest, "playwright-report", "index.html");
  try {
    await fs.access(htmlReportPath);
    return { htmlReportPath, screenshots, traces };
  } catch {
    return { screenshots, traces };
  }
}
