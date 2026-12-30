import fs from "node:fs/promises";
import path from "node:path";
import type { Page } from "playwright";
import { config } from "../config.js";
import { eventBus, scanChannel } from "../events/event-bus.js";
import { assertNavigationAllowed, canonicalizePageUrl, validateTargetUrl } from "../security/url-validator.js";
import type { ExplorationAction, ExplorationResult, ExtractedElement, PageSnapshot } from "../types.js";
import { prisma } from "../database/prisma.js";
import { BrowserManager } from "./browser-manager.js";
import { extractPage } from "./element-extractor.js";
import { discoverInternalLinks, isSafeNavigationLabel } from "./navigation-discovery.js";

interface QueueItem {
  url: string;
  depth: number;
}

async function waitForUsable(page: Page): Promise<void> {
  await page.waitForLoadState("domcontentloaded");
  await page.waitForLoadState("networkidle", { timeout: config.navigationTimeoutMs }).catch(() => undefined);
  await page.locator("body").waitFor({ state: "visible" });
}

async function saveScreenshot(page: Page, scanId: string, index: number): Promise<string> {
  const dir = path.join(config.artifactsDir, "scans", scanId);
  await fs.mkdir(dir, { recursive: true });
  const filePath = path.join(dir, `page-${index}.png`);
  await page.screenshot({ path: filePath, fullPage: true });
  return filePath;
}

function pageFingerprint(snapshot: PageSnapshot): string {
  return [
    canonicalizePageUrl(snapshot.url),
    snapshot.title,
    snapshot.headings[0]?.text ?? "",
    snapshot.buttons.slice(0, 5).map((button) => button.name).join("|"),
    snapshot.visibleTextSample.slice(0, 120),
  ].join("::");
}

async function pageLooksUsable(page: Page): Promise<boolean> {
  const text = ((await page.locator("body").innerText().catch(() => "")) || "").trim();
  return text.length >= 40;
}

async function clickElement(page: Page, element: ExtractedElement): Promise<void> {
  if (element.testId) {
    await page.locator(`[data-test="${element.testId}"], [data-testid="${element.testId}"]`).first().click();
    return;
  }
  if (element.locator.strategy === "role") {
    await page.getByRole((element.locator.role as "button" | "link") ?? "button", { name: element.locator.name ?? element.name }).first().click();
    return;
  }
  if (element.name) {
    await page.getByText(element.name, { exact: false }).first().click();
  }
}

function safeSpaTargets(snapshot: PageSnapshot): ExtractedElement[] {
  const candidates = [...snapshot.links, ...snapshot.buttons];
  return candidates.filter((element) => {
    const label = `${element.name} ${element.text} ${element.testId ?? ""}`.toLowerCase();
    if (!isSafeNavigationLabel(label)) return false;
    if (/(checkout|finish|remove|reset|logout|add to cart|buy|pay)/i.test(label)) return false;
    return /(cart|item-|title-link|details|product|catalog|menu|back to products|continue shopping)/i.test(label);
  }).slice(0, 6);
}

async function tryPublishedDemoLogin(page: Page, snapshot: PageSnapshot, actions: ExplorationAction[]): Promise<boolean> {
  const hint = snapshot.credentialHints.find((item) => item.username && item.password);
  if (!hint?.username || !hint.password) return false;

  const userField = snapshot.inputs.find((input) =>
    /user|email|login/i.test(`${input.name} ${input.placeholder ?? ""} ${input.testId ?? ""} ${input.inputName ?? ""}`),
  );
  const passField = snapshot.inputs.find((input) => (input.type ?? "").toLowerCase() === "password");
  const submit = snapshot.buttons.find((button) => /log\s*in|sign\s*in/i.test(`${button.name} ${button.text}`));

  if (!userField || !passField || !submit) return false;

  if (userField.testId) {
    await page.locator(`[data-test="${userField.testId}"], [data-testid="${userField.testId}"]`).fill(hint.username);
  } else if (userField.placeholder) {
    await page.getByPlaceholder(userField.placeholder).fill(hint.username);
  } else {
    await page.getByRole("textbox").first().fill(hint.username);
  }

  if (passField.testId) {
    await page.locator(`[data-test="${passField.testId}"], [data-testid="${passField.testId}"]`).fill(hint.password);
  } else if (passField.placeholder) {
    await page.getByPlaceholder(passField.placeholder).fill(hint.password);
  } else {
    await page.locator("input[type='password']").fill(hint.password);
  }

  if (submit.testId) {
    await page.locator(`[data-test="${submit.testId}"], [data-testid="${submit.testId}"]`).click();
  } else {
    await page.getByRole("button", { name: submit.name || "Login" }).click();
  }

  await waitForUsable(page);
  actions.push({
    type: "login",
    url: page.url(),
    detail: "Signed in with credentials published on the login page so authenticated screens could be observed.",
    at: new Date().toISOString(),
  });
  return true;
}

export async function exploreWebsite(options: {
  scanId: string;
  startUrl: string;
}): Promise<ExplorationResult> {
  const validated = await validateTargetUrl(options.startUrl);
  const manager = new BrowserManager();
  const pages: PageSnapshot[] = [];
  const actions: ExplorationAction[] = [];
  const visited = new Set<string>();
  const fingerprints = new Set<string>();
  const queued = new Set<string>();
  const queue: QueueItem[] = [{ url: canonicalizePageUrl(validated.href), depth: 0 }];
  queued.add(queue[0].url);

  const started = Date.now();
  const channel = scanChannel(options.scanId);

  const publish = (type: string, message: string, data?: unknown) => {
    eventBus.publish(channel, { type, message, data });
  };

  const capture = async (page: Page, depth: number) => {
    const snapshot = await extractPage(page, depth);
    const fingerprint = pageFingerprint(snapshot);
    if (fingerprints.has(fingerprint)) return snapshot;
    snapshot.screenshotRef = await saveScreenshot(page, options.scanId, pages.length + 1);
    fingerprints.add(fingerprint);
    pages.push(snapshot);
    visited.add(canonicalizePageUrl(snapshot.url));
    actions.push({
      type: "navigate",
      url: snapshot.url,
      detail: `Captured ${snapshot.title || snapshot.url}`,
      at: new Date().toISOString(),
    });
    publish("progress", `Captured ${snapshot.headings[0]?.text || snapshot.title || snapshot.url}`, {
      pagesDiscovered: pages.length,
      currentUrl: snapshot.url,
      buttons: snapshot.buttons.length,
      inputs: snapshot.inputs.length,
      forms: snapshot.forms.length,
      links: snapshot.links.length,
    });
    await prisma.websiteScan.update({
      where: { id: options.scanId },
      data: {
        pagesDiscovered: pages.length,
        currentUrl: snapshot.url,
        metadata: JSON.stringify({ pages, actions, discoveredUrls: [...visited] }),
      },
    }).catch(() => undefined);
    return snapshot;
  };

  publish("status", "Launching Chromium", { url: validated.href });
  const page = await manager.launch();

  page.on("download", (download) => {
    void download.cancel();
    actions.push({
      type: "skip",
      detail: "Blocked a file download during exploration.",
      at: new Date().toISOString(),
    });
  });

  try {
    while (queue.length > 0) {
      if (Date.now() - started > config.explorationTimeoutMs) {
        actions.push({
          type: "limit",
          detail: "Exploration stopped because the overall timeout was reached.",
          at: new Date().toISOString(),
        });
        break;
      }
      if (pages.length >= config.maxPages) {
        actions.push({
          type: "limit",
          detail: `Exploration stopped after reaching the ${config.maxPages}-page limit.`,
          at: new Date().toISOString(),
        });
        break;
      }

      const current = queue.shift();
      if (!current) break;
      if (current.depth > config.maxDepth) continue;

      await assertNavigationAllowed(current.url, validated.hostname);
      publish("page", `Inspecting ${current.url}`, { url: current.url, depth: current.depth });

      const alreadyThere = canonicalizePageUrl(page.url()) === current.url;
      const response = alreadyThere ? null : await page.goto(current.url, { waitUntil: "domcontentloaded" });
      const finalUrl = canonicalizePageUrl(page.url());
      await assertNavigationAllowed(finalUrl, validated.hostname);

      if (response && response.status() >= 400 && !(await pageLooksUsable(page))) {
        actions.push({
          type: "skip",
          url: finalUrl,
          detail: `Skipped ${finalUrl} because it returned HTTP ${response.status()}.`,
          at: new Date().toISOString(),
        });
        visited.add(current.url);
        continue;
      }

      await waitForUsable(page);
      visited.add(current.url);
      visited.add(finalUrl);

      let snapshot = await capture(page, current.depth);

      if (pages.length === 1) {
        const loggedIn = await tryPublishedDemoLogin(page, snapshot, actions).catch(() => false);
        if (loggedIn) {
          await assertNavigationAllowed(page.url(), validated.hostname);
          snapshot = await capture(page, current.depth + 1);
        }
      }

      const originUrl = page.url();
      for (const target of safeSpaTargets(snapshot)) {
        if (pages.length >= config.maxPages) break;
        try {
          await clickElement(page, target);
          await waitForUsable(page);
          await assertNavigationAllowed(page.url(), validated.hostname);
          const next = await extractPage(page, current.depth + 1);
          if (!fingerprints.has(pageFingerprint(next))) {
            await capture(page, current.depth + 1);
            const nestedLinks = discoverInternalLinks(next.links, next.url, validated.hostname);
            for (const link of nestedLinks) {
              if (visited.has(link) || queued.has(link)) continue;
              queue.push({ url: link, depth: current.depth + 1 });
              queued.add(link);
            }
          }
        } catch {
          actions.push({
            type: "skip",
            detail: `Skipped unsafe or failed interaction with ${target.name || target.testId || "element"}.`,
            at: new Date().toISOString(),
          });
        } finally {
          if (canonicalizePageUrl(page.url()) !== canonicalizePageUrl(originUrl) || pageFingerprint(await extractPage(page, current.depth)) !== pageFingerprint(snapshot)) {
            await page.goBack({ waitUntil: "domcontentloaded" }).catch(() => undefined);
            if (canonicalizePageUrl(page.url()) !== canonicalizePageUrl(originUrl)) {
              await page.goto(originUrl, { waitUntil: "domcontentloaded" }).catch(() => undefined);
            }
            await waitForUsable(page);
          }
        }
      }

      const links = discoverInternalLinks(snapshot.links, snapshot.url, validated.hostname);
      for (const link of links) {
        if (visited.has(link) || queued.has(link)) continue;
        if (current.depth + 1 > config.maxDepth) continue;
        queue.push({ url: link, depth: current.depth + 1 });
        queued.add(link);
      }
    }

    publish("status", "Exploration completed", { pagesDiscovered: pages.length });

    return {
      startUrl: validated.href,
      origin: validated.origin,
      pages,
      actions,
      discoveredUrls: [...visited],
      limits: {
        maxPages: config.maxPages,
        maxDepth: config.maxDepth,
        navigationTimeoutMs: config.navigationTimeoutMs,
        explorationTimeoutMs: config.explorationTimeoutMs,
      },
    };
  } finally {
    await manager.close();
  }
}
