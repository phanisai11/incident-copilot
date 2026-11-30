"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import AuthGate from "@/components/AuthGate";
import IncidentForm from "@/components/IncidentForm";
import StatusBadge from "@/components/StatusBadge";
import { api } from "@/lib/api";
import type { EvalResult, Incident, Run } from "@/lib/types";

const SEV_STYLE: Record<string, { text: string; dot: string; ring: string }> = {
  "SEV-1": { text: "text-red-400", dot: "bg-red-500",
             ring: "border-l-red-500" },
  "SEV-2": { text: "text-orange-400", dot: "bg-orange-500",
             ring: "border-l-orange-500" },
  "SEV-3": { text: "text-amber-300", dot: "bg-amber-400",
             ring: "border-l-amber-400" },
  "SEV-4": { text: "text-zinc-400", dot: "bg-zinc-500",
             ring: "border-l-zinc-600" },
};

const FILTERS = ["", "new", "investigating", "triaged",
                 "escalated", "resolved"];

function StatCard({ label, value, sub, accent }: {
  label: string; value: string | number; sub?: string; accent?: string;
}) {
  return (
    <div className="bg-zinc-900/70 border border-zinc-800/80 rounded-2xl
      px-5 py-4">
      <div className="text-[11px] font-medium uppercase tracking-wider
        text-zinc-500">{label}</div>
      <div className={`mt-1.5 text-2xl font-semibold tabular-nums
        ${accent ?? "text-zinc-100"}`}>{value}</div>
      {sub && <div className="mt-0.5 text-xs text-zinc-500">{sub}</div>}
    </div>);
}

function Dashboard() {
  const [items, setItems] = useState<Incident[]>([]);
  const [runs, setRuns] = useState<Run[]>([]);
  const [evals, setEvals] = useState<EvalResult[]>([]);
  const [filter, setFilter] = useState("");
  const [err, setErr] = useState("");

  const load = useCallback(() => {
    api.incidents(filter || undefined)
      .then(setItems).catch((e) => setErr(String(e)));
    api.runs().then(setRuns).catch(() => {});
    api.evals().then(setEvals).catch(() => {});
  }, [filter]);

  useEffect(() => { load(); }, [load]);

  const stats = useMemo(() => {
    const open = items.filter((i) =>
      !["resolved"].includes(i.status)).length;
    const escalated = items.filter((i) => i.status === "escalated").length;
    const activeRuns = runs.filter((r) =>
      ["queued", "running"].includes(r.status)).length;
    const avgPass = evals.length
      ? (evals.reduce((s, e) => s + e.pass_rate, 0) / evals.length)
      : null;
    return { open, escalated, activeRuns, avgPass,
             total: items.length };
  }, [items, runs, evals]);

  return (
    <div className="space-y-8">
      <div className="flex items-end justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight
            text-zinc-100">Incidents</h1>
          <p className="text-sm text-zinc-500 mt-1">
            Agent-investigated incidents with eval-gated verdicts</p>
        </div>
        <IncidentForm onCreated={load} />
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard label="Open incidents" value={stats.open}
          sub={`${stats.total} total`} />
        <StatCard label="Escalated" value={stats.escalated}
          accent={stats.escalated ? "text-red-400" : undefined}
          sub="need human attention" />
        <StatCard label="Active runs" value={stats.activeRuns}
          accent={stats.activeRuns ? "text-sky-400" : undefined}
          sub="queued or running" />
        <StatCard label="Avg eval pass rate"
          value={stats.avgPass === null ? "—"
            : `${Math.round(stats.avgPass * 100)}%`}
          sub={`${evals.length} evaluations`} />
      </div>

      <div className="flex items-center gap-2 flex-wrap">
        {FILTERS.map((s) => (
          <button key={s} onClick={() => setFilter(s)}
            className={`text-xs px-3.5 py-1.5 rounded-full border
              transition ${filter === s
                ? "bg-indigo-600/15 border-indigo-500/40 text-indigo-300"
                : "bg-transparent border-zinc-800 text-zinc-500 hover:text-zinc-300 hover:border-zinc-700"}`}>
            {s || "all"}</button>))}
      </div>

      {err && <p className="text-red-400 text-sm">{err}</p>}

      <div className="bg-zinc-900/60 border border-zinc-800/80 rounded-2xl
        overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-zinc-500 text-[11px] uppercase
              tracking-wider border-b border-zinc-800/80">
              <th className="text-left px-5 py-3.5 font-medium">Incident</th>
              <th className="text-left px-4 py-3.5 font-medium">Service</th>
              <th className="text-left px-4 py-3.5 font-medium">Severity</th>
              <th className="text-left px-4 py-3.5 font-medium">Status</th>
              <th className="text-left px-4 py-3.5 font-medium">Verdict</th>
              <th className="text-left px-4 py-3.5 font-medium">Created</th>
              <th className="w-8" />
            </tr>
          </thead>
          <tbody>
            {items.map((i) => {
              const sev = SEV_STYLE[i.severity] ?? SEV_STYLE["SEV-4"];
              return (
                <tr key={i.id}
                  onClick={() => location.href = `/incidents/${i.id}`}
                  className={`border-b border-zinc-800/50 border-l-2
                    ${sev.ring} hover:bg-zinc-800/30 cursor-pointer
                    transition group`}>
                  <td className="px-5 py-3.5">
                    <div className="text-zinc-200 font-medium group-hover:
                      text-white">{i.title}</div>
                    <div className="text-xs text-zinc-600 mt-0.5
                      truncate max-w-xs">{i.description}</div>
                  </td>
                  <td className="px-4 py-3.5 text-zinc-400 font-mono
                    text-xs">{i.service}</td>
                  <td className="px-4 py-3.5">
                    <span className={`inline-flex items-center gap-1.5
                      text-xs font-semibold ${sev.text}`}>
                      <span className={`w-1.5 h-1.5 rounded-full
                        ${sev.dot}`} />
                      {i.severity}</span>
                  </td>
                  <td className="px-4 py-3.5"><StatusBadge value={i.status} /></td>
                  <td className="px-4 py-3.5 text-zinc-400 text-xs
                    font-mono">{i.verdict ?? "—"}</td>
                  <td className="px-4 py-3.5 text-zinc-500 text-xs
                    whitespace-nowrap">
                    {new Date(i.created_at * 1000).toLocaleString()}</td>
                  <td className="pr-4 text-zinc-600 group-hover:text-zinc-300
                    transition">→</td>
                </tr>);
            })}
            {items.length === 0 &&
              <tr><td colSpan={7}
                className="px-5 py-14 text-center">
                <div className="text-zinc-500 text-sm">
                  No incidents yet</div>
                <div className="text-zinc-600 text-xs mt-1">
                  Declare one to watch the agent investigate</div>
              </td></tr>}
          </tbody>
        </table>
      </div>
    </div>);
}

export default function Page() {
  return <AuthGate><Dashboard /></AuthGate>;
}
