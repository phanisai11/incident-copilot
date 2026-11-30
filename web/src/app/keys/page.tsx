"use client";
import { useCallback, useEffect, useState } from "react";
import AuthGate from "@/components/AuthGate";
import StatusBadge from "@/components/StatusBadge";
import { api, setKey } from "@/lib/api";
import type { ApiKey } from "@/lib/types";

function Keys() {
  const [keys, setKeys] = useState<ApiKey[]>([]);
  const [form, setForm] = useState({ user_name: "", role: "viewer", label: "" });
  const [created, setCreated] = useState("");
  const [err, setErr] = useState("");

  const load = useCallback(() => {
    api.keys().then(setKeys).catch((e) => setErr(String(e)));
  }, []);
  useEffect(() => { load(); }, [load]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    try {
      const r = await api.createKey(form);
      setCreated(r.api_key); setForm({ user_name: "", role: "viewer", label: "" });
      load();
    } catch (ex) { setErr(String(ex)); }
  }

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-zinc-100">API Keys</h1>
        <p className="text-sm text-zinc-500 mt-1">Issue and revoke access credentials</p>
      </div>
      {created && (
        <div className="bg-emerald-500/5 border border-emerald-500/30 rounded-2xl p-5">
          <p className="text-sm text-emerald-300">Key created — copy now, it won't be shown again:</p>
          <code className="block mt-2 text-emerald-200 break-all">{created}</code>
          <button onClick={() => { setKey(created); location.href = "/"; }}
            className="mt-2 text-xs bg-emerald-700 hover:bg-emerald-600 text-white px-3 py-1 rounded">
            use this key</button>
        </div>)}
      <form onSubmit={submit} className="bg-zinc-900/70 border border-zinc-800/80 rounded-2xl p-5 flex gap-3 items-end">
        <div className="flex-1">
          <label className="text-xs text-zinc-500">User</label>
          <input required value={form.user_name}
            onChange={(e) => setForm({ ...form, user_name: e.target.value })}
            className="w-full mt-1 bg-zinc-950 border border-zinc-800 rounded-xl px-3.5 py-2.5 text-sm text-zinc-100 focus:outline-none focus:border-indigo-500 transition" />
        </div>
        <div>
          <label className="text-xs text-zinc-500">Role</label>
          <select value={form.role}
            onChange={(e) => setForm({ ...form, role: e.target.value })}
            className="mt-1 bg-zinc-950 border border-zinc-800 rounded-xl px-3.5 py-2.5 text-sm text-zinc-100 focus:outline-none focus:border-indigo-500 transition">
            {["viewer", "operator", "admin"].map((r) => <option key={r}>{r}</option>)}
          </select>
        </div>
        <div className="flex-1">
          <label className="text-xs text-zinc-500">Label</label>
          <input value={form.label}
            onChange={(e) => setForm({ ...form, label: e.target.value })}
            className="w-full mt-1 bg-zinc-950 border border-zinc-800 rounded-xl px-3.5 py-2.5 text-sm text-zinc-100 focus:outline-none focus:border-indigo-500 transition" />
        </div>
        <button className="bg-indigo-600 hover:bg-indigo-500 text-white text-sm px-4 py-2 rounded-lg">Create</button>
      </form>
      {err && <p className="text-red-400 text-sm">{err}</p>}
      <div className="bg-zinc-900 border border-zinc-800 rounded-xl overflow-hidden">
        <table className="w-full text-sm">
          <thead className="text-zinc-500 text-xs uppercase border-b border-zinc-800">
            <tr><th className="text-left px-4 py-3">User</th>
              <th className="text-left px-4 py-3">Role</th>
              <th className="text-left px-4 py-3">Key</th>
              <th className="text-left px-4 py-3">Label</th>
              <th className="text-left px-4 py-3">Status</th>
              <th className="px-4 py-3"></th></tr>
          </thead>
          <tbody>
            {keys.map((k) => (
              <tr key={k.id} className="border-b border-zinc-800/60">
                <td className="px-4 py-3 text-zinc-200">{k.user}</td>
                <td className="px-4 py-3"><StatusBadge value={k.role} /></td>
                <td className="px-4 py-3 font-mono text-zinc-500">{k.key_prefix}…</td>
                <td className="px-4 py-3 text-zinc-400">{k.label}</td>
                <td className="px-4 py-3">{k.revoked ? <StatusBadge value="FAIL" /> : <StatusBadge value="PASS" />}</td>
                <td className="px-4 py-3 text-right">
                  {!k.revoked &&
                    <button onClick={async () => { await api.revokeKey(k.id); load(); }}
                      className="text-xs text-red-400 hover:text-red-300">revoke</button>}
                </td>
              </tr>))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default function Page() {
  return <AuthGate><Keys /></AuthGate>;
}
