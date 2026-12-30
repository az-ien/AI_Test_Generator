export type ScanStatus = "pending" | "running" | "completed" | "failed";
export type ApprovalStatus = "pending" | "approved" | "rejected";
export type ExecutionStatus = "pending" | "running" | "completed" | "failed";
export type TestCategory = "functional" | "positive" | "negative" | "boundary" | "ui";
export type Priority = "High" | "Medium" | "Low";

export interface LocatorHint {
  strategy: "testId" | "role" | "label" | "placeholder" | "text" | "css";
  value: string;
  role?: string;
  name?: string;
}

export interface ExtractedElement {
  tag: string;
  role: string;
  name: string;
  text: string;
  type?: string;
  href?: string;
  placeholder?: string;
  label?: string;
  id?: string;
  testId?: string;
  inputName?: string;
  required?: boolean;
  disabled?: boolean;
  locator: LocatorHint;
}

export interface ExtractedForm {
  name: string;
  action?: string;
  method?: string;
  fields: ExtractedElement[];
  submitButtons: ExtractedElement[];
}

export interface PageSnapshot {
  url: string;
  title: string;
  depth: number;
  headings: { level: number; text: string }[];
  links: ExtractedElement[];
  buttons: ExtractedElement[];
  inputs: ExtractedElement[];
  selects: ExtractedElement[];
  forms: ExtractedForm[];
  tables: { headers: string[]; rowCount: number }[];
  searchFields: ExtractedElement[];
  visibleTextSample: string;
  credentialHints: CredentialHint[];
  screenshotRef?: string;
}

export interface CredentialHint {
  username?: string;
  password?: string;
  source: string;
}

export interface ExplorationAction {
  type: "navigate" | "login" | "skip" | "limit";
  url?: string;
  detail: string;
  at: string;
}

export interface ExplorationResult {
  startUrl: string;
  origin: string;
  pages: PageSnapshot[];
  actions: ExplorationAction[];
  discoveredUrls: string[];
  limits: {
    maxPages: number;
    maxDepth: number;
    navigationTimeoutMs: number;
    explorationTimeoutMs: number;
  };
}

export interface TestStep {
  action: "goto" | "fill" | "click" | "select" | "expectVisible" | "expectUrl" | "expectText" | "expectTitle";
  target?: string;
  value?: string;
  locator?: LocatorHint;
  pageUrl?: string;
}

export interface GeneratedTestCase {
  caseId: string;
  title: string;
  description: string;
  category: TestCategory;
  priority: Priority;
  preconditions: string[];
  steps: TestStep[];
  testData: Record<string, string>;
  expectedResult: string;
  associatedPage: string;
  relatedElements: string[];
  assumptions: string[];
}

export interface ProgressEvent {
  type: string;
  message: string;
  data?: unknown;
  at: string;
}
