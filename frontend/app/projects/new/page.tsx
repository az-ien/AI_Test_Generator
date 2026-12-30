"use client";

import { useRouter } from "next/navigation";
import { FormEvent, useState } from "react";
import { api } from "@/services/api";

const categories = ["functional", "positive", "negative", "boundary", "ui"];

export default function NewProjectPage() {
  const router = useRouter();
  const [url, setUrl] = useState("https://www.saucedemo.com/");
  const [name, setName] = useState("Sauce Demo");
  const [selected, setSelected] = useState<string[]>(categories);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const project = await api.createProject({
        url,
        name,
        browser: "chromium",
        categories: selected,
      });
      const scan = await api.createScan(project.id);
      router.push(`/scans/${scan.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to start exploration");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <h1 className="text-3xl font-semibold">New project</h1>
        <p className="text-slate-400 mt-2">Enter a website you own or are authorized to test.</p>
      </div>
      <form onSubmit={onSubmit} className="space-y-4 rounded-xl border border-line bg-panel p-6">
        <label className="block space-y-2">
          <span>Website URL</span>
          <input className="w-full" value={url} onChange={(e) => setUrl(e.target.value)} required />
        </label>
        <label className="block space-y-2">
          <span>Project name</span>
          <input className="w-full" value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <label className="block space-y-2">
          <span>Browser</span>
          <select className="w-full" defaultValue="chromium">
            <option value="chromium">Chromium</option>
          </select>
        </label>
        <fieldset className="space-y-2">
          <legend>Test categories</legend>
          <div className="flex flex-wrap gap-3">
            {categories.map((category) => (
              <label key={category} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={selected.includes(category)}
                  onChange={(e) =>
                    setSelected((current) =>
                      e.target.checked ? [...current, category] : current.filter((item) => item !== category),
                    )
                  }
                />
                {category}
              </label>
            ))}
          </div>
        </fieldset>
        <p className="text-sm text-slate-400">Automation framework: Playwright with TypeScript.</p>
        {error && <p className="text-red-400">{error}</p>}
        <button disabled={busy} className="rounded-lg bg-accent px-4 py-2 font-medium text-ink">
          {busy ? "Starting..." : "Start website exploration"}
        </button>
      </form>
    </div>
  );
}
