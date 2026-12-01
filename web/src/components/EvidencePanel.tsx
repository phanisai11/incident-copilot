"use client";
import { useEffect, useState } from "react";
import {
  Box, Card, CardContent, Typography, Chip, Stack, Grid,
  Table, TableBody, TableCell, TableContainer, TableHead,
  TableRow, Tooltip,
} from "@mui/material";
import {
  WarningAmberOutlined, RocketLaunchOutlined,
  ReceiptLongOutlined, AccountTreeOutlined,
} from "@mui/icons-material";
import {
  ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip as RTooltip,
  CartesianGrid, ReferenceLine,
} from "recharts";
import { api } from "@/lib/api";
import type { EvidencePack } from "@/lib/types";

const LEVEL_COLOR: Record<string, string> = {
  ERROR: "#F87171", WARN: "#FBBF24", INFO: "#64748B",
};

function Stat({ label, value, sub, color }: {
  label: string; value: string; sub?: string; color?: string;
}) {
  return (
    <Box sx={{ minWidth: 0 }}>
      <Typography variant="caption" color="text.secondary"
        sx={{ fontSize: 10, textTransform: "uppercase",
          letterSpacing: 0.6 }}>{label}</Typography>
      <Typography sx={{ fontSize: 17, fontWeight: 700,
        fontVariantNumeric: "tabular-nums", color: color ?? "text.primary",
        lineHeight: 1.25 }}>{value}</Typography>
      {sub && <Typography variant="caption" color="text.secondary"
        sx={{ display: "block", fontSize: 10.5 }}>{sub}</Typography>}
    </Box>);
}

export default function EvidencePanel({ incidentId }: {
  incidentId: string;
}) {
  const [ev, setEv] = useState<EvidencePack | null>(null);
  const [err, setErr] = useState("");

  useEffect(() => {
    api.evidence(incidentId).then(setEv)
      .catch((e) => setErr(String(e)));
  }, [incidentId]);

  if (err) return null;
  if (!ev) return null;

  const ms = ev.metric_summary;
  const ls = ev.log_summary;
  const chartData = ev.metrics.map((m) => ({
    t: new Date(m.t).toLocaleTimeString("en-GB",
      { hour: "2-digit", minute: "2-digit", hour12: false }),
    error_rate: m.error_rate, p99_ms: m.p99_ms, rps: m.rps,
  }));
  const onsetIdx = Math.floor(ev.window.onset_min);
  const logs = [...ev.logs].reverse().slice(0, 40);

  return (
    <Card>
      <CardContent sx={{ p: "18px 20px !important" }}>
        <Box sx={{ display: "flex", alignItems: "center",
          justifyContent: "space-between", mb: 2, flexWrap: "wrap",
          gap: 1 }}>
          <Typography variant="subtitle2" sx={{ fontWeight: 700,
            fontSize: 13 }}>Evidence pack</Typography>
          <Stack direction="row" spacing={0.75}
            sx={{ flexWrap: "wrap" }}>
            <Chip size="small" label={ev.failure_mode_label}
              color="warning" variant="outlined"
              sx={{ fontSize: 11 }} />
            <Chip size="small" label={ev.tier}
              variant="outlined" sx={{ fontSize: 11 }} />
            <Chip size="small" label={ev.environment}
              variant="outlined" sx={{ fontSize: 11 }} />
            <Chip size="small" label={`team: ${ev.team}`}
              variant="outlined" sx={{ fontSize: 11 }} />
          </Stack>
        </Box>

        {/* diagnosis strip */}
        <Box sx={{ display: "flex", gap: 3, flexWrap: "wrap",
          pb: 2, borderBottom: "1px solid rgba(148,163,184,0.10)",
          mb: 2 }}>
          <Stat label="error rate" value={`${ms.error_rate_peak}%`}
            sub={`baseline ${ms.error_rate_baseline}%`} color="#F87171" />
          <Stat label="p99 latency" value={`${ms.p99_peak_ms}ms`}
            sub="peak" />
          <Stat label="failed requests" value={
            ev.impact.estimated_failed_requests.toLocaleString()}
            sub={`~${ev.impact.error_minutes} error-min`} />
          <Stat label="log errors" value={String(ls.error_count)}
            sub={`${ls.warn_count} warns · ${ls.total_lines} lines`} />
          <Stat label="error budget" value={
            `${ev.error_budget.burn_rate_x}× burn`}
            sub={`${ev.error_budget.monthly_budget_remaining_pct}% monthly left`}
            color={ev.error_budget.breached ? "#F87171" : "#34D399"} />
        </Box>

        {/* metric chart */}
        <Box sx={{ height: 170, mb: 2 }}>
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={chartData} margin={{ top: 4, right: 4,
              bottom: 0, left: -18 }}>
              <CartesianGrid stroke="rgba(148,163,184,0.08)"
                vertical={false} />
              <XAxis dataKey="t" tick={{ fontSize: 10,
                fill: "#64748B" }} tickLine={false}
                axisLine={{ stroke: "rgba(148,163,184,0.15)" }}
                interval="preserveStartEnd" />
              <YAxis yAxisId="err" tick={{ fontSize: 10,
                fill: "#64748B" }} tickLine={false}
                axisLine={false} unit="%" />
              <YAxis yAxisId="p99" orientation="right"
                tick={{ fontSize: 10, fill: "#64748B" }}
                tickLine={false} axisLine={false} unit="ms" />
              <RTooltip contentStyle={{
                background: "#0D1117", border: "1px solid rgba(148,163,184,0.2)",
                borderRadius: 8, fontSize: 11, fontFamily: "monospace" }} />
              {onsetIdx > 0 && onsetIdx < chartData.length && (
                <ReferenceLine yAxisId="err"
                  x={chartData[onsetIdx]?.t}
                  stroke="#FBBF24" strokeDasharray="3 3"
                  label={{ value: "onset", fontSize: 9,
                    fill: "#FBBF24", position: "insideTopRight" }} />)}
              <Line yAxisId="err" type="monotone" dataKey="error_rate"
                stroke="#F87171" strokeWidth={1.8} dot={false}
                name="error %" />
              <Line yAxisId="p99" type="monotone" dataKey="p99_ms"
                stroke="#7DD3FC" strokeWidth={1.4} dot={false}
                name="p99 ms" />
            </LineChart>
          </ResponsiveContainer>
        </Box>

        <Grid container spacing={2}>
          {/* deploy correlation */}
          <Grid size={{ xs: 12, md: 4 }}>
            <Box sx={{ border: "1px solid rgba(148,163,184,0.12)",
              borderRadius: "8px", p: 1.5, height: "100%" }}>
              <Box sx={{ display: "flex", alignItems: "center",
                gap: 0.75, mb: 1 }}>
                <RocketLaunchOutlined sx={{ fontSize: 14,
                  color: ev.deploy ? "#FBBF24" : "#475569" }} />
                <Typography variant="caption" sx={{ fontWeight: 700,
                  fontSize: 10.5, textTransform: "uppercase",
                  letterSpacing: 0.6 }}>Deploy correlation</Typography>
              </Box>
              {ev.deploy ? (
                <>
                  <Typography variant="body2" sx={{ fontSize: 12,
                    fontFamily: "monospace" }}>
                    {ev.deploy.sha.slice(0, 8)}</Typography>
                  <Typography variant="caption" color="text.secondary"
                    sx={{ display: "block", fontSize: 11 }}>
                    {ev.deploy.title}</Typography>
                  <Typography variant="caption" color="text.secondary"
                    sx={{ display: "block", fontSize: 10.5, mt: 0.5 }}>
                    by {ev.deploy.author} · deployed{" "}
                    {ev.deploy.minutes_before_onset}min before onset</Typography>
                </>
              ) : (
                <Typography variant="caption" color="text.secondary"
                  sx={{ fontSize: 11 }}>
                  No deploy in window — rules out bad_deploy</Typography>)}
            </Box>
          </Grid>

          {/* impact + endpoints */}
          <Grid size={{ xs: 12, md: 4 }}>
            <Box sx={{ border: "1px solid rgba(148,163,184,0.12)",
              borderRadius: "8px", p: 1.5, height: "100%" }}>
              <Box sx={{ display: "flex", alignItems: "center",
                gap: 0.75, mb: 1 }}>
                <ReceiptLongOutlined sx={{ fontSize: 14,
                  color: "#F87171" }} />
                <Typography variant="caption" sx={{ fontWeight: 700,
                  fontSize: 10.5, textTransform: "uppercase",
                  letterSpacing: 0.6 }}>Blast radius</Typography>
              </Box>
              <Typography variant="body2" sx={{ fontSize: 12 }}>
                {ev.impact.affected_endpoints.join("  ·  ")}</Typography>
              <Typography variant="caption" color="text.secondary"
                sx={{ display: "block", fontSize: 10.5, mt: 0.75 }}>
                deps: {ev.impact.affected_dependencies.join(", ") || "none"}
                {" · "}{ev.impact.customer_facing
                  ? "customer-facing" : "internal"}</Typography>
              <Typography variant="caption" color="text.secondary"
                sx={{ display: "block", fontSize: 10.5, mt: 0.5 }}>
                window {ev.window.start.slice(11, 16)}–
                {ev.window.end.slice(11, 16)} UTC · onset @{" "}
                {ev.window.onset_min}min</Typography>
            </Box>
          </Grid>

          {/* top signature */}
          <Grid size={{ xs: 12, md: 4 }}>
            <Box sx={{ border: "1px solid rgba(148,163,184,0.12)",
              borderRadius: "8px", p: 1.5, height: "100%" }}>
              <Box sx={{ display: "flex", alignItems: "center",
                gap: 0.75, mb: 1 }}>
                <WarningAmberOutlined sx={{ fontSize: 14,
                  color: "#FBBF24" }} />
                <Typography variant="caption" sx={{ fontWeight: 700,
                  fontSize: 10.5, textTransform: "uppercase",
                  letterSpacing: 0.6 }}>Top error signature</Typography>
              </Box>
              <Typography sx={{ fontFamily: "'JetBrains Mono', monospace",
                fontSize: 11, color: "#FCA5A5", lineHeight: 1.5,
                wordBreak: "break-word" }}>
                {ls.top_signature || "—"}</Typography>
              <Typography variant="caption" color="text.secondary"
                sx={{ display: "block", fontSize: 10.5, mt: 0.75 }}>
                first error {ls.first_error_ts
                  ? ls.first_error_ts.slice(11, 19) : "—"} UTC</Typography>
            </Box>
          </Grid>
        </Grid>

        {/* log tail */}
        <Box sx={{ mt: 2 }}>
          <Box sx={{ display: "flex", alignItems: "center", gap: 0.75,
            mb: 1 }}>
            <AccountTreeOutlined sx={{ fontSize: 14,
              color: "#64748B" }} />
            <Typography variant="caption" sx={{ fontWeight: 700,
              fontSize: 10.5, textTransform: "uppercase",
              letterSpacing: 0.6 }}>Log tail (newest first)</Typography>
          </Box>
          <TableContainer sx={{
            border: "1px solid rgba(148,163,184,0.10)",
            borderRadius: "8px", maxHeight: 260, overflow: "auto",
            bgcolor: "#0A0D13" }}>
            <Table size="small" stickyHeader>
              <TableHead>
                <TableRow>
                  {["time", "lvl", "message"].map((h) => (
                    <TableCell key={h} sx={{ fontSize: 10,
                      textTransform: "uppercase", letterSpacing: 0.5,
                      color: "#64748B", borderBottom:
                        "1px solid rgba(148,163,184,0.12)",
                      py: 0.75 }}>{h}</TableCell>))}
                </TableRow>
              </TableHead>
              <TableBody>
                {logs.map((l, i) => (
                  <TableRow key={i} hover sx={{ "&:hover": {
                    bgcolor: "rgba(148,163,184,0.05)" } }}>
                    <TableCell sx={{ fontFamily: "'JetBrains Mono', monospace",
                      fontSize: 10.5, color: "#64748B",
                      whiteSpace: "nowrap", py: 0.5,
                      borderBottom: "1px solid rgba(148,163,184,0.06)" }}>
                      {l.ts.slice(11, 19)}</TableCell>
                    <TableCell sx={{ fontSize: 10.5, fontWeight: 700,
                      color: LEVEL_COLOR[l.level] ?? "#64748B",
                      py: 0.5,
                      borderBottom: "1px solid rgba(148,163,184,0.06)" }}>
                      {l.level}</TableCell>
                    <TableCell sx={{ fontFamily: "'JetBrains Mono', monospace",
                      fontSize: 11, color: "#CBD5E1",
                      py: 0.5,
                      borderBottom: "1px solid rgba(148,163,184,0.06)" }}>
                      <Tooltip title={l.msg} placement="top-start">
                        <span style={{ display: "block",
                          overflow: "hidden", textOverflow: "ellipsis",
                          whiteSpace: "nowrap", maxWidth: 640 }}>
                          {l.msg}</span>
                      </Tooltip></TableCell>
                  </TableRow>))}
              </TableBody>
            </Table>
          </TableContainer>
        </Box>

        <Typography variant="caption" color="text.secondary"
          sx={{ display: "block", mt: 1.5, fontSize: 10,
            fontFamily: "monospace" }}>
          {ev.generator} · runbook {ev.runbook} · components:{" "}
          {ev.components.join(", ")}</Typography>
      </CardContent>
    </Card>);
}
