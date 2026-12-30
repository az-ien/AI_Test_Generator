import type { ExtractedElement } from "../types.js";
import { canonicalizePageUrl } from "../security/url-validator.js";

const BLOCKED_PATH = /(logout|signout|sign-out|delete|remove|destroy|checkout\/complete|payment|billing)/i;
const BLOCKED_PROTOCOL = /^(mailto:|tel:|javascript:|data:)/i;

export function discoverInternalLinks(links: ExtractedElement[], currentUrl: string, allowedHostname: string): string[] {
  const found = new Set<string>();

  for (const link of links) {
    if (!link.href || BLOCKED_PROTOCOL.test(link.href) || link.href.endsWith("#") || link.href === "#") continue;
    let parsed: URL;
    try {
      parsed = new URL(link.href, currentUrl);
    } catch {
      continue;
    }
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") continue;
    if (parsed.hostname.toLowerCase() !== allowedHostname.toLowerCase()) continue;
    if (parsed.hash && canonicalizePageUrl(parsed.toString()) === canonicalizePageUrl(currentUrl)) continue;
    if (BLOCKED_PATH.test(parsed.pathname) || BLOCKED_PATH.test(link.name) || BLOCKED_PATH.test(link.text)) continue;
    found.add(canonicalizePageUrl(parsed.toString()));
  }

  return [...found];
}

export function isSafeNavigationLabel(label: string): boolean {
  return !BLOCKED_PATH.test(label);
}
