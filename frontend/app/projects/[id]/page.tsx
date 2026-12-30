"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { api } from "@/services/api";

export default function ProjectPage() {
  const params = useParams<{ id: string }>();
  const [project, setProject] = useState<any>(null);

  useEffect(() => {
    api.project(params.id).then(setProject);
  }, [params.id]);

  if (!project) return <p>Loading project...</p>;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-semibold">{project.name}</h1>
        <p className="text-slate-400 mt-2">{project.url}</p>
      </div>
      <div className="flex gap-3">
        <Link className="rounded-lg bg-panel border border-line px-4 py-2" href={`/projects/${project.id}/test-cases`}>
          Test cases
        </Link>
        <Link className="rounded-lg bg-panel border border-line px-4 py-2" href={`/projects/${project.id}/code`}>
          Generated code
        </Link>
        {project.scans[0] && (
          <Link className="rounded-lg bg-panel border border-line px-4 py-2" href={`/scans/${project.scans[0].id}`}>
            Latest scan
          </Link>
        )}
      </div>
      <section className="rounded-xl border border-line bg-panel p-5">
        <h2 className="font-semibold mb-3">Scan history</h2>
        {project.scans.map((scan: any) => (
          <div key={scan.id} className="text-sm text-slate-300">
            {scan.status} · {scan.pagesDiscovered} pages
          </div>
        ))}
      </section>
      <section className="rounded-xl border border-line bg-panel p-5">
        <h2 className="font-semibold mb-3">Execution history</h2>
        {project.executions.map((execution: any) => (
          <Link key={execution.id} href={`/executions/${execution.id}`} className="block text-sm text-slate-300">
            {execution.status} · {execution.passedTests} passed · {execution.failedTests} failed
          </Link>
        ))}
      </section>
    </div>
  );
}
