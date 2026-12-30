"use client";

import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api } from "@/services/api";

export default function TestCasesPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [cases, setCases] = useState<any[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [analyzer, setAnalyzer] = useState("");

  async function load() {
    const [project, status] = await Promise.all([api.project(params.id), api.status()]);
    setCases(project.testCases);
    setAnalyzer(status.analyzer);
  }

  useEffect(() => {
    void load();
  }, [params.id]);

  async function update(id: string, payload: unknown) {
    await api.patchCase(id, payload);
    await load();
  }

  async function generateCode() {
    setBusy(true);
    setError("");
    try {
      const approved = cases.filter((item) => item.approvalStatus === "approved").map((item) => item.id);
      await api.generateCode(params.id, selected.length > 0 ? selected : approved);
      router.push(`/projects/${params.id}/code`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Code generation failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-semibold">Generated test cases</h1>
          {analyzer && (
            <p className="text-slate-400 mt-2">
              Analyzer: {analyzer === "openai" ? "OpenAI" : "Mock analyzer because OPENAI_API_KEY is not configured"}
            </p>
          )}
        </div>
        <button onClick={generateCode} disabled={busy} className="rounded-lg bg-accent px-4 py-2 font-medium text-ink">
          Generate Playwright code
        </button>
      </div>
      {error && <p className="text-red-400">{error}</p>}
      <div className="space-y-4">
        {cases.map((testCase) => (
          <article key={testCase.id} className="rounded-xl border border-line bg-panel p-5 space-y-3">
            <div className="flex items-start justify-between gap-4">
              <label className="flex items-start gap-3">
                <input
                  type="checkbox"
                  checked={selected.includes(testCase.id)}
                  onChange={(e) =>
                    setSelected((current) =>
                      e.target.checked ? [...current, testCase.id] : current.filter((id) => id !== testCase.id),
                    )
                  }
                />
                <div>
                  <div className="text-sm text-accent">{testCase.caseId}</div>
                  <input
                    className="mt-1 w-full bg-transparent text-lg font-semibold"
                    value={testCase.title}
                    onChange={(e) =>
                      setCases((current) =>
                        current.map((item) => (item.id === testCase.id ? { ...item, title: e.target.value } : item)),
                      )
                    }
                    onBlur={(e) => update(testCase.id, { title: e.target.value })}
                  />
                </div>
              </label>
              <div className="text-sm text-slate-400">
                {testCase.category} · {testCase.priority} · {testCase.approvalStatus}
              </div>
            </div>
            <textarea
              className="w-full min-h-20"
              value={testCase.description}
              onChange={(e) =>
                setCases((current) =>
                  current.map((item) => (item.id === testCase.id ? { ...item, description: e.target.value } : item)),
                )
              }
              onBlur={(e) => update(testCase.id, { description: e.target.value })}
            />
            <p className="text-sm text-slate-300">Expected: {testCase.expectedResult}</p>
            <ol className="list-decimal pl-5 text-sm text-slate-400">
              {testCase.steps.map((step: any, index: number) => (
                <li key={index}>
                  {step.action} {step.target ?? ""} {step.value ?? ""}
                </li>
              ))}
            </ol>
            <div className="flex gap-2">
              <button className="rounded-lg border border-line px-3 py-1" onClick={() => update(testCase.id, { approvalStatus: "approved" })}>
                Approve
              </button>
              <button className="rounded-lg border border-line px-3 py-1" onClick={() => update(testCase.id, { approvalStatus: "rejected" })}>
                Reject
              </button>
              <button
                className="rounded-lg border border-line px-3 py-1"
                onClick={async () => {
                  await api.regenerateCase(testCase.id);
                  await load();
                }}
              >
                Regenerate
              </button>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}
