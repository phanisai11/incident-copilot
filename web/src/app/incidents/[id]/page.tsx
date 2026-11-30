"use client";
import { use, useCallback, useEffect, useState } from "react";
import AuthGate from "@/components/AuthGate";
import EventStream from "@/components/EventStream";
import StatusBadge from "@/components/StatusBadge";
import { api } from "@/lib/api";
import type { EvalResult, Incident, Run } from "@/lib/types";

function Detail({ id }: { id: string }) {
  const [inc, setInc] = useState<Incident | null>(null);
  const [runs, setRuns] = useState<Run[]>([]);
  const [evals, setEvals] = useState<EvalResult[]>([]);
  const [activeRun, setActiveRun] = useState<string | null>(null);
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
          </div>
        </div>
      </div>
    </div>
  );
}

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <AuthGate><Detail id={id} /></AuthGate>;
}
