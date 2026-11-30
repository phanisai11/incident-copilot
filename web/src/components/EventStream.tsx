"use client";
import { useEffect, useRef, useState } from "react";
import { wsUrl } from "@/lib/api";
import type { RunEvent } from "@/lib/types";

const TYPE_STYLE: Record<string, { dot: string; text: string }> = {
  run_queued:     { dot: "bg-zinc-500",   text: "text-zinc-400" },
  node_start:     { dot: "bg-sky-400",    text: "text-sky-300" },
  node_done:      { dot: "bg-emerald-400", text: "text-emerald-300" },
  node_error:     { dot: "bg-red-400",    text: "text-red-300" },
  run_end:        { dot: "bg-indigo-400", text: "text-indigo-300" },
  eval_verdict:   { dot: "bg-amber-400",  text: "text-amber-300" },
};

function shortPayload(p: Record<string, unknown>): string {
  const s = JSON.stringify(p);
  return s.length > 110 ? s.slice(0, 110) + "…" : s;
}

export default function EventStream({ runId, after = 0 }: {
  runId: string; after?: number;
}) {
  const [events, setEvents] = useState<RunEvent[]>([]);
  const [live, setLive] = useState(false);
  const [paused, setPaused] = useState(false);
  const seen = useRef<Set<number>>(new Set());
  const boxRef = useRef<HTMLDivElement>(null);
  const pausedRef = useRef(false);
  pausedRef.current = paused;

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

  // autoscroll unless user paused
  useEffect(() => {
    if (!pausedRef.current && boxRef.current) {
      boxRef.current.scrollTop = boxRef.current.scrollHeight;
    }
  }, [events]);

  return (
    <div className="bg-zinc-950 border border-zinc-800/80 rounded-2xl
      overflow-hidden">
      <div className="px-4 py-2.5 border-b border-zinc-800/80 flex items-
        center gap-3 text-xs">
        <span className={`w-2 h-2 rounded-full ${live
          ? "bg-emerald-400 pulse-dot" : "bg-zinc-600"}`} />
        <span className="text-zinc-400 font-medium">
          {live ? "live" : "reconnecting…"}</span>
        <span className="text-zinc-600">· {events.length} events</span>
        <button onClick={() => setPaused((p) => !p)}
          className="ml-auto text-[11px] text-zinc-500 hover:text-zinc-300
            border border-zinc-800 rounded-md px-2 py-0.5 transition">
          {paused ? "resume" : "pause"}</button>
      </div>
      <div ref={boxRef}
        className="h-96 overflow-y-auto scroll-slim font-mono text-[11px]
          p-3 space-y-0.5 bg-[radial-gradient(ellipse_at_top,rgba(99,102,241,0.04),transparent)]">
        {events.map((e) => {
          const st = TYPE_STYLE[e.type] ??
            { dot: "bg-zinc-600", text: "text-zinc-400" };
          const ts = new Date(e.ts * 1000)
            .toLocaleTimeString("en-GB", { hour12: false });
          return (
            <div key={e.seq} className="flex gap-2.5 items-baseline
              slide-in">
              <span className="text-zinc-700 w-16 shrink-0 tabular-nums">
                {ts}</span>
              <span className="flex items-center gap-1.5 w-28 shrink-0">
                <span className={`w-1.5 h-1.5 rounded-full ${st.dot}`} />
                <span className={st.text}>{e.type}</span>
              </span>
              <span className="text-zinc-500 truncate">
                {shortPayload(e.payload)}</span>
            </div>);
        })}
        {events.length === 0 &&
          <div className="h-full flex items-center justify-center">
            <p className="text-zinc-600 text-xs">waiting for events…</p>
          </div>}
      </div>
    </div>);
}
