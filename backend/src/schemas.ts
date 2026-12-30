import { z } from "zod";

export const createProjectSchema = z.object({
  url: z.string().min(3),
  name: z.string().min(1).max(120).optional(),
  browser: z.enum(["chromium"]).default("chromium"),
  categories: z
    .array(z.enum(["functional", "positive", "negative", "boundary", "ui"]))
    .default(["functional", "positive", "negative", "boundary", "ui"]),
});

export const createScanSchema = z.object({
  projectId: z.string().min(1),
});

export const generateCasesSchema = z.object({
  projectId: z.string().min(1),
  scanId: z.string().min(1).optional(),
});

export const patchTestCaseSchema = z.object({
  title: z.string().min(1).optional(),
  description: z.string().optional(),
  category: z.enum(["functional", "positive", "negative", "boundary", "ui"]).optional(),
  priority: z.enum(["High", "Medium", "Low"]).optional(),
  preconditions: z.array(z.string()).optional(),
  steps: z.array(z.any()).optional(),
  testData: z.record(z.string()).optional(),
  expectedResult: z.string().optional(),
  associatedPage: z.string().optional(),
  relatedElements: z.array(z.string()).optional(),
  assumptions: z.array(z.string()).optional(),
  approvalStatus: z.enum(["pending", "approved", "rejected"]).optional(),
});

export const generateCodeSchema = z.object({
  projectId: z.string().min(1),
  testCaseIds: z.array(z.string()).optional(),
});

export const createExecutionSchema = z.object({
  projectId: z.string().min(1),
  mode: z.enum(["all", "failed", "single"]).default("all"),
  testTitle: z.string().optional(),
});

export const locatorHintSchema = z.object({
  strategy: z.enum(["testId", "role", "label", "placeholder", "text", "css"]),
  value: z.string(),
  role: z.string().optional(),
  name: z.string().optional(),
});

export const testStepSchema = z.object({
  action: z.enum(["goto", "fill", "click", "select", "expectVisible", "expectUrl", "expectText", "expectTitle"]),
  target: z.string().optional(),
  value: z.string().optional(),
  locator: locatorHintSchema.optional(),
  pageUrl: z.string().optional(),
});

export const generatedTestCaseSchema = z.object({
  caseId: z.string(),
  title: z.string(),
  description: z.string(),
  category: z.enum(["functional", "positive", "negative", "boundary", "ui"]),
  priority: z.enum(["High", "Medium", "Low"]),
  preconditions: z.array(z.string()),
  steps: z.array(testStepSchema),
  testData: z.record(z.string()),
  expectedResult: z.string(),
  associatedPage: z.string(),
  relatedElements: z.array(z.string()),
  assumptions: z.array(z.string()),
});

export const generatedCasesResponseSchema = z.object({
  summary: z.string(),
  functionality: z.array(z.string()),
  assumptions: z.array(z.string()),
  testCases: z.array(generatedTestCaseSchema).min(1),
});

export const updateFileSchema = z.object({
  sourceCode: z.string().min(1),
});
