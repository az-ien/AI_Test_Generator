import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";

const backendDir = path.dirname(fileURLToPath(import.meta.url));
export const ROOT_DIR = path.resolve(backendDir, "../..");

dotenv.config({ path: path.join(ROOT_DIR, ".env") });

function intEnv(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const value = Number.parseInt(raw, 10);
  return Number.isFinite(value) ? value : fallback;
}

export const config = {
  port: intEnv("PORT", 4000),
  frontendOrigin: process.env.FRONTEND_ORIGIN ?? "http://localhost:3000",
  openaiApiKey: process.env.OPENAI_API_KEY?.trim() ?? "",
  openaiModel: process.env.OPENAI_MODEL ?? "gpt-4o-mini",
  maxPages: intEnv("MAX_PAGES", 12),
  maxDepth: intEnv("MAX_DEPTH", 3),
  navigationTimeoutMs: intEnv("NAVIGATION_TIMEOUT_MS", 20000),
  explorationTimeoutMs: intEnv("EXPLORATION_TIMEOUT_MS", 120000),
  executionTimeoutMs: intEnv("EXECUTION_TIMEOUT_MS", 180000),
  allowPrivateUrls: process.env.ALLOW_PRIVATE_URLS === "true",
  generatedProjectsDir: path.join(ROOT_DIR, "generated-projects"),
  artifactsDir: path.join(ROOT_DIR, "artifacts"),
  tmpDir: path.join(ROOT_DIR, "tmp"),
};

export function hasOpenAiKey(): boolean {
  return config.openaiApiKey.length > 0;
}
