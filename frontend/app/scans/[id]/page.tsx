"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api } from "@/services/api";

export default function ScanPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [scan, setScan] = useState<any>(null);
  const [events, setEvents] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    const load = () =>
      api.scan(params.id).then((data) => {
        if (active) setScan(data);
      });
    void load();
    const timer = setInterval(load, 1500);
    const source = new EventSource(`${api.url}/api/scans/${params.id}/events`);
    source.onmessage = (event) => {
      const payload = JSON.parse(event.data);
      setEvents((current) => [...current.slice(-20), payload.message].filter(Boolean));
    };
    return () => {
      active = false;
      clearInterval(timer);
      source.close();
    };
  }, [params.id]);

  async function generateCases() {
    if (!scan) return;
    setBusy(true);
    setError("");
    try {
      await api.generateCases(scan.projectId);
      router.push(`/projects/${scan.projectId}/test-cases`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to generate test cases");
    } finally {
      setBusy(false);
    }
  }

  if (!scan) return <p>Loading scan...</p>;
  const metadata = scan.metadata ?? {};
  const pages = metadata.pages ?? [];

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-3xl font-semibold">Website exploration</h1>
          <p className="text-slate-400 mt-2">Status: {scan.status}</p>
        </div>
        <Link href={`/projects/${scan.projectId}`} className="text-sm">
          Open project
        </Link>
      </div>
      <div className="grid grid-cols-4 gap-4">
        <Stat label="Pages discovered" value={scan.pagesDiscovered} />
        <Stat label="Current page" value={scan.currentUrl ?? "Waiting"} />
        <Stat label="Forms" value={pages.reduce((sum: number, page: any) => sum + (page.forms?.length ?? 0), 0)} />
        <Stat
          label="Interactive elements"
          value={pages.reduce(
            (sum: number, page: any) => sum + (page.buttons?.length ?? 0) + (page.inputs?.length ?? 0),
            0,
          )}
        />
      </div>
      <section className="rounded-xl border border-line bg-panel p-5">
        <h2 className="font-semibold mb-3">Live progress</h2>
        <ul className="space-y-1 text-sm text-slate-300">
          {events.map((event, index) => (
            <li key={`${event}-${index}`}>{event}</li>
          ))}
        </ul>
      </section>
      <section className="rounded-xl border border-line bg-panel p-5 space-y-4">
        <h2 className="font-semibold">Discovered pages</h2>
        {pages.map((page: any) => (
          <div key={page.url} className="rounded-lg bg-ink p-4">
            <div className="font-medium">{page.title || page.url}</div>
            <div className="text-sm text-slate-400">{page.url}</div>
            <div className="text-sm mt-2">
              {page.links?.length ?? 0} links · {page.buttons?.length ?? 0} buttons · {page.inputs?.length ?? 0} inputs ·{" "}
              {page.forms?.length ?? 0} forms
            </div>
          </div>
        ))}
      </section>
      {scan.error && <p className="text-red-400">{scan.error}</p>}
      {error && <p className="text-red-400">{error}</p>}
      {scan.status === "completed" && (
        <button onClick={generateCases} disabled={busy} className="rounded-lg bg-accent px-4 py-2 font-medium text-ink">
          {busy ? "Generating..." : "Generate test scenarios"}
        </button>
      )}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="rounded-xl border border-line bg-panel p-4">
      <div className="text-sm text-slate-400">{label}</div>
      <div className="mt-2 font-medium break-all">{value}</div>
    </div>
  );
}
