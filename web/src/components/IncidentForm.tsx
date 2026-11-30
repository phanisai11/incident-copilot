"use client";
import { useState } from "react";
import { api } from "@/lib/api";

export default function IncidentForm({ onCreated }: {
  onCreated: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ title: "", service: "",
    severity: "SEV-3", description: "" });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setErr("");
    try {
      await api.createIncident(form);
      setOpen(false); setForm({ title: "", service: "",
        severity: "SEV-3", description: "" });
      onCreated();
    } catch (ex) { setErr(String(ex)); }
    finally { setBusy(false); }
  }

  if (!open) return (
    <button onClick={() => setOpen(true)}
      className="bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-medium px-4 py-2 rounded-lg">
      + New incident</button>);

  return (
    <form onSubmit={submit}
      className="bg-zinc-900 border border-zinc-800 rounded-xl p-5 space-y-3 w-full max-w-lg">
      <h3 className="font-medium text-zinc-100">Declare incident</h3>
      <input required placeholder="Title (e.g. payment-api 502s)"
        value={form.title}
        onChange={(e) => setForm({ ...form, title: e.target.value })}
        className="w-full bg-zinc-800 border border-zinc-700 rounded-lg px-3 py-2 text-sm" />
      <div className="flex gap-3">
        <input required placeholder="Service"
          value={form.service}
          onChange={(e) => setForm({ ...form, service: e.target.value })}
          className="flex-1 bg-zinc-800 border border-zinc-700 rounded-lg px-3 py-2 text-sm" />
        <select value={form.severity}
          onChange={(e) => setForm({ ...form, severity: e.target.value })}
          className="bg-zinc-800 border border-zinc-700 rounded-lg px-3 py-2 text-sm">
          {["SEV-1", "SEV-2", "SEV-3", "SEV-4"].map((s) =>
            <option key={s}>{s}</option>)}
        </select>
      </div>
      <textarea placeholder="Description" rows={2}
        value={form.description}
        onChange={(e) => setForm({ ...form, description: e.target.value })}
        className="w-full bg-zinc-800 border border-zinc-700 rounded-lg px-3 py-2 text-sm" />
      {err && <p className="text-sm text-red-400">{err}</p>}
      <div className="flex gap-2">
        <button disabled={busy}
          className="bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-sm px-4 py-2 rounded-lg">
          {busy ? "creating…" : "Create & investigate"}</button>
        <button type="button" onClick={() => setOpen(false)}
          className="text-sm text-zinc-400 px-3 py-2">cancel</button>
      </div>
    </form>
  );
}
