import fs from "node:fs/promises";
import { createApp } from "./app.js";
import { config } from "./config.js";

async function main() {
  await fs.mkdir(config.generatedProjectsDir, { recursive: true });
  await fs.mkdir(config.artifactsDir, { recursive: true });
  await fs.mkdir(config.tmpDir, { recursive: true });

  const app = createApp();
  app.listen(config.port, () => {
    console.log(`Backend listening on http://localhost:${config.port}`);
  });
}

void main();
