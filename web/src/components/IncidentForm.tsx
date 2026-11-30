"use client";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";

export default function IncidentForm({ onCreated }: {
  onCreated: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ title: "", service: "",
    severity: "SEV-3", description: "" });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setErr("");
    try {
      await api.createIncident(form);
      setOpen(false);
      setForm({ title: "", service: "", severity: "SEV-3", description: "" });
      onCreated();
    } catch (ex) { setErr(String(ex)); }
    finally { setBusy(false); }
  }

  if (!open) return (
    <button onClick={() => setOpen(true)}
      className="bg-gradient-to-r from-indigo-600 to-sky-600
        hover:from-indigo-500 hover:to-sky-500 text-white text-sm
        font-semibold px-4 py-2.5 rounded-xl shadow-lg
        shadow-indigo-600/20 transition">
      + New incident</button>);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center
      bg-black/60 backdrop-blur-sm" onClick={() => setOpen(false)}>
      <form onSubmit={submit} onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg bg-zinc-900 border border-zinc-800
          rounded-2xl p-6 space-y-4 shadow-2xl slide-in">
        <div className="flex items-center justify-between">
          <h3 className="font-semibold text-zinc-100">Declare incident</h3>
          <button type="button" onClick={() => setOpen(false)}
            className="text-zinc-500 hover:text-zinc-300 text-lg
              leading-none">×</button>
        </div>
        <div className="space-y-1.5">
          <label className="text-xs font-medium text-zinc-400 uppercase
            tracking-wider">Title</label>
          <input required placeholder="payment-api 502s"
            value={form.title}
            onChange={(e) => setForm({ ...form, title: e.target.value })}
            className="w-full bg-zinc-950 border border-zinc-800
              rounded-xl px-4 py-2.5 text-sm text-zinc-100
              placeholder-zinc-600 focus:outline-none
              focus:border-indigo-500 focus:ring-2
              focus:ring-indigo-500/20 transition" />
        </div>
        <div className="flex gap-3">
          <div className="flex-1 space-y-1.5">
            <label className="text-xs font-medium text-zinc-400 uppercase
              tracking-wider">Service</label>
            <input required placeholder="payment-api"
              value={form.service}
              onChange={(e) => setForm({ ...form, service: e.target.value })}
              className="w-full bg-zinc-950 border border-zinc-800
                rounded-xl px-4 py-2.5 text-sm text-zinc-100
                placeholder-zinc-600 focus:outline-none
                focus:border-indigo-500 focus:ring-2
                focus:ring-indigo-500/20 transition" />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-zinc-400 uppercase
              tracking-wider">Severity</label>
            <select value={form.severity}
              onChange={(e) => setForm({ ...form, severity: e.target.value })}
              className="bg-zinc-950 border border-zinc-800 rounded-xl
                px-4 py-2.5 text-sm text-zinc-100 focus:outline-none
                focus:border-indigo-500">
              {(["SEV-1", "SEV-2", "SEV-3", "SEV-4"] as const).map((s) =>
                <option key={s}>{s}</option>)}
            </select>
          </div>
        </div>
        <div className="space-y-1.5">
          <label className="text-xs font-medium text-zinc-400 uppercase
            tracking-wider">Description</label>
          <textarea placeholder="what are you seeing?" rows={3}
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
            className="w-full bg-zinc-950 border border-zinc-800
              rounded-xl px-4 py-2.5 text-sm text-zinc-100
              placeholder-zinc-600 focus:outline-none
              focus:border-indigo-500 focus:ring-2
              focus:ring-indigo-500/20 transition resize-none" />
        </div>
        {err && <p className="text-sm text-red-400">{err}</p>}
        <div className="flex gap-2 pt-1">
          <button disabled={busy}
            className="flex-1 bg-gradient-to-r from-indigo-600 to-sky-600
              hover:from-indigo-500 hover:to-sky-500 disabled:opacity-50
              text-white text-sm font-semibold px-4 py-2.5 rounded-xl
              transition">
            {busy ? "creating…" : "Create & investigate"}</button>
          <button type="button" onClick={() => setOpen(false)}
            className="text-sm text-zinc-400 hover:text-zinc-200 px-4
              py-2.5 transition">cancel</button>
        </div>
      </form>
    </div>);
}
