"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { FlaskConical, LayoutDashboard, PlusCircle } from "lucide-react";

const links = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard },
  { href: "/projects/new", label: "New project", icon: PlusCircle },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();

  return (
    <div className="min-h-screen grid grid-cols-[240px_1fr]">
      <aside className="border-r border-line bg-panel p-5">
        <div className="flex items-center gap-2 mb-8">
          <FlaskConical className="text-accent" />
          <div>
            <div className="font-semibold">TestForge Local</div>
            <div className="text-xs text-slate-400">Website to Playwright</div>
          </div>
        </div>
        <nav className="space-y-2">
          {links.map((link) => {
            const Icon = link.icon;
            const active = pathname === link.href;
            return (
              <Link
                key={link.href}
                href={link.href}
                className={`flex items-center gap-2 rounded-lg px-3 py-2 ${
                  active ? "bg-ink text-accent" : "text-slate-300 hover:bg-ink"
                }`}
              >
                <Icon size={16} />
                {link.label}
              </Link>
            );
          })}
        </nav>
      </aside>
      <main className="p-8">{children}</main>
    </div>
  );
}
