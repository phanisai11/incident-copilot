"use client";
import { useEffect, useRef, useState } from "react";
import { Box, Button, Typography, Chip } from "@mui/material";
import { PauseOutlined, PlayArrowOutlined }
  from "@mui/icons-material";
import { wsUrl } from "@/lib/api";
import type { RunEvent } from "@/lib/types";

const TYPE_COLOR: Record<string, string> = {
  run_queued: "#94A3B8", node_start: "#38BDF8",
  node_done: "#34D399", node_error: "#F87171",
  run_end: "#A78BFA", eval_verdict: "#FBBF24",
};

function shortPayload(p: Record<string, unknown>): string {
  const s = JSON.stringify(p);
  return s.length > 120 ? s.slice(0, 120) + "…" : s;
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

  useEffect(() => {
    if (!pausedRef.current && boxRef.current)
      boxRef.current.scrollTop = boxRef.current.scrollHeight;
  }, [events]);

  return (
    <Box sx={{
      bgcolor: "#0A0D13", border: "1px solid rgba(148,163,184,0.14)",
      borderRadius: "10px", overflow: "hidden",
    }}>
      <Box sx={{ display: "flex", alignItems: "center", gap: 1.5,
        px: 1.75, py: 1, borderBottom:
          "1px solid rgba(148,163,184,0.10)" }}>
        <Box sx={{ width: 8, height: 8, borderRadius: "50%",
          bgcolor: live ? "#34D399" : "#64748B",
          animation: live ? "pulse 1.5s infinite" : "none" }} />
        <Typography variant="caption" sx={{ fontWeight: 600 }}>
          {live ? "live" : "reconnecting…"}</Typography>
        <Typography variant="caption" color="text.secondary">
          {events.length} events</Typography>
        <Button size="small" startIcon={paused
          ? <PlayArrowOutlined sx={{ fontSize: 14 }} />
          : <PauseOutlined sx={{ fontSize: 14 }} />}
          onClick={() => setPaused((p) => !p)}
          sx={{ ml: "auto", fontSize: 11, minWidth: 0, py: 0.2,
            color: "text.secondary" }}>
          {paused ? "resume" : "pause"}
        </Button>
      </Box>
      <Box ref={boxRef} sx={{
        height: 340, overflowY: "auto", px: 1.75, py: 1.25,
        fontFamily: "'JetBrains Mono', ui-monospace, monospace",
        fontSize: 11,
      }}>
        {events.map((e) => (
          <Box key={e.seq} sx={{ display: "flex", gap: 1.25,
            alignItems: "baseline", py: 0.15 }}>
            <Box component="span" sx={{ color: "#475569",
              width: 62, flexShrink: 0, fontVariantNumeric:
                "tabular-nums" }}>
              {new Date(e.ts * 1000).toLocaleTimeString("en-GB",
                { hour12: false })}
            </Box>
            <Box component="span" sx={{ width: 96, flexShrink: 0,
              color: TYPE_COLOR[e.type] ?? "#94A3B8",
              display: "flex", alignItems: "center", gap: 0.75 }}>
              <Box component="span" sx={{ width: 5, height: 5,
                borderRadius: "50%",
                bgcolor: TYPE_COLOR[e.type] ?? "#64748B",
                flexShrink: 0 }} />
              {e.type}
            </Box>
            <Box component="span" sx={{ color: "#64748B",
              overflow: "hidden", textOverflow: "ellipsis",
              whiteSpace: "nowrap" }}>
              {shortPayload(e.payload)}
            </Box>
          </Box>))}
        {events.length === 0 && (
          <Typography variant="caption" color="text.secondary"
            sx={{ display: "block", textAlign: "center", py: 8,
              fontFamily: "inherit" }}>
            waiting for events…</Typography>)}
      </Box>
    </Box>);
}
