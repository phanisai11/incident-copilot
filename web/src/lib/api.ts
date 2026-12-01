const KEY = "icp_api_key";
// empty string = same-origin (production behind ALB path routing);
// set NEXT_PUBLIC_API_URL=http://localhost:8000 for local dev/direct API
export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "";
const BASE = API_URL || "";

export function getKey(): string {
  if (typeof window === "undefined") return "";
  return localStorage.getItem(KEY) ?? "";
}
export function setKey(k: string) {
  localStorage.setItem(KEY, k);
}
export function clearKey() { localStorage.removeItem(KEY); }

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${getKey()}`,
      ...(init?.headers ?? {}),
    },
  });
  if (res.status === 401) {
    clearKey();
    window.dispatchEvent(new Event("icp:unauthorized"));
    throw new Error("unauthorized");
  }
  if (!res.ok) throw new Error(`${res.status}: ${await res.text()}`);
  return res.json() as Promise<T>;
}

export const api = {
  me: () => req<import("./types").Me>("/v1/me"),
  incidents: (status?: string) =>
    req<import("./types").Incident[]>(
      `/v1/incidents${status ? `?status=${status}` : ""}`),
  incident: (id: string) =>
    req<import("./types").Incident>(`/v1/incidents/${id}`),
  createIncident: (b: { title: string; service: string;
                         severity: string; description?: string }) =>
    req<import("./types").Incident>("/v1/incidents",
      { method: "POST", body: JSON.stringify(b) }),
  runs: (incidentId?: string) =>
    req<import("./types").Run[]>(
      `/v1/runs${incidentId ? `?incident_id=${incidentId}` : ""}`),
  run: (id: string) => req<import("./types").Run>(`/v1/runs/${id}`),
  events: (runId: string, after = 0) =>
    req<import("./types").RunEvent[]>(
      `/v1/runs/${runId}/events?after=${after}&limit=500`),
  evals: (runId?: string) =>
    req<import("./types").EvalResult[]>(
      `/v1/evals${runId ? `?run_id=${runId}` : ""}`),
  keys: () => req<import("./types").ApiKey[]>("/v1/keys"),
  createKey: (b: { user_name: string; role: string; label?: string }) =>
    req<{ api_key: string }>("/v1/keys",
      { method: "POST", body: JSON.stringify(b) }),
  revokeKey: (id: number) =>
    req<{ revoked: number }>(`/v1/keys/${id}`, { method: "DELETE" }),
  comments: (incidentId: string) =>
    req<{ comments: import("./types").Comment[] }>(
      `/v1/incidents/${incidentId}/comments`),
  addComment: (incidentId: string, body: string) =>
    req<{ id: number }>(`/v1/incidents/${incidentId}/comments`,
      { method: "POST", body: JSON.stringify({ body }) }),
  compareEvals: (runId: string, withRun: string) =>
    req<import("./types").EvalCompare>(
      `/v1/runs/${runId}/compare?with_run=${withRun}`),
  startRun: (incidentId: string) =>
    req<import("./types").Run>(`/v1/incidents/${incidentId}/runs`,
      { method: "POST" }),
  simulate: () =>
    req<{ incident_id: string; run_id: string; service: string;
          severity: string }>("/v1/simulate", { method: "POST" }),
  telemetry: () =>
    req<{ services: Record<string, import("./types").TelemetryPoint[]>; ticks: number }>(
      "/v1/telemetry"),
  evidence: (incidentId: string) =>
    req<import("./types").EvidencePack>(
      `/v1/incidents/${incidentId}/evidence`),
  audit: (limit = 200) =>
    req<{ events: import("./types").AuditEvent[] }>(`/v1/audit?limit=${limit}`),
  async postmortemText(runId: string): Promise<string> {
    const res = await fetch(`${BASE}/v1/runs/${runId}/postmortem.md`, {
      headers: { Authorization: `Bearer ${getKey()}` },
    });
    if (!res.ok) throw new Error(`${res.status}`);
    return res.text();
  },
};

function wsBase(): string {
  if (API_URL) return API_URL.replace(/^http/, "ws");
  if (typeof window !== "undefined")
    return `${location.protocol === "https:" ? "wss" : "ws"}://${location.host}`;
  return "ws://localhost:8000";
}

export function wsTelemetryUrl(): string {
  return `${wsBase()}/v1/ws/telemetry?key=${encodeURIComponent(getKey())}`;
}

export function wsUrl(runId: string, after = 0): string {
  const base = wsBase();
  return `${base}/v1/ws/runs/${runId}?key=${encodeURIComponent(getKey())}&after=${after}`;
}
