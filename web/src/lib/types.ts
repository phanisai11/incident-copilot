export interface Incident {
  id: string; title: string; service: string; severity: string;
  description: string; status: string; verdict?: string | null;
  created_by: string; created_at: number; updated_at: number;
  latest_run_id?: string | null;
}
export interface Run {
  id: string; incident_id: string; kind: string; status: string;
  result?: { status?: string; results?: NodeResult[] } | null;
  error?: string | null; started_at?: number | null;
  finished_at?: number | null; created_at: number;
}
export interface NodeResult {
  node: string; agent: string; status: string;
  reason?: string; output?: Record<string, unknown>;
}
export interface RunEvent {
  seq: number; type: string; ts: number;
  payload: Record<string, unknown>;
}
export interface EvalResult {
  id: number; run_id: string; dataset: string; pass_rate: number;
  mean_score: number; verdict: string; created_at: number;
}
export interface ApiKey {
  id: number; key_prefix: string; label: string; revoked: number;
  created_at: number; user: string; role: string;
}
export interface Me { user: string; role: string }

export interface Comment {
  id: number; author: string; body: string; created_at: number;
}
export interface EvalCompare {
  status: string;
  baseline?: { run_id: string; pass_rate: number;
               mean_score: number; verdict: string };
  candidate?: { run_id: string; pass_rate: number;
                mean_score: number; verdict: string };
  mean_delta?: number; improvements?: number; regressions?: number;
  verdict?: string;
  case_deltas?: { case: string; baseline: number;
                  candidate: number; delta: number }[];
}

export interface TelemetryPoint {
  service: string; ts: number; rps: number;
  error_rate: number; p99_ms: number; incident?: string | null;
}
export interface AuditEvent {
  id: number; actor: string; action: string; target: string;
  detail: Record<string, unknown>; created_at: number;
}
