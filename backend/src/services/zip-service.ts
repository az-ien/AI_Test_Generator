import fs from "node:fs";
import path from "node:path";
import archiver from "archiver";
import { config } from "../config.js";

export async function zipGeneratedProject(projectId: string, outputPath: string): Promise<string> {
  const source = path.join(config.generatedProjectsDir, projectId);
  if (!fs.existsSync(source)) {
    throw new Error("No generated project is available to download.");
  }

  await fs.promises.mkdir(path.dirname(outputPath), { recursive: true });

  await new Promise<void>((resolve, reject) => {
    const output = fs.createWriteStream(outputPath);
    const archive = archiver("zip", { zlib: { level: 9 } });
    output.on("close", () => resolve());
    archive.on("error", reject);
    archive.pipe(output);
    archive.glob("**/*", {
      cwd: source,
      ignore: ["node_modules/**", "playwright-report/**", "test-results/**", "reports/**"],
    });
    void archive.finalize();
  });

  return outputPath;
}
