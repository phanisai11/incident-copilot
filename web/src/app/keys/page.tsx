"use client";
import { useCallback, useEffect, useState } from "react";
import {
  Box, Card, CardContent, TextField, Button, MenuItem, Select,
  FormControl, InputLabel, Typography, Alert, Chip, IconButton,
  Tooltip, Table, TableBody, TableCell, TableContainer, TableHead,
  TableRow, Paper, Dialog, DialogTitle, DialogContent, DialogActions,
  Stack, CircularProgress,
} from "@mui/material";
import { ContentCopyOutlined, DeleteOutlineOutlined,
  VpnKeyOutlined, AddOutlined } from "@mui/icons-material";
import AuthGate from "@/components/AuthGate";
import { api, setKey } from "@/lib/api";
import type { ApiKey } from "@/lib/types";

const ROLE_COLOR: Record<string, "error" | "warning" | "info"> = {
  admin: "error", operator: "warning", viewer: "info",
};

function Keys() {
  const [keys, setKeys] = useState<ApiKey[]>([]);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ user_name: "", role: "viewer",
    label: "" });
  const [created, setCreated] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const load = useCallback(() => {
    api.keys().then(setKeys).catch((e) => setErr(String(e)));
  }, []);
  useEffect(() => { load(); }, [load]);

  async function submit() {
    setBusy(true); setErr("");
    try {
      const r = await api.createKey(form);
      setCreated(r.api_key);
      setForm({ user_name: "", role: "viewer", label: "" });
      setOpen(false);
      load();
    } catch (ex) { setErr(String(ex)); }
    finally { setBusy(false); }
  }

  async function revoke(id: number) {
    try { await api.revokeKey(id); load(); }
    catch (e) { setErr(String(e)); }
  }

  return (
    <Box sx={{ maxWidth: 860, display: "flex", flexDirection: "column",
      gap: 2 }}>
      <Box sx={{ display: "flex", alignItems: "center",
        justifyContent: "space-between" }}>
        <Box>
          <Typography variant="h5">API keys</Typography>
          <Typography variant="body2" color="text.secondary">
            Issue and revoke access credentials — plaintext is shown
            once at creation</Typography>
        </Box>
        <Button variant="contained" startIcon={<AddOutlined />}
          onClick={() => setOpen(true)}>New key</Button>
      </Box>

      {err && <Alert severity="error" onClose={() => setErr("")}>
        {err}</Alert>}

      {created && (
        <Alert severity="success"
          action={
            <Stack direction="row" spacing={1}>
              <Button size="small" startIcon={<ContentCopyOutlined
                sx={{ fontSize: 14 }} />}
                onClick={() => navigator.clipboard.writeText(created)}>
                Copy</Button>
              <Button size="small" onClick={() => {
                setKey(created); location.href = "/";
              }}>Use key</Button>
            </Stack>}>
          <Box component="span" sx={{ fontFamily: "monospace",
            fontSize: 12, wordBreak: "break-all" }}>{created}</Box>
          <Typography variant="caption" sx={{ display: "block",
            mt: 0.5 }}>Store it now — it won't be shown again.</Typography>
        </Alert>)}

      <Paper variant="outlined" sx={{ overflow: "hidden" }}>
        <TableContainer>
          <Table size="small">
            <TableHead>
              <TableRow>
                <TableCell>Prefix</TableCell>
                <TableCell>User</TableCell>
                <TableCell>Role</TableCell>
                <TableCell>Label</TableCell>
                <TableCell>Status</TableCell>
                <TableCell>Created</TableCell>
                <TableCell align="right">Actions</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {keys.map((k) => (
                <TableRow key={k.id} hover>
                  <TableCell sx={{ fontFamily: "monospace",
                    fontSize: 12 }}>{k.key_prefix}…</TableCell>
                  <TableCell sx={{ fontWeight: 600 }}>{k.user}</TableCell>
                  <TableCell><Chip size="small"
                    color={ROLE_COLOR[k.role] ?? "default"}
                    label={k.role} variant="outlined" /></TableCell>
                  <TableCell sx={{ color: "text.secondary",
                    fontSize: 12.5 }}>{k.label || "—"}</TableCell>
                  <TableCell>
                    <Chip size="small"
                      label={k.revoked ? "revoked" : "active"}
                      color={k.revoked ? "default" : "success"}
                      variant={k.revoked ? "outlined" : "filled"}
                      sx={{ fontSize: 11 }} /></TableCell>
                  <TableCell sx={{ fontSize: 12, color: "text.secondary",
                    whiteSpace: "nowrap" }}>
                    {new Date(k.created_at * 1000)
                      .toLocaleDateString("en-GB")}</TableCell>
                  <TableCell align="right">
                    {!k.revoked && (
                      <Tooltip title="Revoke">
                        <IconButton size="small" color="error"
                          onClick={() => revoke(k.id)}>
                          <DeleteOutlineOutlined sx={{ fontSize: 17 }} />
                        </IconButton>
                      </Tooltip>)}
                  </TableCell>
                </TableRow>))}
              {keys.length === 0 && (
                <TableRow><TableCell colSpan={7} align="center"
                  sx={{ py: 6, color: "text.secondary" }}>
                  <VpnKeyOutlined sx={{ fontSize: 22, display: "block",
                    mx: "auto", mb: 1, opacity: 0.5 }} />
                  No keys yet</TableCell></TableRow>)}
            </TableBody>
          </Table>
        </TableContainer>
      </Paper>

      <Dialog open={open} onClose={() => setOpen(false)}
        maxWidth="xs" fullWidth>
        <DialogTitle sx={{ fontSize: 16 }}>Issue API key</DialogTitle>
        <DialogContent sx={{ display: "flex", flexDirection: "column",
          gap: 2, pt: "8px !important" }}>
          <TextField size="small" label="User name" required
            value={form.user_name}
            onChange={(e) => setForm({ ...form,
              user_name: e.target.value })} />
          <FormControl size="small" fullWidth>
            <InputLabel>Role</InputLabel>
            <Select value={form.role} label="Role"
              onChange={(e) => setForm({ ...form, role: e.target.value })}>
              <MenuItem value="viewer">viewer — read only</MenuItem>
              <MenuItem value="operator">operator — run + comment</MenuItem>
              <MenuItem value="admin">admin — keys + audit</MenuItem>
            </Select>
          </FormControl>
          <TextField size="small" label="Label (optional)"
            placeholder="e.g. oncall-laptop"
            value={form.label}
            onChange={(e) => setForm({ ...form, label: e.target.value })} />
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2.5 }}>
          <Button onClick={() => setOpen(false)}>Cancel</Button>
          <Button variant="contained" onClick={submit}
            disabled={busy || !form.user_name.trim()}>
            {busy ? <CircularProgress size={16} /> : "Create key"}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>);
}

export default function Page() {
  return <AuthGate><Keys /></AuthGate>;
}
