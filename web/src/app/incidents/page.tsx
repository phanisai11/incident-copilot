"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Box, Paper, Table, TableBody, TableCell, TableContainer,
  TableHead, TableRow, TextField, InputAdornment, ToggleButtonGroup,
  ToggleButton, Typography, Button, Chip, Alert,
} from "@mui/material";
import { SearchOutlined, AddOutlined, RefreshOutlined }
  from "@mui/icons-material";
import AuthGate from "@/components/AuthGate";
import { StatusChip, SevChip, SEV_COLOR } from "@/components/ui";
import { api } from "@/lib/api";
import type { Incident } from "@/lib/types";

const FILTERS = ["", "new", "investigating", "triaged",
                 "escalated", "resolved"];

function AllIncidents() {
  const router = useRouter();
  const [items, setItems] = useState<Incident[]>([]);
  const [filter, setFilter] = useState("");
  const [search, setSearch] = useState("");
  const [sevFilter, setSevFilter] = useState("");
  const [err, setErr] = useState("");
  const [tick, setTick] = useState(0);

  const load = useCallback(() => {
    api.incidents(filter || undefined)
      .then(setItems).catch((e) => setErr(String(e)));
  }, [filter]);

  useEffect(() => { load(); }, [load, tick]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((i) =>
      (!sevFilter || i.severity === sevFilter) &&
      (!q || i.title.toLowerCase().includes(q) ||
       i.service.toLowerCase().includes(q) ||
       (i.description ?? "").toLowerCase().includes(q)));
  }, [items, search, sevFilter]);

  return (
    <Box sx={{ display: "flex", flexDirection: "column", gap: 2 }}>
      <Paper variant="outlined" sx={{ overflow: "hidden" }}>
        <Box sx={{ display: "flex", alignItems: "center", gap: 1.5,
          px: 2, py: 1.25, borderBottom:
            "1px solid rgba(148,163,184,0.10)", flexWrap: "wrap",
          rowGap: 1 }}>
          <ToggleButtonGroup size="small" exclusive value={filter}
            onChange={(_, v) => setFilter(v ?? "")}
            sx={{ "& .MuiToggleButton-root": { fontSize: 11.5,
              py: 0.4, px: 1.25, textTransform: "none" } }}>
            {FILTERS.map((f) => (
              <ToggleButton key={f} value={f}>{f || "all"}</ToggleButton>))}
          </ToggleButtonGroup>
          <ToggleButtonGroup size="small" exclusive value={sevFilter}
            onChange={(_, v) => setSevFilter(v ?? "")}
            sx={{ "& .MuiToggleButton-root": { fontSize: 11.5,
              py: 0.4, px: 1.1, textTransform: "none",
              fontFamily: "monospace" } }}>
            {["", "SEV-1", "SEV-2", "SEV-3", "SEV-4"].map((s) => (
              <ToggleButton key={s} value={s}>
                {s ? <Box component="span" sx={{ color:
                  SEV_COLOR[s] }}>{s}</Box> : "sev: all"}</ToggleButton>))}
          </ToggleButtonGroup>
          <TextField size="small" placeholder="Search…"
            value={search} onChange={(e) => setSearch(e.target.value)}
            sx={{ width: 220 }}
            slotProps={{ input: { startAdornment:
              <InputAdornment position="start">
                <SearchOutlined sx={{ fontSize: 16 }} />
              </InputAdornment> } }} />
          <Box sx={{ ml: "auto", display: "flex", gap: 1 }}>
            <Button size="small" variant="outlined" startIcon={
              <RefreshOutlined sx={{ fontSize: 15 }} />}
              onClick={() => setTick((t) => t + 1)}>Refresh</Button>
            <Button size="small" variant="contained" startIcon={
              <AddOutlined sx={{ fontSize: 16 }} />}
              onClick={() => router.push("/incidents/new")}>New</Button>
          </Box>
        </Box>
        {err && <Alert severity="error" sx={{ m: 2 }}>{err}</Alert>}
        <TableContainer>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>Incident</TableCell>
                <TableCell>Service</TableCell>
                <TableCell>Severity</TableCell>
                <TableCell>Status</TableCell>
                <TableCell>Verdict</TableCell>
                <TableCell>Owner</TableCell>
                <TableCell align="right">Updated</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {filtered.map((i) => (
                <TableRow key={i.id} hover onClick={() =>
                  router.push(`/incidents/${i.id}`)}
                  sx={{ cursor: "pointer" }}>
                  <TableCell>
                    <Typography sx={{ fontWeight: 600, fontSize: 13 }}>
                      {i.title}</Typography>
                    <Typography variant="caption"
                      color="text.secondary" sx={{ display: "block",
                        maxWidth: 380, overflow: "hidden",
                        textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {i.description}</Typography>
                  </TableCell>
                  <TableCell sx={{ fontFamily: "monospace",
                    fontSize: 12, color: "text.secondary" }}>
                    {i.service}</TableCell>
                  <TableCell><SevChip sev={i.severity} /></TableCell>
                  <TableCell><StatusChip value={i.status} /></TableCell>
                  <TableCell sx={{ fontFamily: "monospace",
                    fontSize: 12 }}>{i.verdict ?? "—"}</TableCell>
                  <TableCell sx={{ fontSize: 12,
                    color: "text.secondary" }}>{i.created_by}</TableCell>
                  <TableCell align="right" sx={{ fontSize: 12,
                    color: "text.secondary", whiteSpace: "nowrap" }}>
                    {new Date(i.updated_at * 1000)
                      .toLocaleString("en-GB", { hour12: false })}
                  </TableCell>
                </TableRow>))}
              {filtered.length === 0 && (
                <TableRow><TableCell colSpan={7} align="center"
                  sx={{ py: 6, color: "text.secondary", fontSize: 13 }}>
                  No incidents match the current filters</TableCell>
                </TableRow>)}
            </TableBody>
          </Table>
        </TableContainer>
      </Paper>
      <Typography variant="caption" color="text.secondary">
        {filtered.length} incident{filtered.length === 1 ? "" : "s"}
      </Typography>
    </Box>);
}

export default function Page() {
  return <AuthGate><AllIncidents /></AuthGate>;
}
