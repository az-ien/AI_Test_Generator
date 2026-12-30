import type { ExtractedElement } from "../types.js";

function humanize(value: string): string {
  return value
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

function looksLikeIdentifier(value: string): boolean {
  return /^[a-z0-9]+(?:[-_][a-z0-9]+)+$/i.test(value) && !/\s/.test(value);
}

export function displayLabel(element: Pick<ExtractedElement, "name" | "text" | "label" | "placeholder" | "testId" | "id">): string {
  const text = element.text?.replace(/\s+/g, " ").trim();
  const label = element.label?.replace(/\s+/g, " ").trim();
  const preferLabel = Boolean(label && text && text.length > Math.max(60, label.length * 2));
  const candidates = preferLabel
    ? [label, element.name, element.placeholder, text, element.testId, element.id]
    : [text, label, element.placeholder, element.name, element.testId, element.id];
  for (const candidate of candidates) {
    const value = candidate?.replace(/\s+/g, " ").trim();
    if (!value) continue;
    if (looksLikeIdentifier(value)) continue;
    return value;
  }

  const fallback = element.text || element.name || element.testId || element.id || "element";
  return looksLikeIdentifier(fallback) ? humanize(fallback) : fallback;
}
