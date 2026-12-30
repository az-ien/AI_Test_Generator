export interface ExecutionSummary {
  totalTests: number;
  passedTests: number;
  failedTests: number;
  skippedTests: number;
  durationMs: number;
}

export function summarizeResults(results: { status: string; durationMs: number }[]): ExecutionSummary {
  return {
    totalTests: results.length,
    passedTests: results.filter((item) => item.status === "passed").length,
    failedTests: results.filter((item) => item.status === "failed" || item.status === "timedOut").length,
    skippedTests: results.filter((item) => item.status === "skipped").length,
    durationMs: results.reduce((sum, item) => sum + item.durationMs, 0),
  };
}
