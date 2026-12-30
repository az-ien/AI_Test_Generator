"use client";

import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { api } from "@/services/api";

export default function ExecutionPage() {
  const params = useParams<{ id: string }>();
  const [execution, setExecution] = useState<any>(null);
  const [logs, setLogs] = useState<string[]>([]);

  useEffect(() => {
    let active = true;
    const load = () =>
      api.execution(params.id).then((data) => {
        if (active) setExecution(data);
      });
    void load();
    const timer = setInterval(load, 1500);
    const source = new EventSource(`${api.url}/api/executions/${params.id}/events`);
    source.onmessage = (event) => {
      const payload = JSON.parse(event.data);
      if (payload.message) setLogs((current) => [...current.slice(-40), payload.message]);
    };
    return () => {
      active = false;
      clearInterval(timer);
      source.close();
    };
  }, [params.id]);

  async function rerun(mode: "all" | "failed" | "single", testTitle?: string) {
    if (!execution) return;
    const next = await api.createExecution({ projectId: execution.projectId, mode, testTitle });
    window.location.href = `/executions/${next.id}`;
  }

  if (!execution) return <p>Loading execution...</p>;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-semibold">Execution results</h1>
          <p className="text-slate-400 mt-2">{execution.status}</p>
        </div>
        <div className="flex gap-2">
          <button className="rounded-lg border border-line px-3 py-2" onClick={() => rerun("all")}>
            Rerun all
          </button>
          <button className="rounded-lg border border-line px-3 py-2" onClick={() => rerun("failed")}>
            Rerun failed
          </button>
        </div>
      </div>
      <div className="grid grid-cols-5 gap-4">
        <Stat label="Total" value={execution.totalTests} />
        <Stat label="Passed" value={execution.passedTests} />
        <Stat label="Failed" value={execution.failedTests} />
        <Stat label="Skipped" value={execution.skippedTests} />
        <Stat label="Duration" value={`${execution.durationMs} ms`} />
      </div>
      <section className="rounded-xl border border-line bg-panel p-5 space-y-3">
        {execution.results?.map((result: any) => (
          <div key={result.id} className="rounded-lg bg-ink p-4">
            <div className="flex justify-between">
              <div className="font-medium">{result.title}</div>
              <div>{result.status}</div>
            </div>
            {result.errorMessage && <pre className="mt-2 whitespace-pre-wrap text-sm text-red-300">{result.errorMessage}</pre>}
            <button className="mt-2 text-sm" onClick={() => rerun("single", result.title)}>
              Rerun this test
            </button>
            {result.screenshotRef && (
              <img
                className="mt-3 max-h-64 rounded-lg border border-line"
                src={`${api.url}/api/artifacts?path=${encodeURIComponent(result.screenshotRef)}`}
                alt={`Screenshot for ${result.title}`}
              />
            )}
            {result.traceRef && (
              <a className="mt-2 block text-sm" href={`${api.url}/api/artifacts?path=${encodeURIComponent(result.traceRef)}`}>
                Download trace
              </a>
            )}
          </div>
        ))}
      </section>
      <section className="rounded-xl border border-line bg-panel p-5">
        <h2 className="font-semibold mb-3">Live logs</h2>
        <pre className="whitespace-pre-wrap text-sm text-slate-300">{logs.join("\n") || execution.logs}</pre>
      </section>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="rounded-xl border border-line bg-panel p-4">
      <div className="text-sm text-slate-400">{label}</div>
      <div className="mt-2 text-2xl font-semibold">{value}</div>
    </div>
  );
}
