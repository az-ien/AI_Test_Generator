import fs from "node:fs/promises";
import path from "node:path";
import { config } from "../config.js";
import { prisma } from "../database/prisma.js";
import { eventBus, executionChannel } from "../events/event-bus.js";
import { summarizeResults } from "../reporting/report-generator.js";
import { createExecutionDir, removeDir } from "../security/execution-sandbox.js";
import { persistExecutionArtifacts } from "./artifact-manager.js";
import type { ParsedTestResult } from "./result-types.js";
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

interface JsonAttachment {
  name?: string;
  contentType?: string;
  path?: string;
}

interface JsonResult {
  status: string;
  duration: number;
  error?: { message?: string };
  errors?: { message?: string }[];
  attachments?: JsonAttachment[];
}

interface JsonSuite {
  specs?: { title: string; tests?: { results?: JsonResult[] }[] }[];
  suites?: JsonSuite[];
}

function attachmentPath(attachments: JsonAttachment[] | undefined, kind: "screenshot" | "trace"): string | undefined {
  const match = attachments?.find((item) => {
    const name = `${item.name ?? ""} ${item.contentType ?? ""} ${item.path ?? ""}`.toLowerCase();
    if (kind === "screenshot") return name.includes("screenshot") || name.endsWith(".png") || name.includes("image/png");
    return name.includes("trace") || name.endsWith(".zip");
  });
  return match?.path;
}

function flattenResults(report: unknown): ParsedTestResult[] {
  const results: ParsedTestResult[] = [];
  const visit = (suite: JsonSuite) => {
    for (const spec of suite.specs ?? []) {
      const last = spec.tests?.[0]?.results?.at(-1);
      results.push({
        title: spec.title,
        status: last?.status ?? "failed",
        durationMs: last?.duration ?? 0,
        errorMessage: last?.error?.message ?? last?.errors?.[0]?.message,
        screenshotPath: attachmentPath(last?.attachments, "screenshot"),
        tracePath: attachmentPath(last?.attachments, "trace"),
      });
    }
    for (const child of suite.suites ?? []) visit(child);
  };
  const root = report as { suites?: JsonSuite[] } | undefined;
  for (const suite of root?.suites ?? []) visit(suite);
  return results;
}

function slug(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

async function listFiles(root: string): Promise<string[]> {
  const files: string[] = [];
  const entries = await fs.readdir(root, { withFileTypes: true }).catch(() => []);
  for (const entry of entries) {
    const full = path.join(root, entry.name);
    if (entry.isDirectory()) files.push(...(await listFiles(full)));
    else files.push(full);
  }
  return files;
}

function resolveExisting(sourceDir: string, candidate?: string): string | undefined {
  if (!candidate) return undefined;
  return path.isAbsolute(candidate) ? candidate : path.resolve(sourceDir, candidate);
}

async function attachFallbackArtifacts(sourceDir: string, results: ParsedTestResult[]): Promise<void> {
  const testResultsDir = path.join(sourceDir, "test-results");
  const files = await listFiles(testResultsDir);
  if (files.length === 0) return;

  for (const result of results) {
    const titleSlug = slug(result.title);
    const matching = files.filter((file) => slug(path.relative(testResultsDir, file)).includes(titleSlug));
    const failed = result.status !== "passed" && result.status !== "skipped";

    if (failed && !result.screenshotPath) {
      result.screenshotPath = matching.find((file) => file.toLowerCase().endsWith(".png"));
    }
    if (!result.tracePath) {
      result.tracePath = matching.find((file) => file.toLowerCase().endsWith(".zip"));
    }
  }
}

function copiedRef(copied: Map<string, string>, sourceDir: string, candidate?: string): string | undefined {
  const resolved = resolveExisting(sourceDir, candidate);
  if (!resolved && !candidate) return undefined;
  return (
    (resolved ? copied.get(path.resolve(resolved)) ?? copied.get(resolved) : undefined) ??
    (candidate ? copied.get(candidate) : undefined)
  );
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
    await attachFallbackArtifacts(workDir, parsed);
    const summary = summarizeResults(parsed);
    const artifacts = await persistExecutionArtifacts(options.executionId, workDir, parsed);

    await prisma.testResult.deleteMany({ where: { executionId: options.executionId } });
    if (parsed.length > 0) {
      await prisma.testResult.createMany({
        data: parsed.map((item) => ({
          executionId: options.executionId,
          title: item.title,
          status: item.status,
          errorMessage: item.errorMessage,
          durationMs: item.durationMs,
          screenshotRef: copiedRef(artifacts.copied, workDir, item.screenshotPath),
          traceRef: copiedRef(artifacts.copied, workDir, item.tracePath),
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
