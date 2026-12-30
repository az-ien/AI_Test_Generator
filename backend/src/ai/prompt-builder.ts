import type { ExplorationResult } from "../types.js";

export function buildAnalysisPrompt(exploration: ExplorationResult, categories: string[]): string {
  const compactPages = exploration.pages.map((page) => ({
    url: page.url,
    title: page.title,
    headings: page.headings,
    links: page.links.slice(0, 25).map((item) => ({ name: item.name, text: item.text, href: item.href, locator: item.locator })),
    buttons: page.buttons.slice(0, 25).map((item) => ({ name: item.name, text: item.text, locator: item.locator })),
    inputs: page.inputs.slice(0, 25).map((item) => ({
      name: item.name,
      text: item.text,
      type: item.type,
      placeholder: item.placeholder,
      required: item.required,
      locator: item.locator,
    })),
    selects: page.selects.map((item) => ({ name: item.name, text: item.text, locator: item.locator })),
    forms: page.forms.map((form) => ({
      name: form.name,
      fields: form.fields.map((field) => field.name || field.placeholder || field.text),
      submitButtons: form.submitButtons.map((button) => button.text || button.name),
    })),
    searchFields: page.searchFields.map((item) => item.name || item.placeholder || item.text),
    credentialHints: page.credentialHints,
    visibleTextSample: page.visibleTextSample.slice(0, 1200),
  }));

  return `You are a senior QA automation architect.
Analyze ONLY the observed website evidence below and generate structured test cases.

Rules:
- Do not invent functionality, pages, credentials, or workflows.
- If credentials were not observed, do not create a successful authenticated login case.
- Mark assumptions clearly.
- Avoid duplicate scenarios.
- Prefer semantic locators from the evidence.
- Use visible labels in titles, such as "Login" or "Add to cart". Do not use data-test ids as titles.
- Cover these categories when evidence supports them: ${categories.join(", ")}.
- Each step must use one of: goto, fill, click, select, expectVisible, expectUrl, expectText, expectTitle.
- Return JSON only.

Observed exploration:
${JSON.stringify({ startUrl: exploration.startUrl, pages: compactPages, actions: exploration.actions }, null, 2)}

Return JSON with this shape:
{
  "summary": "string",
  "functionality": ["string"],
  "assumptions": ["string"],
  "testCases": [
    {
      "caseId": "TC-001",
      "title": "string",
      "description": "string",
      "category": "functional|positive|negative|boundary|ui",
      "priority": "High|Medium|Low",
      "preconditions": ["string"],
      "steps": [{ "action": "goto", "value": "https://...", "pageUrl": "https://..." }],
      "testData": { "key": "value" },
      "expectedResult": "string",
      "associatedPage": "string",
      "relatedElements": ["string"],
      "assumptions": ["string"]
    }
  ]
}`;
}
