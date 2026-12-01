"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Box, Paper, Table, TableBody, TableCell, TableContainer,
  TableHead, TableRow, TextField, InputAdornment, Typography,
  ToggleButtonGroup, ToggleButton, Alert,
} from "@mui/material";
import { SearchOutlined, TimelineOutlined } from "@mui/icons-material";
import AuthGate from "@/components/AuthGate";
import { api } from "@/lib/api";
import type { AuditEvent } from "@/lib/types";

const ACTIONS = ["", "incident.create", "incident.simulate",
                "run.start", "run.verdict", "incident.patch",
                "comment.add", "key.create", "key.revoke",
                "escalation.notify"];

function Audit() {
  const [events, setEvents] = useState<AuditEvent[]>([]);
  const [action, setAction] = useState("");
  const [search, setSearch] = useState("");
  const [err, setErr] = useState("");

  const load = useCallback(() => {
    api.audit(500).then((r) => setEvents(r.events))
      .catch((e) => setErr(String(e)));
  }, []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    const t = setInterval(load, 5000);
    return () => clearInterval(t);
  }, [load]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return events.filter((e) =>
      (!action || e.action === action) &&
      (!q || e.actor.toLowerCase().includes(q) ||
       e.target.toLowerCase().includes(q)));
  }, [events, action, search]);

  return (
    <Box sx={{ display: "flex", flexDirection: "column", gap: 2 }}>
      <Paper variant="outlined" sx={{ overflow: "hidden" }}>
        <Box sx={{ display: "flex", alignItems: "center", gap: 1.5,
          px: 2, py: 1.25, borderBottom:
            "1px solid rgba(148,163,184,0.10)", flexWrap: "wrap",
          rowGap: 1 }}>
          <Typography variant="subtitle2" sx={{ fontWeight: 700,
            fontSize: 13 }}>Audit trail</Typography>
          <ToggleButtonGroup size="small" exclusive value={action}
            onChange={(_, v) => setAction(v ?? "")}
            sx={{ "& .MuiToggleButton-root": { fontSize: 10.5,
              py: 0.4, px: 1, textTransform: "none",
              fontFamily: "monospace" } }}>
            {ACTIONS.map((a) => (
              <ToggleButton key={a} value={a}>
                {a ? a.split(".")[1] ?? a : "all"}</ToggleButton>))}
          </ToggleButtonGroup>
          <TextField size="small" placeholder="Filter actor or target…"
            value={search} onChange={(e) => setSearch(e.target.value)}
            sx={{ ml: "auto", width: 220 }}
            slotProps={{ input: { startAdornment:
              <InputAdornment position="start">
                <SearchOutlined sx={{ fontSize: 16 }} />
              </InputAdornment> } }} />
        </Box>
        {err && <Alert severity="error" sx={{ m: 2 }}>{err}</Alert>}
        <TableContainer sx={{ maxHeight: "70vh" }}>
          <Table size="small" stickyHeader>
            <TableHead>
              <TableRow>
                <TableCell>Time</TableCell>
                <TableCell>Actor</TableCell>
                <TableCell>Action</TableCell>
                <TableCell>Target</TableCell>
                <TableCell>Detail</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {filtered.map((e) => (
                <TableRow key={e.id} hover>
                  <TableCell sx={{ fontSize: 12, whiteSpace: "nowrap",
                    color: "text.secondary", fontFamily: "monospace" }}>
                    {new Date(e.created_at * 1000)
                      .toLocaleString("en-GB", { hour12: false })}
                  </TableCell>
                  <TableCell sx={{ fontSize: 12.5, fontWeight: 600 }}>
                    {e.actor}</TableCell>
                  <TableCell>
                    <Box component="span" sx={{ fontFamily: "monospace",
                      fontSize: 11.5,
                      color: e.action.includes("verdict")
                        ? "#7DD3FC" : "text.secondary" }}>
                      {e.action}</Box>
                  </TableCell>
                  <TableCell sx={{ fontFamily: "monospace", fontSize: 12,
                    color: "text.secondary" }}>{e.target}</TableCell>
                  <TableCell sx={{ fontFamily: "monospace", fontSize: 11,
                    color: "text.secondary", maxWidth: 320,
                    overflow: "hidden", textOverflow: "ellipsis",
                    whiteSpace: "nowrap" }}>
                    {JSON.stringify(e.detail)}</TableCell>
                </TableRow>))}
              {filtered.length === 0 && (
                <TableRow><TableCell colSpan={5} align="center"
                  sx={{ py: 6, color: "text.secondary" }}>
                  <TimelineOutlined sx={{ fontSize: 20,
                    display: "block", mx: "auto", mb: 1,
                    opacity: 0.5 }} />
                  No audit events yet</TableCell></TableRow>)}
            </TableBody>
          </Table>
        </TableContainer>
      </Paper>
      <Typography variant="caption" color="text.secondary">
        {filtered.length} event{filtered.length === 1 ? "" : "s"} ·
        append-only · newest first</Typography>
    </Box>);
}

export default function Page() {
  return <AuthGate><Audit /></AuthGate>;
}
