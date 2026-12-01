"use client";
import { useMemo } from "react";
import {
  Box, Grid, Card, CardContent, Typography, Chip, Stack,
  Tooltip, Alert,
} from "@mui/material";
import { GraphicEqOutlined, WarningAmberOutlined,
  SpeedOutlined, TimerOutlined } from "@mui/icons-material";
import {
  ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip as RTip,
  CartesianGrid,
} from "recharts";
import AuthGate from "@/components/AuthGate";
import { SectionCard } from "@/components/ui";
import { useTelemetry } from "@/lib/useTelemetry";
import { SEV_COLOR } from "@/components/ui";
import type { TelemetryPoint } from "@/lib/types";

const PALETTE = ["#38BDF8", "#A78BFA", "#34D399", "#FBBF24",
                 "#FB923C", "#F87171", "#94A3B8"];

function Spark({ pts, color, max }: {
  pts: TelemetryPoint[]; color: string; max: number;
}) {
  const data = pts.map((p) => ({ v: p.error_rate }));
  return (
    <ResponsiveContainer width="100%" height={44}>
      <LineChart data={data} margin={{ top: 2, right: 0,
        bottom: 0, left: 0 }}>
        <Line type="monotone" dataKey="v" stroke={color}
          strokeWidth={1.5} dot={false} isAnimationActive={false} />
      </LineChart>
    </ResponsiveContainer>);
}

function Telemetry() {
  const { services, live, ticks } = useTelemetry();

  const rows = useMemo(() =>
    Object.entries(services).map(([svc, pts]) => {
      const last = pts[pts.length - 1];
      const avgErr = pts.length
        ? pts.slice(-30).reduce((s, p) => s + p.error_rate, 0) /
          Math.min(30, pts.length) : 0;
      return { svc, pts, last, avgErr };
    }).sort((a, b) => (b.last?.error_rate ?? 0)
      - (a.last?.error_rate ?? 0)),
    [services]);

  const globalErr = useMemo(() => {
    const all = rows.flatMap((r) => r.pts.slice(-30));
    return all.length
      ? all.reduce((s, p) => s + p.error_rate, 0) / all.length : 0;
  }, [rows]);

  return (
    <Box sx={{ display: "flex", flexDirection: "column", gap: 2.5 }}>
      <Alert severity="info" icon={<GraphicEqOutlined />}
        sx={{ fontSize: 12.5 }}>
        Synthetic telemetry — 1 Hz broadcast of simulated per-service
        metrics. Services with open incidents show elevated, severity-
        correlated error rates. Inject load with the Simulate button on
        the dashboard.
      </Alert>

      <Grid container spacing={2}>
        {rows.map(({ svc, pts, last, avgErr }, i) => {
          const err = last?.error_rate ?? 0;
          const sev = last?.incident;
          const color = err > 5 ? "#F87171" : err > 1.5 ? "#FB923C"
            : "#34D399";
          return (
            <Grid key={svc} size={{ xs: 12, sm: 6, lg: 4 }}>
              <Card sx={{ height: "100%",
                borderColor: sev ? `${SEV_COLOR[sev] ?? "#F87171"}66`
                  : undefined }}>
                <CardContent sx={{ p: "14px 16px !important" }}>
                  <Box sx={{ display: "flex", alignItems: "center",
                    justifyContent: "space-between", mb: 1 }}>
                    <Typography sx={{ fontFamily: "monospace",
                      fontWeight: 700, fontSize: 13 }}>{svc}</Typography>
                    {sev && <Chip size="small" label={sev}
                      sx={{ fontSize: 10, height: 18,
                        fontFamily: "monospace", fontWeight: 700,
                        color: SEV_COLOR[sev],
                        borderColor: `${SEV_COLOR[sev]}55`,
                        bgcolor: `${SEV_COLOR[sev]}14` }}
                      variant="outlined" />}
                  </Box>
                  <Box sx={{ display: "flex", gap: 3, mb: 1 }}>
                    <Metric icon={<SpeedOutlined sx={{ fontSize: 13 }} />}
                      label="err %" value={err.toFixed(2)}
                      color={color} />
                    <Metric icon={<GraphicEqOutlined sx={{
                      fontSize: 13 }} />} label="rps"
                      value={(last?.rps ?? 0).toLocaleString()} />
                    <Metric icon={<TimerOutlined sx={{ fontSize: 13 }} />}
                      label="p99 ms" value={String(last?.p99_ms ?? 0)} />
                  </Box>
                  <Spark pts={pts} color={color} max={10} />
                  <Typography variant="caption" color="text.secondary"
                    sx={{ display: "block", mt: 0.5 }}>
                    30s avg err {avgErr.toFixed(2)}%
                    {" · "}tick {ticks}</Typography>
                </CardContent>
              </Card>
            </Grid>);
        })}
        {rows.length === 0 && (
          <Grid size={{ xs: 12 }}>
            <Typography color="text.secondary" sx={{ py: 6,
              textAlign: "center" }}>connecting to telemetry stream…
            </Typography>
          </Grid>)}
      </Grid>

      <SectionCard title="Fleet error rate — all services"
        action={
          <Chip size="small" variant="outlined"
            label={`mean ${(globalErr).toFixed(2)}%`}
            sx={{ fontSize: 10.5, height: 20 }} />}>
        <FleetChart services={services} />
      </SectionCard>
    </Box>);
}

function Metric({ icon, label, value, color }: {
  icon: React.ReactNode; label: string; value: string;
  color?: string;
}) {
  return (
    <Box>
      <Stack direction="row" spacing={0.5}
        sx={{ color: "text.secondary", alignItems: "center" }}>
        {icon}
        <Typography variant="caption" sx={{ fontSize: 10,
          textTransform: "uppercase", letterSpacing: 0.5 }}>
          {label}</Typography>
      </Stack>
      <Typography sx={{ fontWeight: 700, fontSize: 15,
        fontVariantNumeric: "tabular-nums", color: color ?? "text.primary" }}>
        {value}</Typography>
    </Box>);
}

function FleetChart({ services }: {
  services: Record<string, TelemetryPoint[]>;
}) {
  const names = Object.keys(services).slice(0, 6);
  const byTs = new Map<number, Record<string, number | string>>();
  for (const name of names) {
    for (const p of services[name] ?? []) {
      const row = byTs.get(p.ts) ?? { t: new Date(p.ts * 1000)
        .toLocaleTimeString("en-GB", { hour12: false }) };
      row[name] = p.error_rate;
      byTs.set(p.ts, row);
    }
  }
  const data = [...byTs.values()].slice(-100);
  return (
    <Box sx={{ height: 260 }}>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 4, right: 8, bottom: 0,
          left: -10 }}>
          <CartesianGrid stroke="rgba(148,163,184,0.08)"
            vertical={false} />
          <XAxis dataKey="t" tick={{ fontSize: 10, fill: "#8B94A7" }}
            tickLine={false} axisLine={false}
            interval="preserveStartEnd" minTickGap={70} />
          <YAxis tick={{ fontSize: 10, fill: "#8B94A7" }}
            tickLine={false} axisLine={false}
            tickFormatter={(v) => `${v}%`} />
          <RTip
            contentStyle={{ background: "#1A2130", border:
              "1px solid rgba(148,163,184,0.2)", borderRadius: 8,
              fontSize: 11.5 }} />
          {names.map((n, i) => (
            <Line key={n} type="monotone" dataKey={n} name={n}
              stroke={PALETTE[i % PALETTE.length]} strokeWidth={1.5}
              dot={false} isAnimationActive={false} />))}
        </LineChart>
      </ResponsiveContainer>
    </Box>);
}

export default function Page() {
  return <AuthGate><Telemetry /></AuthGate>;
}
