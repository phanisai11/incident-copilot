"use client";
import { useEffect, useState } from "react";
import { api, getKey, setKey } from "@/lib/api";
import type { Me } from "@/lib/types";

export default function AuthGate({ children }: { children: React.ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const [key, setKeyInput] = useState("");
  const [error, setError] = useState("");
  const [checking, setChecking] = useState(true);

  async function validate(k: string) {
    setKey(k);
    try {
      setMe(await api.me());
      setError("");
    } catch {
      setMe(null);
      setError("invalid API key");
    } finally {
      setChecking(false);
    }
  }

  useEffect(() => {
    const k = getKey();
    if (k) validate(k); else setChecking(false);
    const onUnauth = () => { setMe(null); setChecking(false); };
    window.addEventListener("icp:unauthorized", onUnauth);
    return () => window.removeEventListener("icp:unauthorized", onUnauth);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (checking) return <div className="p-10 text-zinc-500">loading…</div>;
  if (!me) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-zinc-950">
        <form className="w-96 bg-zinc-900 border border-zinc-800 rounded-xl p-8 space-y-4"
          onSubmit={(e) => { e.preventDefault(); validate(key); }}>
          <h1 className="text-xl font-semibold text-zinc-100">
            incident-copilot</h1>
          <p className="text-sm text-zinc-500">
            Enter your API key to continue</p>
          <input value={key} onChange={(e) => setKeyInput(e.target.value)}
            type="password" placeholder="icp_…"
            className="w-full bg-zinc-800 border border-zinc-700 rounded-lg px-3 py-2 text-sm text-zinc-100 focus:outline-none focus:border-indigo-500" />
          {error && <p className="text-sm text-red-400">{error}</p>}
          <button className="w-full bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg py-2 text-sm font-medium">
            Sign in</button>
        </form>
      </div>
    );
  }
  return (
    <div>
      <header className="border-b border-zinc-800 bg-zinc-900/60 backdrop-blur sticky top-0 z-10">
        <div className="max-w-6xl mx-auto px-6 h-14 flex items-center justify-between">
          <a href="/" className="font-semibold text-zinc-100">
            incident-copilot</a>
          <nav className="flex items-center gap-4 text-sm">
            <a href="/" className="text-zinc-400 hover:text-zinc-100">Incidents</a>
            {me.role === "admin" &&
              <a href="/keys" className="text-zinc-400 hover:text-zinc-100">API Keys</a>}
            <span className="text-zinc-500">{me.user} · {me.role}</span>
            <button onClick={() => { localStorage.removeItem("icp_api_key"); location.reload(); }}
              className="text-zinc-500 hover:text-zinc-300">sign out</button>
          </nav>
        </div>
      </header>
      <main className="max-w-6xl mx-auto px-6 py-8">{children}</main>
    </div>
  );
}
