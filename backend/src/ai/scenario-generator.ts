import { prisma } from "../database/prisma.js";
import type { ExplorationResult, GeneratedTestCase } from "../types.js";
import { analyzeWebsite } from "./website-analyzer.js";

function serializeCase(projectId: string, testCase: GeneratedTestCase) {
  return {
    projectId,
    caseId: testCase.caseId,
    title: testCase.title,
    description: testCase.description,
    category: testCase.category,
    priority: testCase.priority,
    preconditions: JSON.stringify(testCase.preconditions),
    steps: JSON.stringify(testCase.steps),
    testData: JSON.stringify(testCase.testData),
    expectedResult: testCase.expectedResult,
    associatedPage: testCase.associatedPage,
    relatedElements: JSON.stringify(testCase.relatedElements),
    assumptions: JSON.stringify(testCase.assumptions),
    approvalStatus: "pending",
  };
}

export async function generateAndStoreTestCases(projectId: string, scanId?: string) {
  const project = await prisma.project.findUnique({ where: { id: projectId } });
  if (!project) throw new Error("Project not found.");

  const scan = scanId
    ? await prisma.websiteScan.findUnique({ where: { id: scanId } })
    : await prisma.websiteScan.findFirst({
        where: { projectId, status: "completed" },
        orderBy: { completedAt: "desc" },
      });

  if (!scan || scan.status !== "completed") {
    throw new Error("A completed website scan is required before generating test cases.");
  }

  const exploration = JSON.parse(scan.metadata) as ExplorationResult;
  const categories = JSON.parse(project.categories) as string[];
  const analysis = await analyzeWebsite(exploration, categories);

  await prisma.testCase.deleteMany({ where: { projectId } });
  await prisma.testCase.createMany({
    data: analysis.testCases.map((testCase) => serializeCase(projectId, testCase)),
  });

  const stored = await prisma.testCase.findMany({
    where: { projectId },
    orderBy: { caseId: "asc" },
  });

  return { analysis, testCases: stored };
}

export async function regenerateTestCase(testCaseId: string) {
  const existing = await prisma.testCase.findUnique({ where: { id: testCaseId } });
  if (!existing) throw new Error("Test case not found.");

  const scan = await prisma.websiteScan.findFirst({
    where: { projectId: existing.projectId, status: "completed" },
    orderBy: { completedAt: "desc" },
  });
  if (!scan) throw new Error("No completed scan is available for regeneration.");

  const project = await prisma.project.findUnique({ where: { id: existing.projectId } });
  if (!project) throw new Error("Project not found.");

  const exploration = JSON.parse(scan.metadata) as ExplorationResult;
  const analysis = await analyzeWebsite(exploration, JSON.parse(project.categories) as string[]);
  const replacement =
    analysis.testCases.find((item) => item.title !== existing.title) ?? analysis.testCases[0];

  return prisma.testCase.update({
    where: { id: testCaseId },
    data: {
      title: replacement.title,
      description: replacement.description,
      category: replacement.category,
      priority: replacement.priority,
      preconditions: JSON.stringify(replacement.preconditions),
      steps: JSON.stringify(replacement.steps),
      testData: JSON.stringify(replacement.testData),
      expectedResult: replacement.expectedResult,
      associatedPage: replacement.associatedPage,
      relatedElements: JSON.stringify(replacement.relatedElements),
      assumptions: JSON.stringify(replacement.assumptions),
      approvalStatus: "pending",
    },
  });
}
