import fs from "node:fs/promises";
import path from "node:path";
import { config } from "../config.js";
import { prisma } from "../database/prisma.js";
import { eventBus, executionChannel } from "../events/event-bus.js";
import { summarizeResults } from "../reporting/report-generator.js";
import { createExecutionDir, removeDir } from "../security/execution-sandbox.js";
import { persistExecutionArtifacts } from "./artifact-manager.js";
import { runPlaywrightTests } from "./test-runner.js";

async function copyDir(source: string, dest: string) {
  await fs.mkdir(dest, { recursive: true });
  const entries = await fs.readdir(source, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.name === "node_modules" || entry.name === "playwright-report" || entry.name === "test-results") continue;
    const from = path.join(source, entry.name);
    const to = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      await copyDir(from, to);
    } else {
      await fs.copyFile(from, to);
    }
  }
}

interface JsonSuite {
  specs?: { title: string; tests?: { results?: { status: string; duration: number; error?: { message?: string } }[] }[] }[];
  suites?: JsonSuite[];
}

function flattenResults(report: unknown): { title: string; status: string; durationMs: number; errorMessage?: string }[] {
  const results: { title: string; status: string; durationMs: number; errorMessage?: string }[] = [];
  const visit = (suite: JsonSuite) => {
    for (const spec of suite.specs ?? []) {
      const last = spec.tests?.[0]?.results?.at(-1);
      results.push({
        title: spec.title,
        status: last?.status ?? "failed",
        durationMs: last?.duration ?? 0,
        errorMessage: last?.error?.message,
      });
    }
    for (const child of suite.suites ?? []) visit(child);
  };
  const root = report as { suites?: JsonSuite[] } | undefined;
  for (const suite of root?.suites ?? []) visit(suite);
  return results;
}

export async function executeProjectTests(options: {
  executionId: string;
  projectId: string;
  mode: "all" | "failed" | "single";
  testTitle?: string;
}) {
  const channel = executionChannel(options.executionId);
  const sourceDir = path.join(config.generatedProjectsDir, options.projectId);
  await fs.access(sourceDir);

  const workDir = await createExecutionDir(options.executionId);
  await copyDir(sourceDir, workDir);

  const sourceModules = path.join(sourceDir, "node_modules");
  try {
    await fs.access(sourceModules);
    await fs.cp(sourceModules, path.join(workDir, "node_modules"), { recursive: true });
  } catch {
    // Validation should already have installed dependencies; runner will fail clearly otherwise.
  }

  let grep = options.testTitle;
  if (options.mode === "failed") {
    const previous = await prisma.testExecution.findFirst({
      where: { projectId: options.projectId, status: "completed" },
      orderBy: { completedAt: "desc" },
      include: { results: true },
    });
    const failedTitles = previous?.results.filter((item) => item.status !== "passed").map((item) => item.title) ?? [];
    grep = failedTitles.length > 0 ? failedTitles.map((title) => title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|") : undefined;
  }

  await prisma.testExecution.update({
    where: { id: options.executionId },
    data: { status: "running" },
  });

  try {
    const run = await runPlaywrightTests({
      executionId: options.executionId,
      projectDir: workDir,
      grep,
    });
    const parsed = flattenResults(run.jsonReport);
    const summary = summarizeResults(parsed);
    const artifacts = await persistExecutionArtifacts(options.executionId, workDir);

    await prisma.testResult.deleteMany({ where: { executionId: options.executionId } });
    if (parsed.length > 0) {
      await prisma.testResult.createMany({
        data: parsed.map((item, index) => ({
          executionId: options.executionId,
          title: item.title,
          status: item.status,
          errorMessage: item.errorMessage,
          durationMs: item.durationMs,
          screenshotRef: artifacts.screenshots[index],
          traceRef: artifacts.traces[index],
        })),
      });
    }

    await prisma.testExecution.update({
      where: { id: options.executionId },
      data: {
        status: "completed",
        totalTests: summary.totalTests,
        passedTests: summary.passedTests,
        failedTests: summary.failedTests,
        skippedTests: summary.skippedTests,
        durationMs: summary.durationMs,
        logs: run.logs.slice(-20000),
        reportJson: run.jsonReport ? JSON.stringify(run.jsonReport) : null,
        htmlReportPath: artifacts.htmlReportPath,
        completedAt: new Date(),
        error: run.exitCode === 0 ? null : "One or more tests failed.",
      },
    });

    eventBus.publish(channel, {
      type: "complete",
      message: "Execution finished",
      data: summary,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Execution failed";
    await prisma.testExecution.update({
      where: { id: options.executionId },
      data: { status: "failed", error: message, completedAt: new Date(), logs: message },
    });
    eventBus.publish(channel, { type: "error", message });
  } finally {
    await removeDir(workDir);
  }
}
