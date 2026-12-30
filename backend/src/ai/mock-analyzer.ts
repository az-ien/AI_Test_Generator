import type { ExplorationResult, GeneratedTestCase, LocatorHint, PageSnapshot, TestStep } from "../types.js";
import { displayLabel } from "./display-label.js";

function nextId(index: number): string {
  return `TC-${String(index).padStart(3, "0")}`;
}

function gotoStep(page: PageSnapshot): TestStep {
  return { action: "goto", value: page.url, pageUrl: page.url };
}

function visibleStep(locator: LocatorHint, target: string, page: PageSnapshot): TestStep {
  return { action: "expectVisible", locator, target, pageUrl: page.url };
}

export function mockAnalyze(exploration: ExplorationResult, categories: string[]): {
  summary: string;
  functionality: string[];
  assumptions: string[];
  testCases: GeneratedTestCase[];
} {
  const cases: GeneratedTestCase[] = [];
  const functionality: string[] = [];
  const assumptions: string[] = [
    "Mock analyzer was used because OPENAI_API_KEY is not configured.",
    "Scenarios are limited to elements observed during exploration.",
  ];

  const startPage = exploration.pages[0];
  const loginHint = startPage?.credentialHints.find((item) => item.username && item.password);
  const loginButton = startPage?.buttons.find((button) => /log\s*in|sign\s*in/i.test(`${button.name} ${button.text}`));
  const loginPassword = startPage?.inputs.find((input) => (input.type ?? "").toLowerCase() === "password");
  const loginUsername = startPage?.inputs.find((input) =>
    /user|email/i.test(`${input.name} ${input.placeholder ?? ""} ${input.inputName ?? ""}`),
  );

  const withAuth = (associatedPage: string, steps: TestStep[]): TestStep[] => {
    if (!startPage || !loginHint?.username || !loginHint.password || !loginButton || !loginPassword || !loginUsername) {
      return steps;
    }
    if (associatedPage === startPage.url || associatedPage === exploration.startUrl) return steps;
    return [
      gotoStep(startPage),
      { action: "fill", locator: loginUsername.locator, target: displayLabel(loginUsername), value: loginHint.username, pageUrl: startPage.url },
      { action: "fill", locator: loginPassword.locator, target: displayLabel(loginPassword), value: loginHint.password, pageUrl: startPage.url },
      { action: "click", locator: loginButton.locator, target: displayLabel(loginButton), pageUrl: startPage.url },
      ...steps,
    ];
  };

  const push = (partial: Omit<GeneratedTestCase, "caseId">) => {
    if (categories.length > 0 && !categories.includes(partial.category)) return;
    cases.push({ ...partial, steps: withAuth(partial.associatedPage, partial.steps), caseId: nextId(cases.length + 1) });
  };

  for (const page of exploration.pages) {
    functionality.push(`Observed page "${page.title || page.url}" with ${page.buttons.length} buttons and ${page.inputs.length} inputs.`);

    push({
      title: `Verify page title and primary content on ${page.title || page.url}`,
      description: "Confirm the explored page loads and shows its observed title and a main heading or body content.",
      category: "ui",
      priority: "High",
      preconditions: ["The target website is reachable."],
      steps: [
        gotoStep(page),
        { action: "expectTitle", value: page.title, pageUrl: page.url },
        ...(page.headings[0]
          ? [{ action: "expectText" as const, value: page.headings[0].text, pageUrl: page.url }]
          : []),
      ],
      testData: {},
      expectedResult: `The page title should be "${page.title}".`,
      associatedPage: page.url,
      relatedElements: page.headings.map((heading) => heading.text),
      assumptions: ["The page title remains stable between exploration and execution."],
    });

    for (const button of page.buttons.filter((item) => !/all items|logout|reset|dynamic catalog|close menu/i.test(`${item.name} ${item.text}`)).slice(0, 4)) {
      push({
        title: `Verify button "${displayLabel(button)}" is visible`,
        description: "Confirm an observed button is visible and enabled on the page.",
        category: "ui",
        priority: "Medium",
        preconditions: [`${page.url} is accessible.`],
        steps: [gotoStep(page), visibleStep(button.locator, displayLabel(button), page)],
        testData: {},
        expectedResult: `The button "${displayLabel(button)}" is visible.`,
        associatedPage: page.url,
        relatedElements: [displayLabel(button)],
        assumptions: [],
      });
    }

    const loginButton = page.buttons.find((button) => /log\s*in|sign\s*in/i.test(`${button.name} ${button.text}`));
    const password = page.inputs.find((input) => (input.type ?? "").toLowerCase() === "password");
    const username = page.inputs.find((input) =>
      /user|email/i.test(`${input.name} ${input.placeholder ?? ""} ${input.inputName ?? ""}`),
    );
    const hint = page.credentialHints.find((item) => item.username && item.password);

    if (loginButton && password && username) {
      push({
        title: "Reject login when username and password are empty",
        description: "Submit the observed login form with empty required fields and expect the user to remain unauthenticated.",
        category: "negative",
        priority: "High",
        preconditions: ["Login page is accessible."],
        steps: [
          gotoStep(page),
          { action: "click", locator: loginButton.locator, target: displayLabel(loginButton), pageUrl: page.url },
          { action: "expectVisible", locator: loginButton.locator, target: displayLabel(loginButton), pageUrl: page.url },
        ],
        testData: { username: "", password: "" },
        expectedResult: "Login does not succeed and the login control remains visible.",
        associatedPage: page.url,
        relatedElements: [displayLabel(username), displayLabel(password), displayLabel(loginButton)],
        assumptions: ["Empty submission is rejected by the application."],
      });

      push({
        title: "Reject login with invalid credentials",
        description: "Enter clearly invalid credentials into the observed login form.",
        category: "negative",
        priority: "High",
        preconditions: ["Login page is accessible."],
        steps: [
          gotoStep(page),
          { action: "fill", locator: username.locator, target: displayLabel(username), value: "invalid_user", pageUrl: page.url },
          { action: "fill", locator: password.locator, target: displayLabel(password), value: "invalid_password", pageUrl: page.url },
          { action: "click", locator: loginButton.locator, target: displayLabel(loginButton), pageUrl: page.url },
          { action: "expectVisible", locator: loginButton.locator, target: displayLabel(loginButton), pageUrl: page.url },
        ],
        testData: { username: "invalid_user", password: "invalid_password" },
        expectedResult: "The user remains on the login page.",
        associatedPage: page.url,
        relatedElements: [displayLabel(username), displayLabel(password), displayLabel(loginButton)],
        assumptions: ["invalid_user / invalid_password are not valid accounts."],
      });

      push({
        title: "Reject login when password is missing",
        description: "Fill only the username field and submit the login form.",
        category: "boundary",
        priority: "Medium",
        preconditions: ["Login page is accessible."],
        steps: [
          gotoStep(page),
          { action: "fill", locator: username.locator, target: displayLabel(username), value: hint?.username ?? "boundary_user", pageUrl: page.url },
          { action: "click", locator: loginButton.locator, target: displayLabel(loginButton), pageUrl: page.url },
          { action: "expectVisible", locator: password.locator, target: displayLabel(password), pageUrl: page.url },
        ],
        testData: { username: hint?.username ?? "boundary_user", password: "" },
        expectedResult: "Login does not succeed without a password.",
        associatedPage: page.url,
        relatedElements: [displayLabel(username), displayLabel(password)],
        assumptions: ["Password is required."],
      });

      if (hint?.username && hint.password) {
        const landing = exploration.pages.find((item) => item.url !== page.url) ?? page;
        push({
          title: "Login with credentials published on the page",
          description: "Use the demo credentials that were visible on the login page.",
          category: "positive",
          priority: "High",
          preconditions: ["Login page is accessible.", "Published demo credentials are still valid."],
          steps: [
            gotoStep(page),
            { action: "fill", locator: username.locator, target: displayLabel(username), value: hint.username, pageUrl: page.url },
            { action: "fill", locator: password.locator, target: displayLabel(password), value: hint.password, pageUrl: page.url },
            { action: "click", locator: loginButton.locator, target: displayLabel(loginButton), pageUrl: page.url },
            { action: "expectUrl", value: landing.url, pageUrl: landing.url },
          ],
          testData: { username: hint.username, password: hint.password },
          expectedResult: `The user leaves the login page and reaches ${landing.url}.`,
          associatedPage: page.url,
          relatedElements: [displayLabel(username), displayLabel(password), displayLabel(loginButton)],
          assumptions: ["The credentials printed on the page are intended for demo use."],
        });
      } else {
        assumptions.push("No successful login case was generated because credentials were not observed.");
      }
    }

    const addToCart = page.buttons.filter((button) => /add to cart|add-to-cart/i.test(`${button.name} ${button.text} ${button.testId ?? ""}`));
    const cartControl = page.buttons.find((button) => /cart/i.test(`${button.name} ${button.text} ${button.testId ?? ""}`))
      ?? page.links.find((link) => /cart/i.test(`${link.name} ${link.text} ${link.testId ?? ""}`));
    if (addToCart[0]) {
      push({
        title: `Add an item to the cart using "${displayLabel(addToCart[0])}"`,
        description: "Click an observed Add to cart button and confirm the control remains available or changes state.",
        category: "functional",
        priority: "High",
        preconditions: ["The catalog page is accessible."],
        steps: [
          gotoStep(page),
          { action: "click", locator: addToCart[0].locator, target: displayLabel(addToCart[0]), pageUrl: page.url },
          cartControl
            ? visibleStep(cartControl.locator, displayLabel(cartControl), page)
            : visibleStep(addToCart[0].locator, displayLabel(addToCart[0]), page),
        ],
        testData: {},
        expectedResult: "The add-to-cart action is accepted by the page.",
        associatedPage: page.url,
        relatedElements: [displayLabel(addToCart[0])],
        assumptions: ["The first observed Add to cart button can be clicked without payment."],
      });
    }

    if (page.selects[0]) {
      push({
        title: `Verify dropdown "${displayLabel(page.selects[0])}" is available`,
        description: "Confirm an observed dropdown is visible.",
        category: "functional",
        priority: "Medium",
        preconditions: [`${page.url} is accessible.`],
        steps: [gotoStep(page), visibleStep(page.selects[0].locator, displayLabel(page.selects[0]), page)],
        testData: {},
        expectedResult: "The dropdown is visible.",
        associatedPage: page.url,
        relatedElements: [displayLabel(page.selects[0])],
        assumptions: [],
      });
    }

    if (page.searchFields[0]) {
      push({
        title: "Search field accepts input",
        description: "Type a short query into the observed search field.",
        category: "functional",
        priority: "Medium",
        preconditions: [`${page.url} is accessible.`],
        steps: [
          gotoStep(page),
          {
            action: "fill",
            locator: page.searchFields[0].locator,
            target: displayLabel(page.searchFields[0]),
            value: "test",
            pageUrl: page.url,
          },
          visibleStep(page.searchFields[0].locator, displayLabel(page.searchFields[0]), page),
        ],
        testData: { query: "test" },
        expectedResult: "The search field remains visible after input.",
        associatedPage: page.url,
        relatedElements: [displayLabel(page.searchFields[0])],
        assumptions: ["A search results assertion was not generated because result behavior was not fully observed."],
      });
    }

    const internalLink = page.links.find((link) => {
      if (!link.href || !link.name) return false;
      try {
        return new URL(link.href).hostname === new URL(page.url).hostname && !link.href.endsWith("#");
      } catch {
        return false;
      }
    });
    if (internalLink?.href) {
      push({
        title: `Navigate using link "${displayLabel(internalLink)}"`,
        description: "Follow an observed in-page link and confirm navigation occurs.",
        category: "functional",
        priority: "Medium",
        preconditions: [`${page.url} is accessible.`],
        steps: [
          gotoStep(page),
          { action: "click", locator: internalLink.locator, target: displayLabel(internalLink), pageUrl: page.url },
          { action: "expectUrl", value: internalLink.href, pageUrl: internalLink.href },
        ],
        testData: {},
        expectedResult: `The browser navigates toward ${internalLink.href}.`,
        associatedPage: page.url,
        relatedElements: [displayLabel(internalLink)],
        assumptions: ["The link remains available and is safe to open."],
      });
    }
  }

  const unique = cases.filter(
    (item, index, all) => all.findIndex((other) => other.title === item.title) === index,
  );

  return {
    summary: `Observed ${exploration.pages.length} page(s) and generated ${unique.length} evidence-based scenarios.`,
    functionality,
    assumptions,
    testCases: unique.slice(0, 25).map((item, index) => ({ ...item, caseId: nextId(index + 1) })),
  };
}
