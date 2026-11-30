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
    <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 space-y-3">
      <h3 className="text-sm font-medium text-zinc-300">Timeline comments</h3>
      {comments.length === 0 &&
        <p className="text-xs text-zinc-600">no comments yet</p>}
      <div className="space-y-2 max-h-48 overflow-y-auto">
        {comments.map((c) => (
          <div key={c.id} className="text-sm">
            <span className="text-zinc-500 text-xs">{c.author} · </span>
            <span className="text-zinc-400">{c.body}</span>
          </div>))}
      </div>
      {err && <p className="text-xs text-red-400">{err}</p>}
      <div className="flex gap-2">
        <input
          value={body}
          onChange={(e) => setBody(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && submit()}
          placeholder="add a timeline note…"
          className="flex-1 bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-1.5 text-sm text-zinc-200 placeholder-zinc-600 focus:outline-none focus:border-zinc-600"
        />
        <button
          onClick={submit}
          className="px-3 py-1.5 text-sm bg-zinc-800 hover:bg-zinc-700 rounded-lg text-zinc-200">
          Add
        </button>
      </div>
    </div>
  );
}
