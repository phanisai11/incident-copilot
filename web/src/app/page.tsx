"use client";
import { useCallback, useEffect, useState } from "react";
import AuthGate from "@/components/AuthGate";
import IncidentForm from "@/components/IncidentForm";
import StatusBadge from "@/components/StatusBadge";
import { api } from "@/lib/api";
import type { Incident } from "@/lib/types";

const SEV_COLOR: Record<string, string> = {
  "SEV-1": "text-red-400", "SEV-2": "text-orange-400",
  "SEV-3": "text-amber-300", "SEV-4": "text-zinc-400",
};

function Dashboard() {
  const [items, setItems] = useState<Incident[]>([]);
  const [filter, setFilter] = useState("");
  const [err, setErr] = useState("");

  const load = useCallback(() => {
    api.incidents(filter || undefined)
      .then(setItems).catch((e) => setErr(String(e)));
  }, [filter]);

  useEffect(() => { load(); }, [load]);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-zinc-100">Incidents</h1>
          <p className="text-sm text-zinc-500 mt-1">
            Agent-investigated incidents with eval-gated verdicts</p>
        </div>
        <IncidentForm onCreated={load} />
      </div>
      <div className="flex gap-2">
        {["", "new", "investigating", "triaged", "escalated", "resolved"]
          .map((s) => (
            <button key={s} onClick={() => setFilter(s)}
              className={`text-xs px-3 py-1.5 rounded-lg ${filter === s ? "bg-indigo-600 text-white" : "bg-zinc-800 text-zinc-400 hover:text-zinc-200"}`}>
              {s || "all"}</button>))}
      </div>
      {err && <p className="text-red-400 text-sm">{err}</p>}
      <div className="bg-zinc-900 border border-zinc-800 rounded-xl overflow-hidden">
        <table className="w-full text-sm">
          <thead className="text-zinc-500 text-xs uppercase tracking-wide border-b border-zinc-800">
            <tr><th className="text-left px-4 py-3">Incident</th>
              <th className="text-left px-4 py-3">Service</th>
              <th className="text-left px-4 py-3">Severity</th>
              <th className="text-left px-4 py-3">Status</th>
              <th className="text-left px-4 py-3">Verdict</th>
              <th className="text-left px-4 py-3">Created</th></tr>
          </thead>
          <tbody>
            {items.map((i) => (
              <tr key={i.id}
                onClick={() => location.href = `/incidents/${i.id}`}
                className="border-b border-zinc-800/60 hover:bg-zinc-800/40 cursor-pointer">
                <td className="px-4 py-3 text-zinc-200">{i.title}</td>
                <td className="px-4 py-3 text-zinc-400">{i.service}</td>
                <td className={`px-4 py-3 font-medium ${SEV_COLOR[i.severity] ?? ""}`}>{i.severity}</td>
                <td className="px-4 py-3"><StatusBadge value={i.status} /></td>
                <td className="px-4 py-3 text-zinc-400">{i.verdict ?? "—"}</td>
                <td className="px-4 py-3 text-zinc-500">
                  {new Date(i.created_at * 1000).toLocaleString()}</td>
              </tr>))}
            {items.length === 0 &&
              <tr><td colSpan={6} className="px-4 py-8 text-center text-zinc-600">
                no incidents — declare one to see the agent run</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default function Page() {
  return <AuthGate><Dashboard /></AuthGate>;
}
