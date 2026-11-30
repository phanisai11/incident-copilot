"use client";
import { useEffect, useRef, useState } from "react";
import { wsUrl } from "@/lib/api";
import type { RunEvent } from "@/lib/types";
import StatusBadge from "./StatusBadge";

const TYPE_COLOR: Record<string, string> = {
  run_queued: "text-zinc-400", node_start: "text-sky-400",
  node_done: "text-emerald-400", node_error: "text-red-400",
  run_end: "text-indigo-300", eval_verdict: "text-amber-300",
};

export default function EventStream({ runId, after = 0 }: {
  runId: string; after?: number;
}) {
  const [events, setEvents] = useState<RunEvent[]>([]);
  const [live, setLive] = useState(false);
  const seen = useRef<Set<number>>(new Set());

  useEffect(() => {
    seen.current.clear();
    const ws = new WebSocket(wsUrl(runId, after));
    ws.onopen = () => setLive(true);
    ws.onmessage = (m) => {
      const ev = JSON.parse(m.data) as RunEvent;
      if (seen.current.has(ev.seq)) return;
      seen.current.add(ev.seq);
      setEvents((prev) => [...prev, ev].sort((a, b) => a.seq - b.seq));
    };
    ws.onclose = () => setLive(false);
    return () => ws.close();
  }, [runId, after]);

  return (
    <div className="bg-zinc-900 border border-zinc-800 rounded-xl">
      <div className="px-4 py-2 border-b border-zinc-800 flex items-center gap-2 text-xs">
        <span className={`w-2 h-2 rounded-full ${live ? "bg-emerald-400" : "bg-zinc-600"}`} />
        <span className="text-zinc-400">{live ? "live" : "disconnected"}</span>
        <span className="text-zinc-600">· {events.length} events</span>
      </div>
      <div className="max-h-96 overflow-y-auto font-mono text-xs p-3 space-y-1">
        {events.map((e) => (
          <div key={e.seq} className="flex gap-2">
            <span className="text-zinc-600 w-8 text-right">{e.seq}</span>
            <span className={TYPE_COLOR[e.type] ?? "text-zinc-300"}>
              {e.type}
            </span>
            <span className="text-zinc-500 truncate">
              {JSON.stringify(e.payload).slice(0, 140)}
            </span>
          </div>
        ))}
        {events.length === 0 &&
          <p className="text-zinc-600">waiting for events…</p>}
      </div>
    </div>
  );
}
