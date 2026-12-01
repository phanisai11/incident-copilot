"use client";
import {
  ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip,
  CartesianGrid, PieChart, Pie, Cell, BarChart, Bar, AreaChart, Area,
} from "recharts";

export const SEV_COLORS: Record<string, string> = {
  "SEV-1": "#F87171", "SEV-2": "#FB923C",
  "SEV-3": "#FBBF24", "SEV-4": "#94A3B8",
};
export const STATUS_COLORS: Record<string, string> = {
  new: "#94A3B8", investigating: "#38BDF8", triaged: "#A78BFA",
  escalated: "#F87171", resolved: "#34D399",
};
const PALETTE = ["#38BDF8", "#A78BFA", "#34D399", "#FBBF24",
                 "#FB923C", "#F87171", "#94A3B8"];

const AXIS = { stroke: "#8B94A7", fontSize: 10, tickLine: false,
  axisLine: false } as const;

function ChartTip({ active, payload, label, unit = "" }: any) {
  if (!active || !payload?.length) return null;
  return (
    <div style={{
      background: "#1A2130", border: "1px solid rgba(148,163,184,0.2)",
      borderRadius: 8, padding: "8px 10px", fontSize: 11.5,
    }}>
      {label !== undefined &&
        <div style={{ color: "#8B94A7", marginBottom: 4 }}>{label}</div>}
      {payload.map((p: any, i: number) => (
        <div key={i} style={{ color: p.color ?? p.stroke ?? "#E6EAF2",
          display: "flex", gap: 8 }}>
          <span>{p.name}:</span>
          <b>{typeof p.value === "number"
            ? p.value.toLocaleString(undefined,
                { maximumFractionDigits: 2 }) : p.value}{unit}</b>
        </div>))}
    </div>);
}

export function StatusDonut({ data }: {
  data: { name: string; value: number }[];
}) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <PieChart>
        <Pie data={data} dataKey="value" nameKey="name"
          innerRadius="58%" outerRadius="85%" paddingAngle={3}
          strokeWidth={0}>
          {data.map((d) => (
            <Cell key={d.name}
              fill={STATUS_COLORS[d.name] ?? "#64748B"} />))}
        </Pie>
        <Tooltip content={<ChartTip />} />
      </PieChart>
    </ResponsiveContainer>);
}

export function SeverityBars({ data }: {
  data: { name: string; value: number }[];
}) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={data} margin={{ top: 4, right: 4, bottom: 0,
        left: -18 }}>
        <CartesianGrid stroke="rgba(148,163,184,0.08)"
          vertical={false} />
        <XAxis dataKey="name" {...AXIS} />
        <YAxis allowDecimals={false} {...AXIS} />
        <Tooltip content={<ChartTip />} cursor={{ fill:
          "rgba(148,163,184,0.06)" }} />
        <Bar dataKey="value" name="incidents" radius={[4, 4, 0, 0]}>
          {data.map((d) => (
            <Cell key={d.name} fill={SEV_COLORS[d.name] ?? "#64748B"} />))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>);
}

export function EvalTrend({ data }: {
  data: { ts: number; pass_rate: number; label: string }[];
}) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <AreaChart data={data} margin={{ top: 4, right: 4, bottom: 0,
        left: -14 }}>
        <defs>
          <linearGradient id="evalFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#38BDF8" stopOpacity={0.35} />
            <stop offset="100%" stopColor="#38BDF8" stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid stroke="rgba(148,163,184,0.08)"
          vertical={false} />
        <XAxis dataKey="label" {...AXIS} interval="preserveStartEnd" />
        <YAxis domain={[0, 1]} {...AXIS} tickFormatter={(v) =>
          `${Math.round(v * 100)}%`} />
        <Tooltip content={<ChartTip unit="" />} cursor={{ stroke:
          "rgba(148,163,184,0.2)" }} />
        <Area type="monotone" dataKey="pass_rate" name="pass rate"
          stroke="#38BDF8" strokeWidth={2} fill="url(#evalFill)" />
      </AreaChart>
    </ResponsiveContainer>);
}

/** Live error-rate % per service — fed by the telemetry WS stream. */
export function LiveErrorChart({ services }: {
  services: Record<string, { ts: number; error_rate: number;
    service: string }[]>;
}) {
  // pivot: rows of {t, [service]: err}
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
  const data = [...byTs.values()].slice(-90);
  return (
    <ResponsiveContainer width="100%" height="100%">
      <LineChart data={data} margin={{ top: 4, right: 8, bottom: 0,
        left: -14 }}>
        <CartesianGrid stroke="rgba(148,163,184,0.08)"
          vertical={false} />
        <XAxis dataKey="t" {...AXIS} interval="preserveStartEnd"
          minTickGap={60} />
        <YAxis {...AXIS} tickFormatter={(v) => `${v}%`} />
        <Tooltip content={<ChartTip unit="%" />} cursor={{ stroke:
          "rgba(148,163,184,0.2)" }} />
        {names.map((n, i) => (
          <Line key={n} type="monotone" dataKey={n} name={n}
            stroke={PALETTE[i % PALETTE.length]} strokeWidth={1.6}
            dot={false} isAnimationActive={false} />))}
      </LineChart>
    </ResponsiveContainer>);
}
