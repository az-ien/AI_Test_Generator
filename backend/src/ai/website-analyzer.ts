import OpenAI from "openai";
import { config, hasOpenAiKey } from "../config.js";
import { generatedCasesResponseSchema } from "../schemas.js";
import type { ExplorationResult, GeneratedTestCase } from "../types.js";
import { mockAnalyze } from "./mock-analyzer.js";
import { buildAnalysisPrompt } from "./prompt-builder.js";

export interface AnalysisResult {
  summary: string;
  functionality: string[];
  assumptions: string[];
  testCases: GeneratedTestCase[];
  source: "openai" | "mock";
}

export async function analyzeWebsite(
  exploration: ExplorationResult,
  categories: string[],
): Promise<AnalysisResult> {
  if (!hasOpenAiKey()) {
    return { ...mockAnalyze(exploration, categories), source: "mock" };
  }

  const client = new OpenAI({ apiKey: config.openaiApiKey });
  const completion = await client.chat.completions.create({
    model: config.openaiModel,
    temperature: 0.2,
    response_format: { type: "json_object" },
    messages: [
      {
        role: "system",
        content: "You generate evidence-based QA test cases as strict JSON. Never invent website behavior.",
      },
      { role: "user", content: buildAnalysisPrompt(exploration, categories) },
    ],
  });

  const raw = completion.choices[0]?.message?.content;
  if (!raw) {
    throw new Error("The AI model returned an empty analysis.");
  }

  try {
    const parsed = generatedCasesResponseSchema.parse(JSON.parse(raw));
    return { ...parsed, source: "openai" };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Invalid AI response";
    throw new Error(`OpenAI returned test cases that failed schema validation: ${message}`);
  }
}
