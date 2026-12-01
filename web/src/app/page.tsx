"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Box, Grid, Button, TextField, InputAdornment, ToggleButtonGroup,
  ToggleButton, Table, TableBody, TableCell, TableContainer,
  TableHead, TableRow, Paper, Typography, Chip, Tooltip, Alert,
  CircularProgress, Stack,
} from "@mui/material";
import {
  ReportProblemOutlined, WarningAmberOutlined, PlayCircleOutlined,
  SpeedOutlined, VerifiedOutlined, SearchOutlined, AddOutlined,
  ScienceOutlined,
} from "@mui/icons-material";
import AuthGate from "@/components/AuthGate";
import { KpiCard, SectionCard, StatusChip, SevChip,
  SEV_COLOR } from "@/components/ui";
import { StatusDonut, SeverityBars, EvalTrend, LiveErrorChart }
  from "@/components/charts";
import { useTelemetry } from "@/lib/useTelemetry";
import { api } from "@/lib/api";
import type { EvalResult, Incident, Run } from "@/lib/types";

const FILTERS = ["", "investigating", "escalated", "triaged", "resolved"];

function Dashboard() {
  const router = useRouter();
  const [items, setItems] = useState<Incident[]>([]);
  const [runs, setRuns] = useState<Run[]>([]);
  const [evals, setEvals] = useState<EvalResult[]>([]);
  const [filter, setFilter] = useState("");
  const [search, setSearch] = useState("");
  const [err, setErr] = useState("");
  const [simBusy, setSimBusy] = useState(false);
  const [simMsg, setSimMsg] = useState("");
  const telem = useTelemetry();

  const load = useCallback(() => {
    api.incidents(filter || undefined)
      .then(setItems).catch((e) => setErr(String(e)));
    api.runs().then(setRuns).catch(() => {});
    api.evals().then(setEvals).catch(() => {});
  }, [filter]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    const t = setInterval(load, 5000);
    return () => clearInterval(t);
  }, [load]);

  const stats = useMemo(() => {
    const open = items.filter((i) => i.status !== "resolved").length;
    const escalated = items.filter((i) => i.status === "escalated").length;
    const active = runs.filter((r) =>
      ["queued", "running"].includes(r.status)).length;
    const avg = evals.length
      ? evals.reduce((s, e) => s + e.pass_rate, 0) / evals.length : null;
    return { open, escalated, active, avg, total: items.length };
  }, [items, runs, evals]);

  const statusData = useMemo(() => {
    const m = new Map<string, number>();
    items.forEach((i) => m.set(i.status, (m.get(i.status) ?? 0) + 1));
    return [...m.entries()].map(([name, value]) => ({ name, value }));
  }, [items]);

  const sevData = useMemo(() => {
    const m = new Map<string, number>();
    items.forEach((i) => m.set(i.severity, (m.get(i.severity) ?? 0) + 1));
    return ["SEV-1", "SEV-2", "SEV-3", "SEV-4"]
      .map((s) => ({ name: s, value: m.get(s) ?? 0 }));
  }, [items]);

  const evalTrend = useMemo(() =>
    [...evals].sort((a, b) => a.created_at - b.created_at).slice(-20)
      .map((e) => ({
        ts: e.created_at,
        pass_rate: e.pass_rate,
        label: new Date(e.created_at * 1000)
          .toLocaleTimeString("en-GB", { hour12: false,
            hour: "2-digit", minute: "2-digit" }),
      })), [evals]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((i) =>
      !q || i.title.toLowerCase().includes(q) ||
      i.service.toLowerCase().includes(q));
  }, [items, search]);

  const simulate = async () => {
    setSimBusy(true); setSimMsg("");
    try {
      const r = await api.simulate();
      setSimMsg(`spawned ${r.service} ${r.severity}`);
      load();
      setTimeout(() => router.push(`/incidents/${r.incident_id}`), 600);
    } catch (e) { setSimMsg(String(e)); }
    finally { setSimBusy(false); }
  };

  const worstErr = useMemo(() => {
    let worst: { svc: string; v: number } | null = null;
    for (const [svc, pts] of Object.entries(telem.services)) {
      const last = pts[pts.length - 1];
      if (last && (!worst || last.error_rate > worst.v))
        worst = { svc, v: last.error_rate };
    }
    return worst;
  }, [telem.services]);

  return (
    <Box sx={{ display: "flex", flexDirection: "column", gap: 2.5 }}>
      {/* KPI strip */}
      <Grid container spacing={2}>
        <Grid size={{ xs: 6, md: 3 }}>
          <KpiCard icon={<ReportProblemOutlined sx={{ fontSize: 22 }} />}
            label="Open incidents" value={stats.open}
            sub={`${stats.total} total`} />
        </Grid>
        <Grid size={{ xs: 6, md: 3 }}>
          <KpiCard icon={<WarningAmberOutlined sx={{ fontSize: 22 }} />}
            label="Escalated" value={stats.escalated}
            accent={stats.escalated ? "#F87171" : undefined}
            sub="need human attention" />
        </Grid>
        <Grid size={{ xs: 6, md: 3 }}>
          <KpiCard icon={<PlayCircleOutlined sx={{ fontSize: 22 }} />}
            label="Active runs" value={stats.active}
            accent={stats.active ? "#38BDF8" : undefined}
            sub="agent graphs executing" />
        </Grid>
        <Grid size={{ xs: 6, md: 3 }}>
          <KpiCard icon={<VerifiedOutlined sx={{ fontSize: 22 }} />}
            label="Avg eval pass" value={stats.avg === null ? "—"
              : `${Math.round(stats.avg * 100)}%`}
            sub={`${evals.length} evaluations`} />
        </Grid>
      </Grid>

      {/* Charts row */}
      <Grid container spacing={2}>
        <Grid size={{ xs: 12, md: 4 }}>
          <SectionCard title="Incidents by status" height={220}>
            {statusData.length
              ? <StatusDonut data={statusData} />
              : <Empty label="no incidents yet" />}
          </SectionCard>
        </Grid>
        <Grid size={{ xs: 12, md: 4 }}>
          <SectionCard title="By severity" height={220}>
            <SeverityBars data={sevData} />
          </SectionCard>
        </Grid>
        <Grid size={{ xs: 12, md: 4 }}>
          <SectionCard title="Eval pass-rate trend" height={220}>
            {evalTrend.length
              ? <EvalTrend data={evalTrend} />
              : <Empty label="runs evals to see the trend" />}
          </SectionCard>
        </Grid>
      </Grid>

      {/* Live telemetry strip */}
      <SectionCard
        title="Live service telemetry"
        height={240}
        action={
          <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
            <Chip size="small"
              icon={<Box sx={{ width: 7, height: 7, borderRadius: "50%",
                bgcolor: telem.live ? "#34D399" : "#64748B",
                animation: telem.live ? "pulse 1.5s infinite" : "none" }} />}
              label={telem.live ? "1 Hz live" : "offline"}
              variant="outlined"
              sx={{ fontSize: 10.5, height: 20 }} />
            {worstErr && (
              <Typography variant="caption" color="text.secondary">
                peak err: <Box component="span" sx={{
                  color: worstErr.v > 5 ? "#F87171" : "#E6EAF2",
                  fontWeight: 700 }}>{worstErr.svc} {worstErr.v}%</Box>
              </Typography>)}
          </Stack>}>
        <LiveErrorChart services={telem.services} />
      </SectionCard>

      {/* Incident table */}
      <Paper variant="outlined" sx={{ overflow: "hidden" }}>
        <Box sx={{ display: "flex", alignItems: "center", gap: 1.5,
          px: 2, py: 1.25, borderBottom:
            "1px solid rgba(148,163,184,0.10)", flexWrap: "wrap" }}>
          <Typography variant="subtitle2" sx={{ fontWeight: 700,
            fontSize: 13, mr: 1 }}>Incidents</Typography>
          <ToggleButtonGroup size="small" exclusive value={filter}
            onChange={(_, v) => setFilter(v ?? "")}
            sx={{ "& .MuiToggleButton-root": { fontSize: 11.5,
              py: 0.4, px: 1.25, textTransform: "none" } }}>
            {FILTERS.map((f) => (
              <ToggleButton key={f} value={f}>
                {f || "all"}</ToggleButton>))}
          </ToggleButtonGroup>
          <TextField size="small" placeholder="Search service or title…"
            value={search} onChange={(e) => setSearch(e.target.value)}
            sx={{ ml: "auto", width: 240 }}
            slotProps={{ input: { startAdornment:
              <InputAdornment position="start">
                <SearchOutlined sx={{ fontSize: 16 }} />
              </InputAdornment> } }} />
          <Tooltip title="Inject a synthetic incident">
            <span>
              <Button size="small" variant="contained" startIcon={
                simBusy ? <CircularProgress size={14} />
                  : <ScienceOutlined sx={{ fontSize: 16 }} />}
                onClick={simulate} disabled={simBusy}>
                Simulate</Button>
            </span>
          </Tooltip>
          <Button size="small" variant="outlined" startIcon={
            <AddOutlined sx={{ fontSize: 16 }} />}
            onClick={() => router.push("/incidents/new")}>
            New</Button>
        </Box>
        {simMsg && (
          <Alert severity="info" sx={{ mx: 2, mt: 1, py: 0 }}>
            {simMsg}</Alert>)}
        {err && <Alert severity="error" sx={{ m: 2 }}>{err}</Alert>}
        <TableContainer>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>Incident</TableCell>
                <TableCell>Service</TableCell>
                <TableCell>Severity</TableCell>
                <TableCell>Status</TableCell>
                <TableCell>Verdict</TableCell>
                <TableCell align="right">Created</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {filtered.slice(0, 12).map((i) => (
                <TableRow key={i.id} hover onClick={() =>
                  router.push(`/incidents/${i.id}`)}
                  sx={{ cursor: "pointer",
                    "& td": { borderLeft: `2px solid ${
                      SEV_COLOR[i.severity] ?? "#334155"}22` } }}>
                  <TableCell>
                    <Typography sx={{ fontWeight: 600, fontSize: 13 }}>
                      {i.title}</Typography>
                    <Typography variant="caption"
                      color="text.secondary" sx={{ display: "block",
                        maxWidth: 340, overflow: "hidden",
                        textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {i.description}</Typography>
                  </TableCell>
                  <TableCell sx={{ fontFamily: "monospace", fontSize: 12,
                    color: "text.secondary" }}>{i.service}</TableCell>
                  <TableCell><SevChip sev={i.severity} /></TableCell>
                  <TableCell><StatusChip value={i.status} /></TableCell>
                  <TableCell sx={{ fontFamily: "monospace", fontSize: 12 }}>
                    {i.verdict ?? "—"}</TableCell>
                  <TableCell align="right" sx={{ fontSize: 12,
                    color: "text.secondary", whiteSpace: "nowrap" }}>
                    {new Date(i.created_at * 1000)
                      .toLocaleString("en-GB", { hour12: false })}
                  </TableCell>
                </TableRow>))}
              {filtered.length === 0 && (
                <TableRow><TableCell colSpan={6} align="center"
                  sx={{ py: 6, color: "text.secondary", fontSize: 13 }}>
                  No incidents — hit <b>Simulate</b> to generate load or
                  declare one manually</TableCell></TableRow>)}
            </TableBody>
          </Table>
        </TableContainer>
      </Paper>
    </Box>);
}

function Empty({ label }: { label: string }) {
  return (
    <Box sx={{ height: "100%", display: "flex", alignItems: "center",
      justifyContent: "center" }}>
      <Typography variant="caption" color="text.secondary">
        {label}</Typography>
    </Box>);
}

export default function Page() {
  return <AuthGate><Dashboard /></AuthGate>;
}
