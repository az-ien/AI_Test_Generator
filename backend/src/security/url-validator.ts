import { assertPublicHost } from "./ssrf-protection.js";

export interface ValidatedUrl {
  href: string;
  origin: string;
  hostname: string;
  protocol: string;
}

export function normalizeUrl(raw: string): string {
  const trimmed = raw.trim();
  const withProtocol = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  const parsed = new URL(withProtocol);
  parsed.hash = "";
  return parsed.toString();
}

export async function validateTargetUrl(raw: string): Promise<ValidatedUrl> {
  let parsed: URL;
  try {
    parsed = new URL(normalizeUrl(raw));
  } catch {
    throw new Error("Enter a valid website URL.");
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("Only http and https URLs are allowed.");
  }

  if (parsed.username || parsed.password) {
    throw new Error("URLs with embedded credentials are not allowed.");
  }

  await assertPublicHost(parsed.hostname);

  return {
    href: parsed.toString(),
    origin: parsed.origin,
    hostname: parsed.hostname.toLowerCase(),
    protocol: parsed.protocol,
  };
}

export async function assertNavigationAllowed(targetUrl: string, allowedHostname: string): Promise<URL> {
  const parsed = new URL(targetUrl);
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error(`Blocked non-http navigation: ${targetUrl}`);
  }
  if (parsed.hostname.toLowerCase() !== allowedHostname.toLowerCase()) {
    throw new Error(`Navigation outside authorized host is blocked: ${parsed.hostname}`);
  }
  await assertPublicHost(parsed.hostname);
  return parsed;
}

export function canonicalizePageUrl(raw: string): string {
  const parsed = new URL(raw);
  parsed.hash = "";
  if (parsed.pathname !== "/" && parsed.pathname.endsWith("/")) {
    parsed.pathname = parsed.pathname.slice(0, -1);
  }
  return parsed.toString();
}
