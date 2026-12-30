import { spawn } from "node:child_process";

export function runCommand(
  command: string,
  args: string[],
  cwd: string,
  timeoutMs: number,
  onChunk?: (text: string) => void,
): Promise<{ code: number; output: string }> {
  const isWin = process.platform === "win32";
  const file = isWin ? "cmd.exe" : command;
  const finalArgs = isWin ? ["/d", "/s", "/c", command, ...args] : args;

  return new Promise((resolve) => {
    const child = spawn(file, finalArgs, {
      cwd,
      shell: false,
      windowsHide: true,
      env: { ...process.env, CI: "1" },
    });

    let output = "";
    const timer = setTimeout(() => {
      child.kill();
      resolve({ code: 1, output: `${output}\nCommand timed out.` });
    }, timeoutMs);

    const handle = (chunk: Buffer) => {
      const text = chunk.toString();
      output += text;
      onChunk?.(text);
    };

    child.stdout.on("data", handle);
    child.stderr.on("data", handle);
    child.on("error", (error) => {
      clearTimeout(timer);
      resolve({ code: 1, output: `${output}\n${error.message}` });
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({ code: code ?? 1, output });
    });
  });
}
