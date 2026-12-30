"use client";

import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api } from "@/services/api";

export default function CodePage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [files, setFiles] = useState<any[]>([]);
  const [active, setActive] = useState(0);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.project(params.id).then((project) => setFiles(project.files));
  }, [params.id]);

  async function execute() {
    setBusy(true);
    setError("");
    try {
      const execution = await api.createExecution({ projectId: params.id, mode: "all" });
      router.push(`/executions/${execution.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Execution failed to start");
    } finally {
      setBusy(false);
    }
  }

  const current = files[active];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-3xl font-semibold">Generated Playwright TypeScript</h1>
        <div className="flex gap-3">
          <a
            className="rounded-lg border border-line px-4 py-2"
            href={`${api.url}/api/projects/${params.id}/download`}
          >
            Download ZIP
          </a>
          <button onClick={execute} disabled={busy} className="rounded-lg bg-accent px-4 py-2 font-medium text-ink">
            Execute tests
          </button>
        </div>
      </div>
      {error && <p className="text-red-400">{error}</p>}
      <div className="grid grid-cols-[260px_1fr] gap-4">
        <aside className="rounded-xl border border-line bg-panel p-3 space-y-1">
          {files.map((file, index) => (
            <button
              key={file.id}
              onClick={() => setActive(index)}
              className={`block w-full rounded-lg px-3 py-2 text-left text-sm ${index === active ? "bg-ink text-accent" : ""}`}
            >
              {file.fileName}
            </button>
          ))}
        </aside>
        {current && (
          <textarea
            className="min-h-[640px] w-full font-mono text-sm"
            value={current.sourceCode}
            onChange={(e) =>
              setFiles((items) => items.map((file, index) => (index === active ? { ...file, sourceCode: e.target.value } : file)))
            }
            onBlur={(e) => api.updateFile(current.id, e.target.value)}
          />
        )}
      </div>
    </div>
  );
}
