"use client";
import { use, useCallback, useEffect, useState } from "react";
import AuthGate from "@/components/AuthGate";
import EventStream from "@/components/EventStream";
import StatusBadge from "@/components/StatusBadge";
import { api } from "@/lib/api";
import Comments from "@/components/Comments";
import type { EvalCompare, EvalResult, Incident, Run } from "@/lib/types";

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
      const mine = new Set(runs.map((r) => r.id));
      setEvals(es.filter((e) => mine.has(e.run_id)));
    }).catch(() => {});
  }, [id, runs]);

  useEffect(() => {
    load();
    const t = setInterval(() => {
      // poll while any run is active
      api.runs(id).then((rs) => {
        setRuns(rs);
        if (rs.some((r) => ["queued", "running"].includes(r.status))) load();
      }).catch(() => {});
    }, 2000);
    return () => clearInterval(t);
  }, [id, load]);

  if (err) return <p className="text-red-400">{err}</p>;
  if (!inc) return <p className="text-zinc-500">loading…</p>;

  const latest = runs[0];
  const nodes = latest?.result?.results ?? [];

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
        <a href="/" className="text-sm text-zinc-500 hover:text-zinc-300">← incidents</a>
        <div className="flex items-center gap-3 mt-2">
          <h1 className="text-2xl font-semibold text-zinc-100">{inc.title}</h1>
          <StatusBadge value={inc.status} />
          {inc.verdict && <StatusBadge value={inc.verdict === "ESCALATE" ? "escalated" : inc.verdict} />}
        </div>
        <p className="text-sm text-zinc-500 mt-1">
          {inc.service} · {inc.severity} · {inc.description}</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="space-y-4">
          <h2 className="font-medium text-zinc-200">Agent graph</h2>
          <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 space-y-2">
            {nodes.length === 0 &&
              <p className="text-sm text-zinc-600">no completed run yet</p>}
            {nodes.map((n) => (
              <div key={n.node} className="flex items-center gap-3 text-sm">
                <StatusBadge value={n.status} />
                <span className="text-zinc-300 font-mono">{n.agent}</span>
                <span className="text-zinc-600 truncate text-xs">
                  {n.reason ?? ""}</span>
              </div>))}
          </div>
          {latest && (
            <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4">
              <div className="flex items-center justify-between mb-2">
                <h3 className="text-sm font-medium text-zinc-300">Run {latest.id}</h3>
                <StatusBadge value={latest.status} />
              </div>
              {latest.result?.results?.find((n) => n.node === "scribe")?.output && (
                <pre className="text-xs text-zinc-400 bg-zinc-950 rounded p-3 overflow-x-auto">
                  {JSON.stringify(
                    latest.result.results.find((n) => n.node === "scribe")!.output,
                    null, 2)}
                </pre>)}
              <button onClick={downloadPostmortem}
                className="mt-3 text-xs px-3 py-1.5 bg-zinc-800 hover:bg-zinc-700 rounded-lg text-zinc-300">
                Download postmortem (.md)
              </button>
            </div>)}
        </div>
        <div className="space-y-4">
          <h2 className="font-medium text-zinc-200">Live event stream</h2>
          {activeRun
            ? <EventStream runId={activeRun} />
            : <p className="text-sm text-zinc-600">no run selected</p>}
          <h2 className="font-medium text-zinc-200 pt-2">Eval gate</h2>
          <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 space-y-2">
            {evals.length === 0 &&
              <p className="text-sm text-zinc-600">evaluations appear after a run completes</p>}
            {evals.map((e) => (
              <div key={e.id} className="flex items-center gap-3 text-sm">
                <StatusBadge value={e.verdict} />
                <span className="text-zinc-300">pass_rate {e.pass_rate}</span>
                <span className="text-zinc-600 text-xs">{e.dataset}</span>
              </div>))}
            {runs.length >= 2 && (
              <button onClick={runCompare}
                className="mt-2 text-xs px-3 py-1.5 bg-zinc-800 hover:bg-zinc-700 rounded-lg text-zinc-300">
                Compare latest two runs' evals
              </button>)}
            {compare && compare.status === "completed" && (
              <div className="text-xs text-zinc-400 space-y-1 pt-1">
                <div>verdict: <span className="text-zinc-200">{compare.verdict}</span>
                  {" · "}mean Δ {compare.mean_delta}
                  {" · "}+{compare.improvements}/−{compare.regressions}
                </div>
                {compare.case_deltas?.filter(d => d.delta !== 0).map(d => (
                  <div key={d.case} className="font-mono text-zinc-500">
                    {d.case}: {d.baseline} → {d.candidate}
                  </div>))}
              </div>)}
          </div>
          <Comments incidentId={id} />
        </div>
      </div>
    </div>
  );
}

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <AuthGate><Detail id={id} /></AuthGate>;
}
