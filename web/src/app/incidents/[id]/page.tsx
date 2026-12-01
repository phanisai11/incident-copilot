"use client";
import { use, useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Box, Grid, Card, CardContent, Typography, Button, Chip,
  Alert, CircularProgress, Stack, Divider, IconButton, Tooltip,
  Accordion, AccordionSummary, AccordionDetails,
} from "@mui/material";
import {
  ArrowBackOutlined, DownloadOutlined, ScienceOutlined,
  ExpandMoreOutlined, PlayArrowOutlined,
} from "@mui/icons-material";
import AuthGate from "@/components/AuthGate";
import EventStream from "@/components/EventStream";
import Comments from "@/components/Comments";
import EvidencePanel from "@/components/EvidencePanel";
import { StatusChip, SevChip } from "@/components/ui";
import { api } from "@/lib/api";
import type { EvalCompare, EvalResult, Incident, Run } from "@/lib/types";

const NODE_ORDER = ["scout", "analyst", "decider", "escalation_officer",
                    "planner", "scribe"];
const NODE_LABEL: Record<string, string> = {
  scout: "Scout", analyst: "Analyst", decider: "Decider",
  escalation_officer: "Escalation", planner: "Planner", scribe: "Scribe",
};
const NODE_DESC: Record<string, string> = {
  scout: "gathers telemetry signals",
  analyst: "scores risk",
  decider: "issues verdict",
  escalation_officer: "pages on-call (SEV-1 only)",
  planner: "drafts mitigation steps",
  scribe: "writes postmortem",
};

function GraphPipeline({ run }: { run: Run | undefined }) {
  const results = run?.result?.results ?? [];
  const byNode = new Map(results.map((r) => [r.node, r]));
  const completed = new Set(results.filter((r) =>
    r.status === "completed").map((r) => r.node));
  const failed = new Set(results.filter((r) =>
    r.status === "failed").map((r) => r.node));

  return (
    <Card>
      <CardContent sx={{ p: "18px 20px !important" }}>
        <Box sx={{ display: "flex", alignItems: "center",
          justifyContent: "space-between", mb: 2.5 }}>
          <Typography variant="subtitle2" sx={{ fontWeight: 700,
            fontSize: 13 }}>Agent investigation graph</Typography>
          {run && <StatusChip value={run.status} />}
        </Box>
        <Box sx={{ display: "flex", alignItems: "stretch", gap: 0,
          overflowX: "auto", pb: 1 }}>
          {NODE_ORDER.map((nid, idx) => {
            const r = byNode.get(nid);
            const done = completed.has(nid);
            const bad = failed.has(nid);
            const active = r && !done && !bad &&
              run?.status === "running";
            const border = done ? "rgba(52,211,153,0.5)"
              : bad ? "rgba(248,113,113,0.5)"
              : active ? "rgba(56,189,248,0.6)"
              : "rgba(148,163,184,0.15)";
            const bg = done ? "rgba(52,211,153,0.08)"
              : bad ? "rgba(248,113,113,0.08)"
              : active ? "rgba(56,189,248,0.08)"
              : "rgba(148,163,184,0.04)";
            return (
              <Box key={nid} sx={{ display: "flex", alignItems: "center",
                flexShrink: 0 }}>
                <Box sx={{
                  width: 118, borderRadius: "10px", border: `1px solid
                    ${border}`, bgcolor: bg, px: 1.25, py: 1.25,
                  textAlign: "center",
                }}>
                  <Typography sx={{ fontSize: 10, fontWeight: 700,
                    letterSpacing: 0.6, textTransform: "uppercase",
                    color: done ? "#34D399" : bad ? "#F87171"
                      : active ? "#7DD3FC" : "#64748B" }}>
                    {NODE_LABEL[nid]}</Typography>
                  <Typography sx={{ fontSize: 9.5, mt: 0.25,
                    color: done ? "rgba(52,211,153,0.7)"
                      : bad ? "#F87171"
                      : active ? "rgba(125,211,252,0.8)"
                      : "#475569", lineHeight: 1.3 }}>
                    {done ? "complete" : bad ? "failed"
                      : active ? "running…" : "waiting"}</Typography>
                </Box>
                {idx < NODE_ORDER.length - 1 && (
                  <Box sx={{ width: 18, height: 2,
                    bgcolor: done ? "rgba(52,211,153,0.5)"
                      : "rgba(148,163,184,0.15)" }} />)}
              </Box>);
          })}
        </Box>
        {results.length > 0 && (
          <Box sx={{ mt: 2.5, display: "flex", flexDirection: "column",
            gap: 0.75 }}>
            {results.map((n) => (
              <Accordion key={n.node} disableGutters elevation={0}
                sx={{ bgcolor: "rgba(148,163,184,0.04)",
                  border: "1px solid rgba(148,163,184,0.10)",
                  borderRadius: "8px !important", "&:before": { display:
                    "none" } }}>
                <AccordionSummary expandIcon={
                  <ExpandMoreOutlined sx={{ fontSize: 16 }} />}
                  sx={{ minHeight: 38, "& .MuiAccordionSummary-content":
                    { my: 0.5 } }}>
                  <Box sx={{ display: "flex", alignItems: "center",
                    gap: 1.25, width: "100%" }}>
                    <StatusChip value={n.status} />
                    <Typography sx={{ fontFamily: "monospace",
                      fontSize: 12, fontWeight: 600,
                      minWidth: 110 }}>{n.agent}</Typography>
                    <Typography variant="caption"
                      color="text.secondary" sx={{ flex: 1,
                        overflow: "hidden", textOverflow: "ellipsis",
                        whiteSpace: "nowrap" }}>
                      {NODE_DESC[n.node] ?? n.reason ?? ""}</Typography>
                  </Box>
                </AccordionSummary>
                {n.output && (
                  <AccordionDetails sx={{ pt: 0 }}>
                    <Box component="pre" sx={{
                      fontFamily: "'JetBrains Mono', monospace",
                      fontSize: 11, color: "#94A3B8", m: 0,
                      overflowX: "auto",
                      bgcolor: "#0A0D13", borderRadius: "6px",
                      p: 1.5,
                    }}>
                      {JSON.stringify(n.output, null, 2)}
                    </Box>
                  </AccordionDetails>)}
              </Accordion>))}
          </Box>)}
      </CardContent>
    </Card>);
}

function AnalysisCard({ run }: { run: Run | undefined }) {
  const scribe = run?.result?.results?.find((r) =>
    r.node === "scribe" && r.status === "completed")?.output;
  const pm = (scribe?.postmortem ?? null) as Record<string, unknown> | null;
  const res = (scribe?.resolution ?? null) as Record<string, unknown> | null;
  if (!pm) return null;

  const timeline = (pm.timeline ?? []) as { ts: string; event: string }[];
  const impact = (pm.impact ?? {}) as Record<string, unknown>;
  const rc = (pm.root_cause ?? {}) as Record<string, unknown>;
  const items = (pm.action_items ?? []) as { action: string;
    owner: string; rationale: string }[];

  return (
    <Card>
      <CardContent sx={{ p: "18px 20px !important" }}>
        <Box sx={{ display: "flex", alignItems: "center",
          justifyContent: "space-between", mb: 2 }}>
          <Typography variant="subtitle2" sx={{ fontWeight: 700,
            fontSize: 13 }}>Analysis &amp; resolution</Typography>
          {res?.verdict != null &&
            <StatusChip value={String(res.verdict)} />}
        </Box>

        <Typography variant="body2" color="text.secondary" sx={{ mb: 2,
          fontSize: 12.5, lineHeight: 1.6 }}>
          {String(pm.summary ?? "")}</Typography>

        {res && (
          <Box sx={{ border: "1px solid rgba(56,189,248,0.25)",
            bgcolor: "rgba(56,189,248,0.06)", borderRadius: "8px",
            p: 1.5, mb: 2 }}>
            <Typography variant="caption" sx={{ fontWeight: 700,
              fontSize: 10, textTransform: "uppercase",
              letterSpacing: 0.7, color: "#7DD3FC" }}>
              How it was resolved</Typography>
            <Typography variant="body2" sx={{ fontSize: 12.5, mt: 0.5 }}>
              {String(res.next_state ?? "")}</Typography>
            <Typography variant="caption" color="text.secondary"
              sx={{ display: "block", fontSize: 11, mt: 0.5 }}>
              rationale: {String(res.rationale ?? "")}</Typography>
            {res.verification_criteria != null && (
              <Typography variant="caption" color="text.secondary"
                sx={{ display: "block", fontSize: 11, mt: 0.25 }}>
                verify: {String(res.verification_criteria)}</Typography>)}
          </Box>)}

        <Typography variant="caption" sx={{ fontWeight: 700,
          fontSize: 10, textTransform: "uppercase",
          letterSpacing: 0.7, color: "text.secondary" }}>
          Timeline</Typography>
        <Box sx={{ mt: 0.75, mb: 2, display: "flex",
          flexDirection: "column", gap: 0.5 }}>
          {timeline.map((t, i) => (
            <Box key={i} sx={{ display: "flex", gap: 1.25,
              alignItems: "baseline" }}>
              <Typography sx={{ fontFamily: "'JetBrains Mono', monospace",
                fontSize: 10.5, color: "#64748B",
                minWidth: 128, flexShrink: 0 }}>
                {t.ts.slice(5, 19).replace("T", " ")}</Typography>
              <Typography variant="caption" sx={{ fontSize: 11.5,
                color: "#CBD5E1" }}>{t.event}</Typography>
            </Box>))}
        </Box>

        <Box sx={{ display: "flex", gap: 2, flexWrap: "wrap", mb: 2 }}>
          <Box sx={{ flex: 1, minWidth: 200 }}>
            <Typography variant="caption" sx={{ fontWeight: 700,
              fontSize: 10, textTransform: "uppercase",
              letterSpacing: 0.7, color: "text.secondary" }}>
              Root cause</Typography>
            <Typography variant="body2" sx={{ fontSize: 12, mt: 0.5 }}>
              {String(rc.hypothesis ?? "—")}</Typography>
            {Array.isArray(rc.evidence) && (
              <Box component="ul" sx={{ m: "4px 0 0", pl: 2.5 }}>
                {(rc.evidence as string[]).map((e, i) => (
                  <Typography key={i} component="li"
                    variant="caption" color="text.secondary"
                    sx={{ fontSize: 11 }}>{e}</Typography>))}
              </Box>)}
          </Box>
          <Box sx={{ flex: 1, minWidth: 200 }}>
            <Typography variant="caption" sx={{ fontWeight: 700,
              fontSize: 10, textTransform: "uppercase",
              letterSpacing: 0.7, color: "text.secondary" }}>
              Impact</Typography>
            <Box sx={{ mt: 0.5, display: "flex", flexDirection: "column",
              gap: 0.25 }}>
              {Object.entries(impact).map(([k, v]) => (
                <Typography key={k} variant="caption"
                  color="text.secondary" sx={{ fontSize: 11 }}>
                  {k.replace(/_/g, " ")}: {String(v)}</Typography>))}
            </Box>
          </Box>
        </Box>

        {items.length > 0 && (
          <>
            <Typography variant="caption" sx={{ fontWeight: 700,
              fontSize: 10, textTransform: "uppercase",
              letterSpacing: 0.7, color: "text.secondary" }}>
              Action items</Typography>
            <Box sx={{ mt: 0.75, display: "flex",
              flexDirection: "column", gap: 0.75 }}>
              {items.map((it, i) => (
                <Box key={i} sx={{ display: "flex", gap: 1,
                  alignItems: "baseline" }}>
                  <Typography variant="caption" sx={{
                    fontFamily: "monospace", fontSize: 10.5,
                    color: "#7DD3FC", minWidth: 110, flexShrink: 0 }}>
                    {it.owner}</Typography>
                  <Typography variant="body2" sx={{ fontSize: 12,
                    flex: 1 }}>{it.action}</Typography>
                </Box>))}
            </Box>
          </>)}
      </CardContent>
    </Card>);
}

function Detail({ id }: { id: string }) {
  const router = useRouter();
  const [inc, setInc] = useState<Incident | null>(null);
  const [runs, setRuns] = useState<Run[]>([]);
  const [evals, setEvals] = useState<EvalResult[]>([]);
  const [activeRun, setActiveRun] = useState<string | null>(null);
  const [compare, setCompare] = useState<EvalCompare | null>(null);
  const [err, setErr] = useState("");
  const [rerunBusy, setRerunBusy] = useState(false);

  const load = useCallback(() => {
    api.incident(id).then(setInc).catch((e) => setErr(String(e)));
    api.runs(id).then((rs) => {
      setRuns(rs);
      setActiveRun((cur) => cur ?? rs[0]?.id ?? null);
    }).catch(() => {});
  }, [id]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    const t = setInterval(() => {
      api.runs(id).then((rs) => {
        setRuns(rs);
        if (rs.some((r) => ["queued", "running"].includes(r.status))) {
          load();
          api.evals().then((es) => {
            const mine = new Set(rs.map((r) => r.id));
            setEvals(es.filter((e) => mine.has(e.run_id)));
          }).catch(() => {});
        }
      }).catch(() => {});
    }, 2000);
    return () => clearInterval(t);
  }, [id, load]);

  useEffect(() => {
    api.evals().then((es) => {
      api.runs(id).then((rs) => {
        const mine = new Set(rs.map((r) => r.id));
        setEvals(es.filter((e) => mine.has(e.run_id)));
      }).catch(() => {});
    }).catch(() => {});
  }, [id]);

  if (err) return <Alert severity="error">{err}</Alert>;
  if (!inc) return (
    <Box sx={{ display: "flex", alignItems: "center", gap: 1.5,
      color: "text.secondary", py: 8, justifyContent: "center" }}>
      <CircularProgress size={18} /> loading incident…</Box>);

  const latest = runs[0];
  const running = runs.some((r) =>
    ["queued", "running"].includes(r.status));

  const downloadPostmortem = async () => {
    if (!latest) return;
    const text = await api.postmortemText(latest.id);
    const blob = new Blob([text], { type: "text/markdown" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `postmortem-${latest.id}.md`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const runCompare = async () => {
    if (runs.length < 2) return;
    try {
      setCompare(await api.compareEvals(runs[runs.length - 1].id,
                                        runs[0].id));
    } catch { setCompare(null); }
  };

  const rerun = async () => {
    setRerunBusy(true);
    try { await api.runs(id); } catch {}
    try {
      await fetch(`${process.env.NEXT_PUBLIC_API_URL ?? ""}` +
        `/v1/incidents/${id}/runs`, {
        method: "POST",
        headers: { Authorization: `Bearer ${
          localStorage.getItem("icp_api_key")}` },
      });
      load();
    } catch {}
    setRerunBusy(false);
  };

  return (
    <Box sx={{ display: "flex", flexDirection: "column", gap: 2.5 }}>
      <Button startIcon={<ArrowBackOutlined sx={{ fontSize: 16 }} />}
        onClick={() => router.push("/incidents")} size="small"
        sx={{ alignSelf: "flex-start" }}>All incidents</Button>

      <Card>
        <CardContent sx={{ p: "20px 24px !important" }}>
          <Box sx={{ display: "flex", alignItems: "flex-start",
            justifyContent: "space-between", gap: 2, flexWrap: "wrap" }}>
            <Box>
              <Box sx={{ display: "flex", alignItems: "center",
                gap: 1.5, flexWrap: "wrap" }}>
                <Typography variant="h5">{inc.title}</Typography>
                <StatusChip value={inc.status} />
                {inc.verdict && <StatusChip value={inc.verdict} />}
              </Box>
              <Stack direction="row" spacing={1.5} sx={{ mt: 1.25,
                alignItems: "center", flexWrap: "wrap", rowGap: 0.5 }}>
                <Chip size="small" label={inc.service}
                  sx={{ fontFamily: "monospace", fontSize: 11.5 }}
                  variant="outlined" />
                <SevChip sev={inc.severity} />
                <Typography variant="caption" color="text.secondary">
                  opened {new Date(inc.created_at * 1000)
                    .toLocaleString("en-GB", { hour12: false })}
                  {" · "}by {inc.created_by}</Typography>
              </Stack>
              {inc.description && (
                <Typography variant="body2" color="text.secondary"
                  sx={{ mt: 1.25, maxWidth: 720 }}>{inc.description}
                </Typography>)}
            </Box>
            <Stack direction="row" spacing={1} sx={{ flexShrink: 0 }}>
              {latest && (
                <Tooltip title="Download markdown postmortem">
                  <IconButton size="small" onClick={downloadPostmortem}
                    sx={{ border: "1px solid rgba(148,163,184,0.2)" }}>
                    <DownloadOutlined sx={{ fontSize: 17 }} />
                  </IconButton>
                </Tooltip>)}
              <Button size="small" variant="contained"
                startIcon={rerunBusy
                  ? <CircularProgress size={13} />
                  : <PlayArrowOutlined sx={{ fontSize: 16 }} />}
                onClick={rerun} disabled={rerunBusy || running}>
                {running ? "Running…" : "Re-run graph"}</Button>
            </Stack>
          </Box>
        </CardContent>
      </Card>

      <Grid container spacing={2.5}>
        <Grid size={{ xs: 12, lg: 7 }}>
          <Box sx={{ display: "flex", flexDirection: "column",
            gap: 2.5 }}>
            <GraphPipeline run={latest} />
            <AnalysisCard run={latest} />
            <EvidencePanel incidentId={id} />

            <Card>
              <CardContent sx={{ p: "16px 18px !important" }}>
                <Box sx={{ display: "flex", alignItems: "center",
                  justifyContent: "space-between", mb: 1.5 }}>
                  <Typography variant="subtitle2" sx={{ fontWeight: 700,
                    fontSize: 13 }}>Eval gate</Typography>
                  {runs.length >= 2 && (
                    <Button size="small" variant="outlined"
                      onClick={runCompare} sx={{ fontSize: 11.5 }}>
                      Compare runs</Button>)}
                </Box>
                {evals.length === 0 && (
                  <Typography variant="caption" color="text.secondary">
                    Evaluations appear after a run completes</Typography>)}
                <Box sx={{ display: "flex", flexDirection: "column",
                  gap: 1 }}>
                  {evals.map((e) => (
                    <Box key={e.id} sx={{ display: "flex",
                      alignItems: "center", gap: 1.25 }}>
                      <StatusChip value={e.verdict} />
                      <Typography variant="body2" sx={{
                        fontVariantNumeric: "tabular-nums",
                        fontWeight: 600 }}>
                        {Math.round(e.pass_rate * 100)}%</Typography>
                      <Typography variant="caption"
                        color="text.secondary" sx={{ fontFamily:
                          "monospace" }}>{e.dataset}</Typography>
                      <Typography variant="caption"
                        color="text.secondary" sx={{ ml: "auto",
                          fontFamily: "monospace" }}>
                        {new Date(e.created_at * 1000)
                          .toLocaleTimeString("en-GB",
                            { hour12: false })}</Typography>
                    </Box>))}
                </Box>
                {compare && compare.status === "completed" && (
                  <Box sx={{ mt: 2, pt: 1.5, borderTop:
                    "1px solid rgba(148,163,184,0.12)" }}>
                    <Box sx={{ display: "flex", alignItems: "center",
                      gap: 1, mb: 1 }}>
                      <StatusChip value={compare.verdict ?? ""} />
                      <Typography variant="caption"
                        color="text.secondary">
                        mean Δ {compare.mean_delta} ·
                        +{compare.improvements}/−{compare.regressions}
                      </Typography>
                    </Box>
                    {compare.case_deltas?.filter((d) =>
                      d.delta !== 0).map((d) => (
                      <Box key={d.case} sx={{ display: "flex",
                        justifyContent: "space-between",
                        fontFamily: "monospace", fontSize: 11,
                        color: "#64748B", py: 0.25 }}>
                        <span>{d.case}</span>
                        <span>{d.baseline} → {d.candidate}</span>
                      </Box>))}
                  </Box>)}
              </CardContent>
            </Card>

            <Comments incidentId={id} />
          </Box>
        </Grid>

        <Grid size={{ xs: 12, lg: 5 }}>
          <Box sx={{ position: "sticky", top: 72,
            display: "flex", flexDirection: "column", gap: 2.5 }}>
            <Box>
              <Typography variant="subtitle2" sx={{ fontWeight: 700,
                fontSize: 13, mb: 1 }}>Live event stream</Typography>
              {activeRun
                ? <EventStream runId={activeRun} />
                : <Card><CardContent sx={{ py: 5, textAlign: "center" }}>
                    <Typography variant="caption"
                      color="text.secondary">
                      no run selected</Typography></CardContent></Card>}
            </Box>
            {runs.length > 1 && (
              <Card>
                <CardContent sx={{ p: "14px 16px !important" }}>
                  <Typography variant="subtitle2" sx={{ fontWeight: 700,
                    fontSize: 12.5, mb: 1 }}>Run history</Typography>
                  {runs.map((r, i) => (
                    <Box key={r.id} sx={{ display: "flex",
                      alignItems: "center", gap: 1, py: 0.6,
                      cursor: "pointer",
                      "&:hover": { bgcolor: "rgba(148,163,184,0.05)" } }}
                      onClick={() => setActiveRun(r.id)}>
                      <StatusChip value={r.status} />
                      <Typography variant="caption"
                        sx={{ fontFamily: "monospace", fontSize: 11 }}>
                        {r.id}</Typography>
                      {i === 0 && <Chip size="small" label="latest"
                        sx={{ fontSize: 9.5, height: 16,
                          ml: "auto" }} />}
                    </Box>))}
                </CardContent>
              </Card>)}
          </Box>
        </Grid>
      </Grid>
    </Box>);
}

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <AuthGate><Detail id={id} /></AuthGate>;
}
