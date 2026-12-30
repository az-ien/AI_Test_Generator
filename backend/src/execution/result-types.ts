export interface ParsedTestResult {
  title: string;
  status: string;
  durationMs: number;
  errorMessage?: string;
  screenshotPath?: string;
  tracePath?: string;
}
