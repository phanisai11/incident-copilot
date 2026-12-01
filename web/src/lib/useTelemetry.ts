"use client";
import { useEffect, useRef, useState } from "react";
import { wsTelemetryUrl } from "@/lib/api";
import type { TelemetryPoint } from "@/lib/types";

const MAX_POINTS = 120;

/** Live telemetry stream — WS push at ~1Hz, snapshot seeds history. */
export function useTelemetry() {
  const [services, setServices] = useState<Record<string, TelemetryPoint[]>>({});
  const [live, setLive] = useState(false);
  const [ticks, setTicks] = useState(0);

  useEffect(() => {
    const ws = new WebSocket(wsTelemetryUrl());
    ws.onopen = () => setLive(true);
    ws.onmessage = (m) => {
      const msg = JSON.parse(m.data);
      if (msg.type === "telemetry_snapshot") {
        setServices(msg.services ?? {});
      } else if (msg.type === "telemetry") {
        setTicks((t) => t + 1);
        setServices((prev) => {
          const next: Record<string, TelemetryPoint[]> = { ...prev };
          for (const p of msg.points as TelemetryPoint[]) {
            const arr = next[p.service] ?? [];
            next[p.service] = [...arr, p].slice(-MAX_POINTS);
          }
          return next;
        });
      }
    };
    ws.onclose = () => setLive(false);
    return () => ws.close();
  }, []);

  return { services, live, ticks };
}
