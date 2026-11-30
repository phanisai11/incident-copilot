"use client";
import { use, useCallback, useEffect, useState } from "react";
import AuthGate from "@/components/AuthGate";
import EventStream from "@/components/EventStream";
import StatusBadge from "@/components/StatusBadge";
import Comments from "@/components/Comments";
import { api } from "@/lib/api";
import type { EvalCompare, EvalResult, Incident, Run } from "@/lib/types";

const NODE_ORDER = ["scout", "analyst", "decider", "escalation_officer",
                    "planner", "scribe"];
const NODE_LABEL: Record<string, string> = {
  scout: "Scout", analyst: "Analyst", decider: "Decider",
  escalation_officer: "Escalation", planner: "Planner", scribe: "Scribe",
};

function GraphPipeline({ run }: { run: Run | undefined }) {
  const results = run?.result?.results ?? [];
  const byNode = new Map(results.map((r) => [r.node, r]));
  const done = new Set(results.filter((r) => r.status === "completed")
    .map((r) => r.node));
  return (
    <div className="bg-zinc-900/70 border border-zinc-800/80 rounded-2xl p-5">
      <div className="flex items-center justify-between mb-5">
        <h3 className="text-sm font-medium text-zinc-300">Agent graph</h3>
        {run && <StatusBadge value={run.status} />}
      </div>
      <div className="flex items-stretch gap-0 overflow-x-auto scroll-slim">
        {NODE_ORDER.map((nid, idx) => {
          const r = byNode.get(nid);
          const state = r?.status === "completed" ? "done"
            : r?.status === "failed" ? "failed"
            : done.has(nid) || results.length ? "pending" : "idle";
          const isActive = r && r.status !== "completed" &&
            r.status !== "failed";
          return (
            <div key={nid} className="flex items-center shrink-0">
              <div className={`w-28 rounded-xl border px-3 py-2.5 text-center
                transition ${state === "done"
                  ? "border-emerald-500/40 bg-emerald-500/10"
                  : state === "failed"
                  ? "border-red-500/40 bg-red-500/10"
                  : isActive
                  ? "border-sky-500/50 bg-sky-500/10"
                  : "border-zinc-800 bg-zinc-900/50"}`}>
                <div className={`text-[10px] font-semibold uppercase
                  tracking-wider ${state === "done" ? "text-emerald-300"
                    : state === "failed" ? "text-red-300"
                    : isActive ? "text-sky-300" : "text-zinc-600"}`}>
                  {NODE_LABEL[nid]}</div>
                <div className={`mt-1 text-[10px] ${state === "done"
                  ? "text-emerald-500/80" : state === "failed"
                  ? "text-red-400" : "text-zinc-600"}`}>
                  {state === "done" ? "complete"
                    : state === "failed" ? "failed"
                    : isActive ? "running" : "waiting"}</div>
              </div>
              {idx < NODE_ORDER.length - 1 && (
                <div className={`w-6 h-px mx-1 ${done.has(nid)
                  ? "bg-emerald-500/50" : "bg-zinc-800"}`} />)}
            </div>);
        })}
      </div>
      {results.length > 0 && (
        <div className="mt-5 space-y-2">
          {results.map((n) => (
            <details key={n.node} className="group">
              <summary className="flex items-center gap-2 text-xs
                cursor-pointer text-zinc-400 hover:text-zinc-200
                select-none">
                <StatusBadge value={n.status} />
                <span className="font-mono text-zinc-300">{n.agent}</span>
                <span className="text-zinc-600 truncate">{n.reason ?? ""}</span>
              </summary>
              {n.output && (
                <pre className="mt-2 ml-2 text-[11px] text-zinc-500
                  bg-zinc-950 rounded-lg p-3 overflow-x-auto scroll-slim">
                  {JSON.stringify(n.output, null, 2)}</pre>)}
            </details>))}
        </div>)}
    </div>);
}

function Detail({ id }: { id: string }) {
  const [inc, setInc] = useState<Incident | null>(null);
  const [runs, setRuns] = useState<Run[]>([]);
  const [evals, setEvals] = useState<EvalResult[]>([]);
  const [activeRun, setActiveRun] = useState<string | null>(null);
  const [compare, setCompare] = useState<EvalCompare | null>(null);
  const [err, setErr] = useState("");

  const load = useCallback(() => {
    api.incident(id).then(setInc).catch((e) => setErr(String(e)));
    api.runs(id).then((rs) => {
      setRuns(rs);
      setActiveRun((cur) => cur ?? rs[0]?.id ?? null);
    }).catch(() => {});
    api.evals().then((es) => {
      api.runs(id).then((rs) => {
        const mine = new Set(rs.map((r) => r.id));
        setEvals(es.filter((e) => mine.has(e.run_id)));
      }).catch(() => {});
    }).catch(() => {});
  }, [id]);

  useEffect(() => {
    load();
    const t = setInterval(() => {
      api.runs(id).then((rs) => {
        setRuns(rs);
        if (rs.some((r) => ["queued", "running"].includes(r.status))) load();
      }).catch(() => {});
    }, 2000);
    return () => clearInterval(t);
  }, [id, load]);

  if (err) return <p className="text-red-400">{err}</p>;
  if (!inc) return (
    <div className="flex items-center gap-3 text-zinc-500 text-sm py-20
      justify-center">
      <span className="w-2 h-2 rounded-full bg-indigo-400 pulse-dot" />
      loading incident…
    </div>);

  const latest = runs[0];
  const sev = inc.severity;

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

  return (
    <div className="space-y-6">
      <div>
        <a href="/" className="text-sm text-zinc-500 hover:text-zinc-300
          transition">← all incidents</a>
        <div className="flex items-center gap-3 mt-3 flex-wrap">
          <h1 className="text-2xl font-semibold tracking-tight
            text-zinc-100">{inc.title}</h1>
          <StatusBadge value={inc.status} />
          {inc.verdict &&
            <StatusBadge value={inc.verdict === "ESCALATE"
              ? "escalated" : inc.verdict} />}
        </div>
        <div className="flex items-center gap-4 mt-2 text-sm
          text-zinc-500 flex-wrap">
          <span className="font-mono text-xs bg-zinc-900 border
            border-zinc-800 rounded-md px-2 py-0.5 text-zinc-400">
            {inc.service}</span>
          <span className={`text-xs font-semibold ${sev === "SEV-1"
            ? "text-red-400" : sev === "SEV-2" ? "text-orange-400"
            : sev === "SEV-3" ? "text-amber-300" : "text-zinc-400"}`}>
            {sev}</span>
          <span>{inc.description}</span>
          <span className="text-xs text-zinc-600">
            opened {new Date(inc.created_at * 1000).toLocaleString()}</span>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-5 gap-6">
        <div className="xl:col-span-3 space-y-6">
          <GraphPipeline run={latest} />

          {latest && (
            <div className="bg-zinc-900/70 border border-zinc-800/80
              rounded-2xl p-5">
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-medium text-zinc-300">
                    Latest run</h3>
                  <span className="font-mono text-xs text-zinc-600">
                    {latest.id}</span>
                </div>
                <div className="flex items-center gap-2">
                  <StatusBadge value={latest.status} />
                  <button onClick={downloadPostmortem}
                    className="text-xs px-3 py-1.5 bg-zinc-800
                      hover:bg-zinc-700 border border-zinc-700/60
                      rounded-lg text-zinc-300 transition">
                    Postmortem ↓</button>
                </div>
              </div>
              {latest.error &&
                <p className="text-xs text-red-400 font-mono">
                  {latest.error}</p>}
            </div>)}
        </div>

        <div className="xl:col-span-2 space-y-6">
          <div>
            <h2 className="text-sm font-medium text-zinc-300 mb-3">
              Live event stream</h2>
            {activeRun
              ? <EventStream runId={activeRun} />
              : <div className="bg-zinc-900/60 border border-zinc-800/80
                  rounded-2xl p-6 text-sm text-zinc-600 text-center">
                  no run selected</div>}
          </div>

          <div className="bg-zinc-900/70 border border-zinc-800/80
            rounded-2xl p-5">
            <h3 className="text-sm font-medium text-zinc-300 mb-3">
              Eval gate</h3>
            {evals.length === 0 &&
              <p className="text-xs text-zinc-600">
                evaluations appear after a run completes</p>}
            <div className="space-y-2">
              {evals.map((e) => (
                <div key={e.id} className="flex items-center gap-3 text-sm">
                  <StatusBadge value={e.verdict} />
                  <span className="text-zinc-300 tabular-nums">
                    {Math.round(e.pass_rate * 100)}%</span>
                  <span className="text-zinc-600 text-xs font-mono">
                    {e.dataset}</span>
                </div>))}
            </div>
            {runs.length >= 2 && (
              <button onClick={runCompare}
                className="mt-3 text-xs px-3 py-1.5 bg-zinc-800
                  hover:bg-zinc-700 border border-zinc-700/60 rounded-lg
                  text-zinc-300 transition">
                Compare latest two runs</button>)}
            {compare && compare.status === "completed" && (
              <div className="mt-3 text-xs space-y-1.5 pt-3
                border-t border-zinc-800">
                <div className="flex items-center gap-2">
                  <StatusBadge value={compare.verdict ?? ""} />
                  <span className="text-zinc-400">
                    mean Δ {compare.mean_delta}
                    {" · "}+{compare.improvements}/−{compare.regressions}
                  </span>
                </div>
                {compare.case_deltas?.filter((d) => d.delta !== 0)
                  .map((d) => (
                    <div key={d.case}
                      className="font-mono text-zinc-500 flex
                        justify-between">
                      <span>{d.case}</span>
                      <span>{d.baseline} → {d.candidate}</span>
                    </div>))}
              </div>)}
          </div>

          <Comments incidentId={id} />
        </div>
      </div>
    </div>);
}

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <AuthGate><Detail id={id} /></AuthGate>;
}
