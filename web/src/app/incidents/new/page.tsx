"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  Box, Card, CardContent, TextField, Button, MenuItem,
  Typography, Alert, Grid, FormControl, InputLabel, Select,
  Stack,
} from "@mui/material";
import { ArrowBackOutlined, PlayArrowOutlined } from "@mui/icons-material";
import AuthGate from "@/components/AuthGate";
import { api } from "@/lib/api";

function NewIncident() {
  const router = useRouter();
  const [form, setForm] = useState({ title: "", service: "",
    severity: "SEV-3", description: "" });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setErr("");
    try {
      const inc = await api.createIncident(form);
      router.push(`/incidents/${inc.id}`);
    } catch (ex) { setErr(String(ex)); setBusy(false); }
  }

  const sevColor = { "SEV-1": "#F87171", "SEV-2": "#FB923C",
    "SEV-3": "#FBBF24", "SEV-4": "#94A3B8" }[form.severity];

  return (
    <Box sx={{ maxWidth: 720 }}>
      <Button startIcon={<ArrowBackOutlined sx={{ fontSize: 16 }} />}
        onClick={() => router.back()} size="small" sx={{ mb: 2 }}>
        Back</Button>
      <Card>
        <CardContent sx={{ p: 3 }}>
          <Typography variant="h6" sx={{ mb: 0.5 }}>
            Declare incident</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
            The agent graph investigates immediately after creation</Typography>
          <Box component="form" onSubmit={submit}>
            <Grid container spacing={2.5}>
              <Grid size={{ xs: 12 }}>
                <TextField required fullWidth size="small" label="Title"
                  placeholder="payment-api 502s on /charge"
                  value={form.title}
                  onChange={(e) => setForm({ ...form,
                    title: e.target.value })} />
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <TextField required fullWidth size="small" label="Service"
                  placeholder="payment-api"
                  value={form.service}
                  onChange={(e) => setForm({ ...form,
                    service: e.target.value })} />
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }}>
                <FormControl fullWidth size="small">
                  <InputLabel>Severity</InputLabel>
                  <Select value={form.severity} label="Severity"
                    onChange={(e) => setForm({ ...form,
                      severity: e.target.value })}
                    renderValue={(v) => (
                      <Box component="span" sx={{ color: sevColor,
                        fontFamily: "monospace", fontWeight: 700 }}>
                        {v}</Box>)}>
                    {["SEV-1", "SEV-2", "SEV-3", "SEV-4"].map((s) => (
                      <MenuItem key={s} value={s}>
                        <Box component="span" sx={{
                          fontFamily: "monospace", fontWeight: 700,
                          color: { "SEV-1": "#F87171", "SEV-2": "#FB923C",
                            "SEV-3": "#FBBF24", "SEV-4": "#94A3B8" }[s] }}>
                          {s}</Box>
                        <Typography variant="caption"
                          color="text.secondary" sx={{ ml: 1.5 }}>
                          {{ "SEV-1": "critical",
                             "SEV-2": "high",
                             "SEV-3": "medium",
                             "SEV-4": "low" }[s]}</Typography>
                      </MenuItem>))}
                  </Select>
                </FormControl>
              </Grid>
              <Grid size={{ xs: 12 }}>
                <TextField fullWidth size="small" label="Description"
                  multiline rows={3}
                  placeholder="Symptoms, blast radius, anything the agents should weigh"
                  value={form.description}
                  onChange={(e) => setForm({ ...form,
                    description: e.target.value })} />
              </Grid>
            </Grid>
            {err && <Alert severity="error" sx={{ mt: 2 }}>{err}</Alert>}
            <Stack direction="row" spacing={1.5} sx={{ mt: 3 }}>
              <Button type="submit" variant="contained" size="large"
                disabled={busy || !form.title || !form.service}
                startIcon={busy
                  ? <CircularProgressStub />
                  : <PlayArrowOutlined />}
                sx={{ px: 3 }}>
                {busy ? "Creating…" : "Create & investigate"}</Button>
              <Button variant="outlined" size="large"
                onClick={() => router.back()}>Cancel</Button>
            </Stack>
          </Box>
        </CardContent>
      </Card>
    </Box>);
}

function CircularProgressStub() {
  return <Box component="span"
    sx={{ width: 16, height: 16, borderRadius: "50%",
      border: "2px solid rgba(255,255,255,.3)",
      borderTopColor: "#fff",
      animation: "spin 0.8s linear infinite",
      display: "inline-block" }} />;
}

export default function Page() {
  return <AuthGate><NewIncident /></AuthGate>;
}
