import type { Request, Response } from "express";
import path from "node:path";
import { prisma } from "../database/prisma.js";
import { generateAndStoreTestCases, regenerateTestCase } from "../ai/scenario-generator.js";
import { config, hasOpenAiKey } from "../config.js";
import { executeProjectTests } from "../execution/execution-manager.js";
import { eventBus, executionChannel, scanChannel } from "../events/event-bus.js";
import { validateGeneratedProject } from "../generation/code-validator.js";
import { attemptLimitedRepair } from "../generation/repair.js";
import { generateProjectCode } from "../generation/test-generator.js";
import {
  createExecutionSchema,
  createProjectSchema,
  createScanSchema,
  generateCasesSchema,
  generateCodeSchema,
  patchTestCaseSchema,
  updateFileSchema,
} from "../schemas.js";
import { validateTargetUrl } from "../security/url-validator.js";
import { runScan } from "../services/scan-service.js";
import { zipGeneratedProject } from "../services/zip-service.js";

function parseJson<T>(value: string, fallback: T): T {
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

function serializeTestCase(testCase: {
  id: string;
  projectId: string;
  caseId: string;
  title: string;
  description: string;
  category: string;
  priority: string;
  preconditions: string;
  steps: string;
  testData: string;
  expectedResult: string;
  associatedPage: string;
  relatedElements: string;
  assumptions: string;
  approvalStatus: string;
}) {
  return {
    ...testCase,
    preconditions: parseJson(testCase.preconditions, []),
    steps: parseJson(testCase.steps, []),
    testData: parseJson(testCase.testData, {}),
    relatedElements: parseJson(testCase.relatedElements, []),
    assumptions: parseJson(testCase.assumptions, []),
  };
}

export async function getStatus(_req: Request, res: Response) {
  res.json({
    ok: true,
    openaiConfigured: hasOpenAiKey(),
    analyzer: hasOpenAiKey() ? "openai" : "mock",
    model: config.openaiModel,
  });
}

export async function getDashboard(_req: Request, res: Response) {
  const [projects, testCases, executions, recentProjects, recentExecutions] = await Promise.all([
    prisma.project.count(),
    prisma.testCase.count(),
    prisma.testExecution.findMany(),
    prisma.project.findMany({ orderBy: { createdAt: "desc" }, take: 6 }),
    prisma.testExecution.findMany({ orderBy: { startedAt: "desc" }, take: 6, include: { project: true } }),
  ]);

  res.json({
    websitesScanned: await prisma.websiteScan.count({ where: { status: "completed" } }),
    totalProjects: projects,
    totalTestCases: testCases,
    totalExecutions: executions.length,
    passedTests: executions.reduce((sum, item) => sum + item.passedTests, 0),
    failedTests: executions.reduce((sum, item) => sum + item.failedTests, 0),
    recentProjects,
    recentExecutions,
  });
}

export async function createProject(req: Request, res: Response) {
  const body = createProjectSchema.parse(req.body);
  const validated = await validateTargetUrl(body.url);
  const project = await prisma.project.create({
    data: {
      name: body.name?.trim() || new URL(validated.href).hostname,
      url: validated.href,
      browser: body.browser,
      categories: JSON.stringify(body.categories),
    },
  });
  res.status(201).json(project);
}

export async function listProjects(_req: Request, res: Response) {
  const projects = await prisma.project.findMany({
    orderBy: { createdAt: "desc" },
    include: {
      scans: { orderBy: { startedAt: "desc" }, take: 1 },
      _count: { select: { testCases: true, executions: true } },
    },
  });
  res.json(projects);
}

export async function getProject(req: Request, res: Response) {
  const project = await prisma.project.findUnique({
    where: { id: req.params.id },
    include: {
      scans: { orderBy: { startedAt: "desc" } },
      testCases: { orderBy: { caseId: "asc" } },
      files: { orderBy: { fileName: "asc" } },
      executions: { orderBy: { startedAt: "desc" }, include: { results: true } },
    },
  });
  if (!project) {
    res.status(404).json({ error: "Project not found" });
    return;
  }
  res.json({
    ...project,
    categories: parseJson(project.categories, []),
    scans: project.scans.map((scan) => ({ ...scan, metadata: parseJson(scan.metadata, {}) })),
    testCases: project.testCases.map(serializeTestCase),
  });
}

export async function createScan(req: Request, res: Response) {
  const body = createScanSchema.parse(req.body);
  const project = await prisma.project.findUnique({ where: { id: body.projectId } });
  if (!project) {
    res.status(404).json({ error: "Project not found" });
    return;
  }
  await validateTargetUrl(project.url);
  const scan = await prisma.websiteScan.create({
    data: { projectId: project.id, status: "pending" },
  });
  void runScan(scan.id);
  res.status(202).json(scan);
}

export async function getScan(req: Request, res: Response) {
  const scan = await prisma.websiteScan.findUnique({ where: { id: req.params.id } });
  if (!scan) {
    res.status(404).json({ error: "Scan not found" });
    return;
  }
  res.json({ ...scan, metadata: parseJson(scan.metadata, {}) });
}

export function streamScan(req: Request, res: Response) {
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders?.();

  const unsubscribe = eventBus.subscribe(scanChannel(req.params.id), (event) => {
    res.write(`data: ${JSON.stringify(event)}\n\n`);
  });

  req.on("close", unsubscribe);
}

export async function generateTestCases(req: Request, res: Response) {
  const body = generateCasesSchema.parse(req.body);
  const result = await generateAndStoreTestCases(body.projectId, body.scanId);
  res.json({
    source: result.analysis.source,
    summary: result.analysis.summary,
    functionality: result.analysis.functionality,
    assumptions: result.analysis.assumptions,
    testCases: result.testCases.map(serializeTestCase),
  });
}

export async function listTestCases(req: Request, res: Response) {
  const testCases = await prisma.testCase.findMany({
    where: { projectId: req.params.id },
    orderBy: { caseId: "asc" },
  });
  res.json(testCases.map(serializeTestCase));
}

export async function patchTestCase(req: Request, res: Response) {
  const body = patchTestCaseSchema.parse(req.body);
  const updated = await prisma.testCase.update({
    where: { id: req.params.id },
    data: {
      title: body.title,
      description: body.description,
      category: body.category,
      priority: body.priority,
      expectedResult: body.expectedResult,
      associatedPage: body.associatedPage,
      approvalStatus: body.approvalStatus,
      preconditions: body.preconditions ? JSON.stringify(body.preconditions) : undefined,
      steps: body.steps ? JSON.stringify(body.steps) : undefined,
      testData: body.testData ? JSON.stringify(body.testData) : undefined,
      relatedElements: body.relatedElements ? JSON.stringify(body.relatedElements) : undefined,
      assumptions: body.assumptions ? JSON.stringify(body.assumptions) : undefined,
    },
  });
  res.json(serializeTestCase(updated));
}

export async function regenerateCase(req: Request, res: Response) {
  const updated = await regenerateTestCase(req.params.id);
  res.json(serializeTestCase(updated));
}

export async function generateCode(req: Request, res: Response) {
  const body = generateCodeSchema.parse(req.body);
  const generated = await generateProjectCode(body.projectId, body.testCaseIds);
  let validation = await validateGeneratedProject(body.projectId, generated.projectDir);
  if (!validation.ok) {
    const repaired = await attemptLimitedRepair(body.projectId, generated.projectDir, validation.errors);
    if (repaired) {
      validation = await validateGeneratedProject(body.projectId, generated.projectDir);
    }
  }
  const files = await prisma.generatedFile.findMany({
    where: { projectId: body.projectId },
    orderBy: { fileName: "asc" },
  });
  res.json({ files, validation });
}

export async function listFiles(req: Request, res: Response) {
  const files = await prisma.generatedFile.findMany({
    where: { projectId: req.params.id },
    orderBy: { fileName: "asc" },
  });
  res.json(files);
}

export async function updateFile(req: Request, res: Response) {
  const body = updateFileSchema.parse(req.body);
  const file = await prisma.generatedFile.update({
    where: { id: req.params.id },
    data: { sourceCode: body.sourceCode },
  });
  const projectFile = path.join(config.generatedProjectsDir, file.projectId, file.fileName);
  const fs = await import("node:fs/promises");
  await fs.mkdir(path.dirname(projectFile), { recursive: true });
  await fs.writeFile(projectFile, body.sourceCode, "utf8");
  res.json(file);
}

export async function createExecution(req: Request, res: Response) {
  const body = createExecutionSchema.parse(req.body);
  const files = await prisma.generatedFile.count({ where: { projectId: body.projectId } });
  if (files === 0) {
    res.status(400).json({ error: "Generate Playwright code before executing tests." });
    return;
  }
  const execution = await prisma.testExecution.create({
    data: {
      projectId: body.projectId,
      status: "pending",
      mode: body.mode,
    },
  });
  void executeProjectTests({
    executionId: execution.id,
    projectId: body.projectId,
    mode: body.mode,
    testTitle: body.testTitle,
  });
  res.status(202).json(execution);
}

export async function getExecution(req: Request, res: Response) {
  const execution = await prisma.testExecution.findUnique({
    where: { id: req.params.id },
    include: { results: true, project: true },
  });
  if (!execution) {
    res.status(404).json({ error: "Execution not found" });
    return;
  }
  res.json(execution);
}

export function streamExecution(req: Request, res: Response) {
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders?.();
  const unsubscribe = eventBus.subscribe(executionChannel(req.params.id), (event) => {
    res.write(`data: ${JSON.stringify(event)}\n\n`);
  });
  req.on("close", unsubscribe);
}

export async function getHistory(req: Request, res: Response) {
  const [scans, executions] = await Promise.all([
    prisma.websiteScan.findMany({ where: { projectId: req.params.id }, orderBy: { startedAt: "desc" } }),
    prisma.testExecution.findMany({
      where: { projectId: req.params.id },
      orderBy: { startedAt: "desc" },
      include: { results: true },
    }),
  ]);
  res.json({ scans, executions });
}

export async function downloadProject(req: Request, res: Response) {
  const outputPath = path.join(config.tmpDir, "downloads", `${req.params.id}.zip`);
  await zipGeneratedProject(req.params.id, outputPath);
  res.download(outputPath, "playwright-project.zip");
}

export async function getArtifact(req: Request, res: Response) {
  const requested = req.query.path;
  if (typeof requested !== "string") {
    res.status(400).json({ error: "Missing artifact path" });
    return;
  }
  const resolved = path.resolve(requested);
  const artifactsRoot = path.resolve(config.artifactsDir);
  if (!resolved.startsWith(artifactsRoot)) {
    res.status(403).json({ error: "Artifact path is not allowed" });
    return;
  }
  res.sendFile(resolved);
}
