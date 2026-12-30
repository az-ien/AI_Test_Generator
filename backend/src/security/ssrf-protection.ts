import dns from "node:dns/promises";
import net from "node:net";
import { config } from "../config.js";

const BLOCKED_HOSTNAMES = new Set([
  "localhost",
  "localhost.localdomain",
  "metadata.google.internal",
  "metadata.google.com",
  "metadata",
]);

function ipv4ToInt(ip: string): number {
  return ip.split(".").reduce((acc, octet) => (acc << 8) + Number(octet), 0) >>> 0;
}

function inCidr(ip: string, cidr: string): boolean {
  const [range, bitsRaw] = cidr.split("/");
  const bits = Number(bitsRaw);
  const mask = bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0;
  return (ipv4ToInt(ip) & mask) === (ipv4ToInt(range) & mask);
}

export function isPrivateIp(ip: string): boolean {
  if (net.isIP(ip) === 4) {
    return (
      inCidr(ip, "0.0.0.0/8") ||
      inCidr(ip, "10.0.0.0/8") ||
      inCidr(ip, "127.0.0.0/8") ||
      inCidr(ip, "169.254.0.0/16") ||
      inCidr(ip, "172.16.0.0/12") ||
      inCidr(ip, "192.168.0.0/16") ||
      inCidr(ip, "100.64.0.0/10")
    );
  }

  if (net.isIP(ip) === 6) {
    const normalized = ip.toLowerCase();
    return (
      normalized === "::1" ||
      normalized === "::" ||
      normalized.startsWith("fc") ||
      normalized.startsWith("fd") ||
      normalized.startsWith("fe80") ||
      normalized.startsWith("::ffff:127.") ||
      normalized.startsWith("::ffff:10.") ||
      normalized.startsWith("::ffff:192.168.") ||
      normalized.startsWith("::ffff:169.254.")
    );
  }

  return true;
}

export async function resolveHostIps(hostname: string): Promise<string[]> {
  const results = await dns.lookup(hostname, { all: true, verbatim: true });
  return results.map((entry) => entry.address);
}

export async function assertPublicHost(hostname: string): Promise<string[]> {
  const host = hostname.replace(/\.$/, "").toLowerCase();
  if (!config.allowPrivateUrls && (BLOCKED_HOSTNAMES.has(host) || host.endsWith(".localhost") || host.endsWith(".local"))) {
    throw new Error(`Blocked hostname: ${hostname}`);
  }

  if (net.isIP(host)) {
    if (!config.allowPrivateUrls && isPrivateIp(host)) {
      throw new Error(`Blocked private IP address: ${host}`);
    }
    return [host];
  }

  const ips = await resolveHostIps(host);
  if (ips.length === 0) {
    throw new Error(`Unable to resolve hostname: ${hostname}`);
  }

  if (!config.allowPrivateUrls) {
    for (const ip of ips) {
      if (isPrivateIp(ip)) {
        throw new Error(`Hostname ${hostname} resolved to a blocked address`);
      }
    }
  }

  return ips;
}
