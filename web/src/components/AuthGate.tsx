"use client";
import { useEffect, useState } from "react";
import { Box, Button, Card, CardContent, TextField,
  Typography, Alert, CircularProgress } from "@mui/material";
import { GraphicEqOutlined } from "@mui/icons-material";
import { api, getKey, setKey } from "@/lib/api";
import AppShell from "./AppShell";
import type { Me } from "@/lib/types";

function LoginCard({ onSuccess }: { onSuccess: (me: Me) => void }) {
  const [key, setKeyInput] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function validate(k: string) {
    if (!k.trim()) return;
    setBusy(true); setError("");
    setKey(k.trim());
    try {
      const me = await api.me();
      onSuccess(me);
    } catch {
      setError("Invalid API key — check and try again");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Box sx={{
      minHeight: "100vh", display: "flex", alignItems: "center",
      justifyContent: "center",
      background: "radial-gradient(ellipse 80% 60% at 50% -10%," +
        "rgba(56,189,248,0.10), transparent), #0B0E14",
    }}>
      <Card sx={{ width: 400, p: 0.5 }}>
        <CardContent sx={{ p: 4 }}>
          <Box sx={{ display: "flex", flexDirection: "column",
            alignItems: "center", gap: 1.5, mb: 3.5 }}>
            <Box sx={{
              width: 52, height: 52, borderRadius: "14px",
              background: "linear-gradient(135deg,#38BDF8,#818CF8)",
              display: "flex", alignItems: "center",
              justifyContent: "center",
              boxShadow: "0 8px 30px rgba(56,189,248,0.35)",
            }}>
              <GraphicEqOutlined sx={{ color: "#04121F",
                fontSize: 26 }} />
            </Box>
            <Box sx={{ textAlign: "center" }}>
              <Typography variant="h5">incident-copilot</Typography>
              <Typography variant="body2" color="text.secondary">
                Agent-driven incident response console</Typography>
            </Box>
          </Box>
          <Box component="form" onSubmit={(e) => {
            e.preventDefault(); validate(key);
          }} sx={{ display: "flex", flexDirection: "column", gap: 2 }}>
            <TextField label="API key" type="password" size="small"
              value={key} onChange={(e) => setKeyInput(e.target.value)}
              placeholder="icp_…" autoFocus fullWidth
              onKeyDown={(e) => e.key === "Enter" && validate(key)} />
            {error && <Alert severity="error" sx={{ fontSize: 12.5 }}>
              {error}</Alert>}
            <Button type="submit" variant="contained" fullWidth
              disabled={busy || !key.trim()}>
              {busy ? <CircularProgress size={18} /> : "Sign in"}
            </Button>
          </Box>
          <Typography sx={{ mt: 2.5, fontSize: 11,
            color: "text.secondary", textAlign: "center" }}>
            Keys are issued by an admin via POST /v1/keys</Typography>
        </CardContent>
      </Card>
    </Box>);
}

export default function AuthGate({ children }: { children: React.ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    const k = getKey();
    if (k) {
      api.me().then(setMe).catch(() => setMe(null))
        .finally(() => setChecking(false));
    } else setChecking(false);
    const onUnauth = () => { setMe(null); setChecking(false); };
    window.addEventListener("icp:unauthorized", onUnauth);
    return () => window.removeEventListener("icp:unauthorized", onUnauth);
  }, []);

  if (checking) {
    return (
      <Box sx={{ minHeight: "100vh", display: "flex",
        alignItems: "center", justifyContent: "center", gap: 1.5 }}>
        <CircularProgress size={18} />
        <Typography variant="body2" color="text.secondary">
          connecting…</Typography>
      </Box>);
  }
  if (!me) return <LoginCard onSuccess={setMe} />;
  return <AppShell me={me}>{children}</AppShell>;
}
