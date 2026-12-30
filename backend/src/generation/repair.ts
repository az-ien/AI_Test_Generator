import OpenAI from "openai";
import { config, hasOpenAiKey } from "../config.js";
import { prisma } from "../database/prisma.js";
import { sanitizeGeneratedSource } from "../security/execution-sandbox.js";
import fs from "node:fs/promises";
import path from "node:path";

export async function attemptLimitedRepair(projectId: string, projectDir: string, errors: string[]): Promise<boolean> {
  if (!hasOpenAiKey()) return false;

  const files = await prisma.generatedFile.findMany({ where: { projectId } });
  const client = new OpenAI({ apiKey: config.openaiApiKey });
  const completion = await client.chat.completions.create({
    model: config.openaiModel,
    temperature: 0,
    response_format: { type: "json_object" },
    messages: [
      {
        role: "system",
        content:
          "Fix TypeScript or Playwright compile errors in generated files. Do not change approved test intent. Return JSON { files: [{ fileName, sourceCode }] }.",
      },
      {
        role: "user",
        content: JSON.stringify({ errors, files: files.map((file) => ({ fileName: file.fileName, sourceCode: file.sourceCode })) }),
      },
    ],
  });

  const raw = completion.choices[0]?.message?.content;
  if (!raw) return false;
  const parsed = JSON.parse(raw) as { files?: { fileName: string; sourceCode: string }[] };
  if (!parsed.files?.length) return false;

  for (const file of parsed.files) {
    const sanitized = file.fileName.endsWith(".ts") ? sanitizeGeneratedSource(file.sourceCode) : file.sourceCode;
    await prisma.generatedFile.update({
      where: { projectId_fileName: { projectId, fileName: file.fileName } },
      data: { sourceCode: sanitized },
    });
    await fs.writeFile(path.join(projectDir, file.fileName), sanitized, "utf8");
  }

  return true;
}
