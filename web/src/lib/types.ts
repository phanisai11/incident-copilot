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

export interface EvidenceLog {
  ts: string; level: string; msg: string;
}
export interface EvidencePack {
  incident_id: string; service: string; severity: string;
  team: string; tier: string; environment: string;
  components: string[]; dependencies: string[];
  failure_mode: string; failure_mode_label: string;
  runbook: string;
  window: { start: string; end: string; minutes: number;
            onset_min: number };
  metrics: { t: string; rps: number; error_rate: number;
             p99_ms: number }[];
  metric_summary: { rps_baseline: number; rps_floor: number;
    error_rate_baseline: number; error_rate_peak: number;
    p99_peak_ms: number };
  logs: EvidenceLog[];
  log_summary: { total_lines: number; error_count: number;
    warn_count: number; first_error_ts: string | null;
    last_error_ts: string | null; top_signature: string };
  deploy: { sha: string; service: string; deployed_at: string;
            author: string; title: string;
            minutes_before_onset: number } | null;
  error_budget: { slo_target: string;
    error_minutes_this_incident: number;
    monthly_budget_remaining_pct: number;
    breached: boolean; burn_rate_x: number };
  impact: { estimated_failed_requests: number; error_minutes: number;
    affected_endpoints: string[]; affected_dependencies: string[];
    customer_facing: boolean };
  generated_at: string; generator: string;
}
