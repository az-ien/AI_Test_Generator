import type { LocatorHint } from "../types.js";

export function locatorExpression(locator?: LocatorHint, fallback = "page.locator('body')"): string {
  if (!locator) return fallback;
  const value = JSON.stringify(locator.value);
  switch (locator.strategy) {
    case "testId":
      return `page.locator('[data-test=${JSON.stringify(locator.value)}], [data-testid=${JSON.stringify(locator.value)}]')`;
    case "role":
      return `page.getByRole(${JSON.stringify(locator.role ?? "button")}, { name: ${JSON.stringify(locator.name ?? locator.value)} })`;
    case "label":
      return `page.getByLabel(${value})`;
    case "placeholder":
      return `page.getByPlaceholder(${value})`;
    case "text":
      return `page.getByText(${value}, { exact: false })`;
    case "css":
    default:
      return `page.locator(${value})`;
  }
}

export function pageClassName(url: string, title: string): string {
  const path = (() => {
    try {
      const parsed = new URL(url);
      const segment = parsed.pathname.split("/").filter(Boolean).pop() ?? "home";
      return segment.replace(/\.html?$/i, "");
    } catch {
      return title || "page";
    }
  })();
  const cleaned = path.replace(/[^a-zA-Z0-9]+/g, " ").trim() || "page";
  return cleaned
    .split(" ")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join("");
}

export function fileSlug(name: string): string {
  return name
    .replace(/([a-z])([A-Z])/g, "$1-$2")
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .toLowerCase() || "page";
}
