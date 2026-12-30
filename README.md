# Testonic

A local, TypeScript-based platform that explores a website with Playwright, generates evidence-based test scenarios, converts approved scenarios into a Playwright TypeScript project, executes those tests in an isolated runner, and exports the project as a ZIP.

Testonic is a working web application that turns a website URL into executable Playwright TypeScript tests. It is inspired by TestForge-style website-to-automation workflows.

## Agent resume instructions

**Any agent resuming this work must read this README first, especially [Phase status](#phase-status) and [What's left](#whats-left), before changing code.** Continue from the recorded completion status. Do not restart finished phases or skip unfinished items.

After each phase, update both sections with:

- which phases are done
- which phases or tasks are left
- known issues or blockers
- the next concrete step

## Project overview

Users enter a website URL they own or are authorized to test. The backend launches Chromium, explores reachable pages within safety limits, extracts semantic page information, and asks an AI model (or a local mock analyzer) to propose test cases. Users review and approve those cases. The platform then generates a Playwright Test project in TypeScript, validates it, runs it in isolation, shows reports, and lets the user download the project.

## Architecture

```
frontend/                 Next.js UI (dashboard, projects, scans, cases, code, executions)
backend/                  Express API and services
  src/exploration/        Playwright crawl, DOM and accessibility extraction
  src/ai/                 Website analysis and scenario generation
  src/generation/         Page objects, specs, fixtures, TypeScript validation
  src/execution/          Isolated Playwright Test runner
  src/security/           URL validation, SSRF checks, sandbox helpers
  src/reporting/          JSON/HTML execution reports
prisma/                   SQLite schema
generated-projects/       Per-project Playwright TypeScript output
artifacts/                Screenshots, traces, HTML reports
```

Progress for scans and executions is streamed with Server-Sent Events.

## Features

- Dashboard with scan, generation, and execution statistics
- New project form: URL, optional name, Chromium, test categories
- Controlled website exploration with live progress
- Editable, approvable, rejectable, regenerable test cases
- Playwright TypeScript generation with Page Object Model
- TypeScript validation and one limited repair attempt
- Isolated execution, live logs, screenshots, traces, JSON and HTML reports
- Rerun all tests, failed tests, or a single test
- ZIP download of an independently runnable Playwright project

## Technology stack

| Layer | Technology |
| --- | --- |
| Frontend | Next.js, React, TypeScript, Tailwind CSS, Lucide |
| Backend | Node.js, Express, TypeScript |
| Browser automation | Playwright, Playwright Test (TypeScript) |
| AI | OpenAI API, structured JSON, Zod |
| Database | SQLite, Prisma ORM |
| Execution | Playwright Test runner in a temporary isolated directory |

All application and generated test code is TypeScript.

## Installation

Requirements: Node.js 20+ and npm.

```bash
cd D:\GIT\AI_Test_Generator
copy .env.example .env
npm install
npx playwright install chromium
npm run db:setup
npm run dev
```

- Frontend: http://localhost:3000
- Backend: http://localhost:4000

If `OPENAI_API_KEY` is empty, the app uses the mock analyzer so the full workflow still runs locally.

## Environment configuration

See `.env.example`.

- `DATABASE_URL` — SQLite file path
- `OPENAI_API_KEY` — optional; mock mode if unset
- `OPENAI_MODEL` — default `gpt-4o-mini`
- `MAX_PAGES`, `MAX_DEPTH`, `NAVIGATION_TIMEOUT_MS`, `EXPLORATION_TIMEOUT_MS`
- `EXECUTION_TIMEOUT_MS`
- `ALLOW_PRIVATE_URLS` — keep `false` unless scanning a local site you own

Never commit `.env` or expose API keys to the frontend.

## How to enter a website URL

1. Open **New project**.
2. Enter a public `http` or `https` URL, for example `https://www.saucedemo.com/`.
3. Optionally set a project name, keep Chromium, and choose test categories.
4. Start exploration.

Only scan websites you own or are explicitly authorized to test.

## How website exploration works

The exploration service:

1. Validates the URL and blocks localhost, private IPs, and cloud metadata endpoints by default.
2. Resolves DNS and re-checks redirects.
3. Launches Chromium and visits the start URL.
4. Waits for the page to become usable.
5. Captures title, URL, headings, links, buttons, inputs, forms, roles, accessible names, and a screenshot.
6. Follows internal navigation links only, within page, depth, and timeout limits.
7. Avoids submitting unknown forms, payments, deletions, and other destructive actions.
8. Detects duplicate pages and navigation loops.
9. If a login page **publishes demo credentials in visible text**, it may sign in once so authenticated pages can be observed. It does not invent credentials or bypass CAPTCHA, MFA, or access controls.

## How AI generates scenarios

Collected page evidence is sent to OpenAI, or to the mock analyzer if no key is configured. Scenarios must be based on observed pages and elements. The generator covers functional, positive, negative, boundary, and UI cases when the evidence supports them. It must not invent features or credentials, and it must mark assumptions.

## How to approve test cases

On the project test-case screen you can view, edit, approve, reject, regenerate, and multi-select cases. Code generation uses approved cases only.

## How Playwright code is generated

Approved cases become a TypeScript Playwright project:

```
generated-project/
  pages/
  tests/
  fixtures/
  test-data/
  playwright.config.ts
  package.json
  tsconfig.json
  README.md
```

The generator uses Playwright Test, page objects, semantic locators, fixtures, and assertions. It does not add placeholder tests for unsupported flows. Generated TypeScript is compiled before the files are treated as ready.

## How to execute tests

From the code or execution screen, run all tests, failed tests, or one test. The runner copies the generated project into a temporary directory, executes Playwright Test with timeouts, stores screenshots and traces, and writes JSON and HTML reports. Execution history is saved in SQLite.

## How to download the generated project

Use **Download ZIP**. The archive includes Playwright config, TypeScript tests, page objects, fixtures, test data, `package.json`, and setup instructions. After unzip:

```bash
npm install
npx playwright install chromium
npx playwright test
```

## Security limitations

- Localhost, private IP ranges, and metadata endpoints are blocked by default.
- DNS and redirects are revalidated.
- Browser navigation stays on the authorized target host.
- Exploration page count, depth, and time are limited.
- Unknown forms are not submitted.
- Authentication, CAPTCHA, and security controls are not bypassed.
- Generated code is sanitized and executed outside the main backend process.
- Uploads are unused in the MVP; request sizes are still limited.
- This tool does not grant permission to test third-party sites.

## Sample website and demonstration workflow

Sample URL: [https://www.saucedemo.com/](https://www.saucedemo.com/)

1. Create a project with that URL.
2. Watch exploration discover the login page and, using credentials published on that page, subsequent inventory pages.
3. Generate test cases and approve the relevant ones.
4. Generate Playwright TypeScript code and confirm validation succeeds.
5. Execute the tests and review pass/fail results, screenshots, and traces.
6. Download the ZIP and run it locally.

## Screenshots

### Dashboard

![Dashboard](docs/screenshots/dashboard.png)

### New project

![New project](docs/screenshots/new-project.png)

### Website exploration

![Website exploration](docs/screenshots/scan.png)

### Generated test cases

![Generated test cases](docs/screenshots/test-cases.png)

### Generated Playwright TypeScript

![Generated Playwright TypeScript](docs/screenshots/generated-code.png)

### Execution results

![Execution results](docs/screenshots/execution.png)

## Phase status

**Last updated:** 2026-12-30  
**Overall:** All 5 planned phases are done. OpenAI verification with a real key and the optional local-site scan are still left.

Agents must read this table before resuming work.

| Phase | Name | Status |
| --- | --- | --- |
| 1 | Website exploration | Done |
| 2 | AI test planning | Done |
| 3 | Playwright TypeScript code generation | Done |
| 4 | Test execution | Done |
| 5 | Dashboard and project management | Done |

### Done

- Phase 1 — Website exploration: URL input, SSRF checks, Playwright TypeScript crawl, DOM/accessibility extraction, live scan UI. Verified on `https://www.saucedemo.com/`.
- Phase 2 — AI test planning: OpenAI structured output, mock analyzer when no API key, editable/approvable/rejectable/regenerable test cases.
- Phase 3 — Playwright TypeScript code generation: page objects, fixtures, specs, config, TypeScript validation, ZIP download.
- Phase 4 — Test execution: isolated runner, live logs, traces, JSON/HTML reports, reruns, SQLite history.
- Phase 5 — Dashboard and project management: stats, recent projects/executions, project history, README, screenshots, end-to-end browser verification.

Verified Sauce Demo run: 5 pages discovered, 14 approved cases, TypeScript validation passed, 14/14 generated tests passed, ZIP downloaded.

Follow-up verification: the product is named Testonic; generated titles use visible labels such as `Login` and `Add to cart`; a forced failure attached `test-failed-1.png` only to `TC-002 Verify button "Login" is visible`.

### Left

- Verify OpenAI scenario generation with a real `OPENAI_API_KEY`. Current runs use the mock analyzer because the key is empty.
- Optional: allow scanning local sites you own with `ALLOW_PRIVATE_URLS=true`.

## What's left

Agents must read this section before resuming work.

### Phases done

- [x] Phase 1 — Website exploration
- [x] Phase 2 — AI test planning
- [x] Phase 3 — Playwright TypeScript code generation
- [x] Phase 4 — Test execution
- [x] Phase 5 — Dashboard and project management

### Phases left

- None of the five planned phases are left.

### Work left

- [x] Capture failure screenshots more consistently and attach them to the matching test result
- [x] Improve generated case titles so they use visible labels instead of `data-test` ids
- [x] Change the project name to Testonic
- [ ] Add a real `OPENAI_API_KEY` and verify OpenAI scenario generation, not only mock mode
- [ ] Optional: allow scanning local sites you own by setting `ALLOW_PRIVATE_URLS=true`

### Known issues / blockers

- `OPENAI_API_KEY` is empty in this environment, so scenario generation currently uses the mock analyzer. `/api/status` reports `analyzer: "mock"` until a key is configured.
- Sauce Demo returns HTTP 404 when some authenticated URLs are reloaded directly; exploration treats a usable page body as success and uses in-app navigation for client-side routes.
- Published demo credentials on a login page may be used once so authenticated screens can be observed. Credentials are never invented.

### Next step

If work resumes, add a real `OPENAI_API_KEY` and verify OpenAI scenario generation. Do not rebuild completed phases unless a regression is found. After finishing any item, update **Phase status** and **What's left**. Do not enable `ALLOW_PRIVATE_URLS` unless local-site scanning is explicitly requested.
