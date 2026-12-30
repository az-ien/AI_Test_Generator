import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { config } from "../config.js";

export class BrowserManager {
  private browser: Browser | null = null;
  private context: BrowserContext | null = null;

  async launch(): Promise<Page> {
    this.browser = await chromium.launch({
      headless: true,
      args: ["--disable-dev-shm-usage"],
    });
    this.context = await this.browser.newContext({
      viewport: { width: 1280, height: 720 },
      acceptDownloads: false,
      javaScriptEnabled: true,
    });
    this.context.setDefaultTimeout(config.navigationTimeoutMs);
    this.context.setDefaultNavigationTimeout(config.navigationTimeoutMs);
    return this.context.newPage();
  }

  async close(): Promise<void> {
    await this.context?.close().catch(() => undefined);
    await this.browser?.close().catch(() => undefined);
    this.context = null;
    this.browser = null;
  }
}
