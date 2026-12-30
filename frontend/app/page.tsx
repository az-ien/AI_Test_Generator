"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api } from "@/services/api";

export default function DashboardPage() {
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api.dashboard().then(setData).catch((err) => setError(err.message));
  }, []);

  if (error) return <p className="text-red-400">{error}</p>;
  if (!data) return <p>Loading dashboard...</p>;

  const stats = [
    ["Websites scanned", data.websitesScanned],
    ["Test cases generated", data.totalTestCases],
    ["Tests executed", data.totalExecutions],
    ["Passed tests", data.passedTests],
    ["Failed tests", data.failedTests],
  ];

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-3xl font-semibold">Testonic dashboard</h1>
        <p className="text-slate-400 mt-2">Explore a site, approve scenarios, generate Playwright TypeScript, and run it.</p>
      </div>
      <div className="grid grid-cols-5 gap-4">
        {stats.map(([label, value]) => (
          <div key={label} className="rounded-xl border border-line bg-panel p-4">
            <div className="text-sm text-slate-400">{label}</div>
            <div className="text-2xl font-semibold mt-2">{value}</div>
          </div>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-6">
        <section className="rounded-xl border border-line bg-panel p-5">
          <h2 className="font-semibold mb-4">Recent projects</h2>
          <div className="space-y-3">
            {data.recentProjects.map((project: any) => (
              <Link key={project.id} href={`/projects/${project.id}`} className="block rounded-lg bg-ink p-3">
                <div className="font-medium text-slate-100">{project.name}</div>
                <div className="text-sm text-slate-400">{project.url}</div>
              </Link>
            ))}
            {data.recentProjects.length === 0 && <p className="text-slate-400">No projects yet.</p>}
          </div>
        </section>
        <section className="rounded-xl border border-line bg-panel p-5">
          <h2 className="font-semibold mb-4">Recent test executions</h2>
          <div className="space-y-3">
            {data.recentExecutions.map((execution: any) => (
              <Link key={execution.id} href={`/executions/${execution.id}`} className="block rounded-lg bg-ink p-3">
                <div className="font-medium text-slate-100">{execution.project?.name ?? "Project"}</div>
                <div className="text-sm text-slate-400">
                  {execution.passedTests} passed · {execution.failedTests} failed · {execution.status}
                </div>
              </Link>
            ))}
            {data.recentExecutions.length === 0 && <p className="text-slate-400">No executions yet.</p>}
          </div>
        </section>
      </div>
    </div>
  );
}
