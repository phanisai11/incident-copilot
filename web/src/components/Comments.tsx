"use client";
import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api";
import type { Comment } from "@/lib/types";

export default function Comments({ incidentId }: { incidentId: string }) {
  const [comments, setComments] = useState<Comment[]>([]);
  const [body, setBody] = useState("");
  const [err, setErr] = useState("");

  const load = useCallback(() => {
    api.comments(incidentId)
      .then((r) => setComments(r.comments))
      .catch(() => {});
  }, [incidentId]);

  useEffect(load, [load]);

  const submit = async () => {
    if (!body.trim()) return;
    try {
      await api.addComment(incidentId, body.trim());
      setBody("");
      load();
    } catch (e) {
      setErr(String(e));
    }
  };

  return (
    <div className="bg-zinc-900/70 border border-zinc-800/80 rounded-2xl
      p-5 space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-medium text-zinc-300">Timeline</h3>
        <span className="text-xs text-zinc-600">{comments.length}</span>
      </div>
      {comments.length === 0 &&
        <p className="text-xs text-zinc-600">no notes yet</p>}
      <div className="space-y-3 max-h-56 overflow-y-auto scroll-slim
        pr-1">
        {comments.map((c) => (
          <div key={c.id} className="flex gap-3">
            <div className="w-6 h-6 rounded-full bg-zinc-800 border
              border-zinc-700 flex items-center justify-center shrink-0
              mt-0.5">
              <span className="text-[10px] font-semibold text-zinc-400">
                {c.author.slice(0, 1).toUpperCase()}</span>
            </div>
            <div className="min-w-0">
              <div className="flex items-baseline gap-2">
                <span className="text-xs font-medium text-zinc-300">
                  {c.author}</span>
                <span className="text-[10px] text-zinc-600">
                  {new Date(c.created_at * 1000).toLocaleString()}</span>
              </div>
              <p className="text-sm text-zinc-400 mt-0.5">{c.body}</p>
            </div>
          </div>))}
      </div>
      {err && <p className="text-xs text-red-400">{err}</p>}
      <div className="flex gap-2">
        <input
          value={body}
          onChange={(e) => setBody(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && submit()}
          placeholder="Add a timeline note…"
          className="flex-1 bg-zinc-950 border border-zinc-800 rounded-xl
            px-3.5 py-2 text-sm text-zinc-200 placeholder-zinc-600
            focus:outline-none focus:border-indigo-500
            focus:ring-2 focus:ring-indigo-500/20 transition" />
        <button onClick={submit}
          className="px-4 py-2 text-sm font-medium bg-zinc-800
            hover:bg-zinc-700 border border-zinc-700/60 rounded-xl
            text-zinc-200 transition">
          Add</button>
      </div>
    </div>);
}
