"use client";
import { useCallback, useEffect, useState } from "react";
import { Box, Button, TextField, Typography, Avatar,
  CircularProgress } from "@mui/material";
import { SendOutlined } from "@mui/icons-material";
import { api } from "@/lib/api";
import type { Comment } from "@/lib/types";

export default function Comments({ incidentId }: { incidentId: string }) {
  const [comments, setComments] = useState<Comment[]>([]);
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const load = useCallback(() => {
    api.comments(incidentId)
      .then((r) => setComments(r.comments))
      .catch(() => {});
  }, [incidentId]);

  useEffect(load, [load]);

  const submit = async () => {
    if (!body.trim() || busy) return;
    setBusy(true); setErr("");
    try {
      await api.addComment(incidentId, body.trim());
      setBody("");
      load();
    } catch (e) { setErr(String(e)); }
    finally { setBusy(false); }
  };

  return (
    <Box sx={{
      bgcolor: "#131824", border: "1px solid rgba(148,163,184,0.14)",
      borderRadius: "10px", p: 2,
    }}>
      <Box sx={{ display: "flex", alignItems: "center",
        justifyContent: "space-between", mb: 1.5 }}>
        <Typography variant="subtitle2" sx={{ fontWeight: 700,
          fontSize: 13 }}>Timeline</Typography>
        <Typography variant="caption" color="text.secondary">
          {comments.length} note{comments.length === 1 ? "" : "s"}
        </Typography>
      </Box>
      <Box sx={{ maxHeight: 220, overflowY: "auto", mb: 1.5,
        display: "flex", flexDirection: "column", gap: 1.5 }}>
        {comments.map((c) => (
          <Box key={c.id} sx={{ display: "flex", gap: 1.25 }}>
            <Avatar sx={{ width: 24, height: 24, fontSize: 11,
              fontWeight: 700, bgcolor: "rgba(56,189,248,0.15)",
              color: "#7DD3FC" }}>
              {c.author.slice(0, 1).toUpperCase()}</Avatar>
            <Box sx={{ minWidth: 0 }}>
              <Box sx={{ display: "flex", gap: 1, alignItems: "baseline" }}>
                <Typography variant="caption" sx={{ fontWeight: 700,
                  fontSize: 11.5 }}>{c.author}</Typography>
                <Typography variant="caption" sx={{ fontSize: 10,
                  color: "text.secondary" }}>
                  {new Date(c.created_at * 1000).toLocaleString("en-GB",
                    { hour12: false })}</Typography>
              </Box>
              <Typography variant="body2" sx={{ color: "#B9C0CE",
                fontSize: 12.5 }}>{c.body}</Typography>
            </Box>
          </Box>))}
        {comments.length === 0 && (
          <Typography variant="caption" color="text.secondary">
            No notes yet — coordinate here during the response</Typography>)}
      </Box>
      {err && <Typography variant="caption" color="error"
        sx={{ display: "block", mb: 1 }}>{err}</Typography>}
      <Box sx={{ display: "flex", gap: 1 }}>
        <TextField size="small" fullWidth placeholder="Add a timeline note…"
          value={body}
          onChange={(e) => setBody(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && submit()}
          sx={{ "& .MuiInputBase-root": { fontSize: 12.5,
            bgcolor: "rgba(148,163,184,0.05)" } }} />
        <Button size="small" variant="contained" onClick={submit}
          disabled={busy || !body.trim()}
          endIcon={busy ? <CircularProgress size={12} />
            : <SendOutlined sx={{ fontSize: 14 }} />}
          sx={{ minWidth: 0, px: 1.5 }}>Add</Button>
      </Box>
    </Box>);
}
