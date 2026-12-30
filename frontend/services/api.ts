const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_URL}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
    cache: "no-store",
  });

  if (!response.ok) {
    const body = await response.json().catch(() => ({ error: response.statusText }));
    throw new Error(body.error ?? "Request failed");
  }

  return response.json() as Promise<T>;
}

export const api = {
  url: API_URL,
  status: () => request<any>("/api/status"),
  dashboard: () => request<any>("/api/dashboard"),
  projects: () => request<any[]>("/api/projects"),
  project: (id: string) => request<any>(`/api/projects/${id}`),
  createProject: (payload: unknown) =>
    request<any>("/api/projects", { method: "POST", body: JSON.stringify(payload) }),
  createScan: (projectId: string) =>
    request<any>("/api/scans", { method: "POST", body: JSON.stringify({ projectId }) }),
  scan: (id: string) => request<any>(`/api/scans/${id}`),
  generateCases: (projectId: string) =>
    request<any>("/api/test-cases/generate", { method: "POST", body: JSON.stringify({ projectId }) }),
  patchCase: (id: string, payload: unknown) =>
    request<any>(`/api/test-cases/${id}`, { method: "PATCH", body: JSON.stringify(payload) }),
  regenerateCase: (id: string) => request<any>(`/api/test-cases/${id}/regenerate`, { method: "POST" }),
  generateCode: (projectId: string, testCaseIds?: string[]) =>
    request<any>("/api/tests/generate-code", {
      method: "POST",
      body: JSON.stringify({ projectId, testCaseIds }),
    }),
  updateFile: (id: string, sourceCode: string) =>
    request<any>(`/api/files/${id}`, { method: "PATCH", body: JSON.stringify({ sourceCode }) }),
  createExecution: (payload: unknown) =>
    request<any>("/api/executions", { method: "POST", body: JSON.stringify(payload) }),
  execution: (id: string) => request<any>(`/api/executions/${id}`),
};
