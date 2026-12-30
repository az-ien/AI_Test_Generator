import fs from "node:fs/promises";
import path from "node:path";
import { config } from "../config.js";
import { eventBus, executionChannel } from "../events/event-bus.js";
import { runCommand } from "./spawn-command.js";

export interface RunnerResult {
  exitCode: number;
  logs: string;
  jsonReport?: unknown;
}

export async function runPlaywrightTests(options: {
  executionId: string;
  projectDir: string;
  grep?: string;
}): Promise<RunnerResult> {
  const args = ["playwright", "test"];
  if (options.grep) {
    args.push("-g", options.grep);
  }

  const channel = executionChannel(options.executionId);
  eventBus.publish(channel, { type: "status", message: "Starting Playwright Test runner" });

  const result = await runCommand("npx", args, options.projectDir, config.executionTimeoutMs, (text) => {
    const message = text.trim();
    if (message) eventBus.publish(channel, { type: "log", message });
  });

  let jsonReport: unknown;
  try {
    const raw = await fs.readFile(path.join(options.projectDir, "reports", "results.json"), "utf8");
    jsonReport = JSON.parse(raw);
  } catch {
    const jsonStart = result.output.indexOf("{");
    const jsonEnd = result.output.lastIndexOf("}");
    if (jsonStart >= 0 && jsonEnd > jsonStart) {
      try {
        jsonReport = JSON.parse(result.output.slice(jsonStart, jsonEnd + 1));
      } catch {
        jsonReport = undefined;
      }
    }
  }

  return { exitCode: result.code, logs: result.output, jsonReport };
}
