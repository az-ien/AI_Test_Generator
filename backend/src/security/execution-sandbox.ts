import fs from "node:fs/promises";
import path from "node:path";
import { config } from "../config.js";

const SAFE_FILE = /^[a-zA-Z0-9._\-\/]+$/;

export function assertSafeRelativePath(fileName: string): void {
  if (!SAFE_FILE.test(fileName) || fileName.includes("..") || path.isAbsolute(fileName)) {
    throw new Error(`Unsafe generated file path: ${fileName}`);
  }
}

export function sanitizeGeneratedSource(source: string): string {
  const blocked = [
    /child_process/i,
    /process\.binding/i,
    /require\s*\(\s*['"]fs['"]\s*\)/,
    /from\s+['"]node:fs['"]/,
    /from\s+['"]fs['"]/,
    /eval\s*\(/,
    /Function\s*\(/,
  ];

  for (const pattern of blocked) {
    if (pattern.test(source)) {
      throw new Error("Generated code contains a blocked API and was rejected.");
    }
  }

  return source;
}

export async function createExecutionDir(executionId: string): Promise<string> {
  const dir = path.join(config.tmpDir, "executions", executionId);
  await fs.mkdir(dir, { recursive: true });
  return dir;
}

export async function removeDir(dir: string): Promise<void> {
  await fs.rm(dir, { recursive: true, force: true });
}
