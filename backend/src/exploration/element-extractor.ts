import type { Locator, Page } from "playwright";
import type { CredentialHint, ExtractedElement, ExtractedForm, LocatorHint, PageSnapshot } from "../types.js";

function locatorFor(element: Omit<ExtractedElement, "locator">): LocatorHint {
  if (element.testId) {
    return { strategy: "testId", value: element.testId };
  }
  const ariaRoles = new Set(["button", "link", "textbox", "combobox", "checkbox", "radio", "searchbox"]);
  if (element.role && element.name && ariaRoles.has(element.role)) {
    return { strategy: "role", value: element.name, role: element.role, name: element.name };
  }
  if (element.label) {
    return { strategy: "label", value: element.label };
  }
  if (element.placeholder) {
    return { strategy: "placeholder", value: element.placeholder };
  }
  if (element.text) {
    return { strategy: "text", value: element.text.slice(0, 80) };
  }
  if (element.id) {
    return { strategy: "css", value: `#${element.id}` };
  }
  return { strategy: "css", value: element.tag };
}

function detectCredentialHints(text: string): CredentialHint[] {
  const hints: CredentialHint[] = [];
  const passwordMatch = text.match(/password(?:\s+for\s+all\s+users)?\s*[:\-]\s*([^\s]+)/i);
  const userBlock = text.match(/accepted usernames are:([\s\S]{0,400})/i);
  const usernames = userBlock
    ? Array.from(userBlock[1].matchAll(/\b([a-z0-9_]{3,40})\b/gi)).map((match) => match[1])
    : [];

  if (passwordMatch || usernames.length > 0) {
    hints.push({
      username: usernames.find((name) => name.toLowerCase() === "standard_user") ?? usernames[0],
      password: passwordMatch?.[1]?.replace(/[.,;]$/, ""),
      source: "Visible page text published demo credentials.",
    });
  }

  return hints.filter((hint) => hint.username || hint.password);
}

async function describeLocator(locator: Locator): Promise<ExtractedElement | null> {
  if (!(await locator.isVisible().catch(() => false))) return null;

  const tag = ((await locator.evaluate("el => el.tagName.toLowerCase()").catch(() => "div")) as string) || "div";
  const text = ((await locator.innerText().catch(() => "")) || "").replace(/\s+/g, " ").trim().slice(0, 120);
  const type = (await locator.getAttribute("type")) ?? undefined;
  const href = (await locator.getAttribute("href")) ?? undefined;
  const placeholder = (await locator.getAttribute("placeholder")) ?? undefined;
  const id = (await locator.getAttribute("id")) ?? undefined;
  const testId = (await locator.getAttribute("data-testid")) ?? (await locator.getAttribute("data-test")) ?? undefined;
  const inputName = (await locator.getAttribute("name")) ?? undefined;
  const ariaLabel = (await locator.getAttribute("aria-label")) ?? undefined;
  const valueAttr = (await locator.getAttribute("value")) ?? undefined;
  const roleAttr = (await locator.getAttribute("role")) ?? undefined;
  const required = (await locator.getAttribute("required")) !== null || (await locator.getAttribute("aria-required")) === "true";
  const disabled = (await locator.isDisabled().catch(() => false)) || (await locator.getAttribute("aria-disabled")) === "true";

  let role = roleAttr ?? "";
  if (!roleAttr) {
    if (tag === "a") role = "link";
    else if (tag === "button") role = "button";
    else if (tag === "select") role = "combobox";
    else if (tag === "textarea") role = "textbox";
    else if (tag === "input") {
      const inputType = (type ?? "text").toLowerCase();
      if (["submit", "button", "reset"].includes(inputType)) role = "button";
      else if (inputType === "checkbox") role = "checkbox";
      else if (inputType === "radio") role = "radio";
      else if (inputType === "search") role = "searchbox";
      else role = "textbox";
    }
  }

  const visibleValue = ["submit", "button", "reset"].includes((type ?? "").toLowerCase()) ? valueAttr : undefined;
  const name = ariaLabel || text || visibleValue || placeholder || inputName || id || testId || "";
  const element: Omit<ExtractedElement, "locator"> = {
    tag,
    role,
    name,
    text,
    type,
    href: href ? new URL(href, locator.page().url()).toString() : undefined,
    placeholder,
    label: ariaLabel,
    id,
    testId,
    inputName,
    required,
    disabled,
  };

  return { ...element, locator: locatorFor(element) };
}

async function collect(page: Page, selector: string, limit = 40): Promise<ExtractedElement[]> {
  const locators = page.locator(selector);
  const count = Math.min(await locators.count(), limit);
  const items: ExtractedElement[] = [];
  for (let index = 0; index < count; index += 1) {
    const described = await describeLocator(locators.nth(index));
    if (described) items.push(described);
  }
  return items;
}

export async function extractPage(page: Page, depth: number): Promise<PageSnapshot> {
  const headingsLocators = page.locator("h1,h2,h3,h4,h5,h6");
  const headingCount = Math.min(await headingsLocators.count(), 20);
  const headings: { level: number; text: string }[] = [];
  for (let index = 0; index < headingCount; index += 1) {
    const heading = headingsLocators.nth(index);
    if (!(await heading.isVisible().catch(() => false))) continue;
    const text = ((await heading.innerText().catch(() => "")) || "").replace(/\s+/g, " ").trim();
    const tag = ((await heading.evaluate("el => el.tagName").catch(() => "H1")) as string) || "H1";
    if (text) headings.push({ level: Number(tag.substring(1)), text: text.slice(0, 160) });
  }

  const links = await collect(page, "a[href]");
  const buttons = await collect(page, "button, input[type='submit'], input[type='button'], [role='button']");
  const inputs = (await collect(page, "input, textarea")).filter(
    (item) => !["hidden", "submit", "button", "reset"].includes((item.type ?? "text").toLowerCase()),
  );
  const selects = await collect(page, "select");
  const searchFields = [...inputs, ...selects].filter((item) =>
    `${item.type ?? ""} ${item.name} ${item.placeholder ?? ""} ${item.testId ?? ""}`.toLowerCase().includes("search"),
  );

  const formLocators = page.locator("form");
  const formCount = Math.min(await formLocators.count(), 10);
  const forms: ExtractedForm[] = [];
  for (let index = 0; index < formCount; index += 1) {
    const form = formLocators.nth(index);
    if (!(await form.isVisible().catch(() => false))) continue;
    const fields: ExtractedElement[] = [];
    const fieldLocators = form.locator("input, textarea, select");
    const fieldCount = Math.min(await fieldLocators.count(), 20);
    for (let fieldIndex = 0; fieldIndex < fieldCount; fieldIndex += 1) {
      const described = await describeLocator(fieldLocators.nth(fieldIndex));
      if (described && !["hidden", "submit", "button"].includes((described.type ?? "text").toLowerCase())) {
        fields.push(described);
      }
    }
    const submitButtons: ExtractedElement[] = [];
    const submitLocators = form.locator("button, input[type='submit'], input[type='button']");
    const submitCount = Math.min(await submitLocators.count(), 10);
    for (let submitIndex = 0; submitIndex < submitCount; submitIndex += 1) {
      const described = await describeLocator(submitLocators.nth(submitIndex));
      if (described) submitButtons.push(described);
    }
    forms.push({
      name: (await form.getAttribute("aria-label")) || (await form.getAttribute("name")) || (await form.getAttribute("id")) || "form",
      action: (await form.getAttribute("action")) ?? undefined,
      method: (await form.getAttribute("method")) ?? undefined,
      fields,
      submitButtons,
    });
  }

  const tables: { headers: string[]; rowCount: number }[] = [];
  const tableLocators = page.locator("table");
  const tableCount = Math.min(await tableLocators.count(), 8);
  for (let index = 0; index < tableCount; index += 1) {
    const table = tableLocators.nth(index);
    if (!(await table.isVisible().catch(() => false))) continue;
    const headers = (await table.locator("th").allInnerTexts()).map((text) => text.trim()).filter(Boolean);
    tables.push({ headers, rowCount: await table.locator("tr").count() });
  }

  const visibleTextSample = ((await page.locator("body").innerText().catch(() => "")) || "").replace(/\s+/g, " ").trim().slice(0, 4000);

  return {
    url: page.url(),
    title: await page.title(),
    depth,
    headings,
    links,
    buttons,
    inputs,
    selects,
    forms,
    tables,
    searchFields,
    visibleTextSample,
    credentialHints: detectCredentialHints(visibleTextSample),
  };
}
