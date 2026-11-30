"use client";
import { useEffect, useState } from "react";
import { api, getKey, setKey } from "@/lib/api";
import type { Me } from "@/lib/types";

function Logo() {
  return (
    <div className="flex items-center gap-2.5">
      <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-indigo-500 to-sky-500
        flex items-center justify-center shadow-lg shadow-indigo-500/20">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none"
          stroke="white" strokeWidth="2.2" strokeLinecap="round">
          <path d="M12 3v3M12 18v3M3 12h3M18 12h3" />
          <circle cx="12" cy="12" r="4" />
        </svg>
      </div>
      <div className="leading-tight">
        <div className="font-semibold text-zinc-100 tracking-tight">
          incident-copilot</div>
        <div className="text-[11px] text-zinc-500">agent response console</div>
      </div>
    </div>
  );
}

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
      setError("Invalid API key — check and try again");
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

  if (checking) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="flex items-center gap-3 text-zinc-500 text-sm">
          <span className="w-2 h-2 rounded-full bg-indigo-400 pulse-dot" />
          connecting…
        </div>
      </div>);
  }

  if (!me) {
    return (
      <div className="min-h-screen bg-grid flex items-center justify-center
        relative overflow-hidden">
        <div className="absolute -top-40 left-1/2 -translate-x-1/2 w-[600px]
          h-[300px] bg-indigo-600/10 blur-3xl rounded-full pointer-events-none" />
        <form className="relative w-[400px] bg-zinc-900/80 backdrop-blur
          border border-zinc-800 rounded-2xl p-8 space-y-6 shadow-2xl"
          onSubmit={(e) => { e.preventDefault(); validate(key); }}>
          <div className="flex flex-col items-center gap-4 pt-2">
            <Logo />
            <p className="text-sm text-zinc-500 text-center">
              Sign in with your API key to access the incident console</p>
          </div>
          <div className="space-y-2">
            <label className="text-xs font-medium text-zinc-400 uppercase
              tracking-wider">API key</label>
            <input value={key} onChange={(e) => setKeyInput(e.target.value)}
              type="password" placeholder="icp_…" autoFocus
              className="w-full bg-zinc-950 border border-zinc-800 rounded-xl
                px-4 py-2.5 text-sm text-zinc-100 placeholder-zinc-600
                focus:outline-none focus:border-indigo-500
                focus:ring-2 focus:ring-indigo-500/20 transition" />
            {error && <p className="text-sm text-red-400">{error}</p>}
          </div>
          <button className="w-full bg-gradient-to-r from-indigo-600 to-sky-600
            hover:from-indigo-500 hover:to-sky-500 text-white rounded-xl py-2.5
            text-sm font-semibold shadow-lg shadow-indigo-600/20 transition">
            Sign in
          </button>
          <p className="text-[11px] text-zinc-600 text-center">
            keys are issued by an admin via POST /v1/keys</p>
        </form>
      </div>);
  }

  return (
    <div className="min-h-screen">
      <header className="border-b border-zinc-800/80 bg-zinc-950/80
        backdrop-blur sticky top-0 z-20">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center
          justify-between">
          <div className="flex items-center gap-8">
            <a href="/"><Logo /></a>
            <nav className="flex items-center gap-1 text-sm">
              <a href="/"
                className="px-3 py-1.5 rounded-lg text-zinc-400
                  hover:text-zinc-100 hover:bg-zinc-800/60 transition">
                Incidents</a>
              {me.role === "admin" &&
                <a href="/keys"
                  className="px-3 py-1.5 rounded-lg text-zinc-400
                    hover:text-zinc-100 hover:bg-zinc-800/60 transition">
                  API Keys</a>}
            </nav>
          </div>
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-2 text-xs">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400
                pulse-dot" />
              <span className="text-zinc-500">api connected</span>
            </div>
            <div className="text-right leading-tight">
              <div className="text-sm text-zinc-200 font-medium">{me.user}</div>
              <div className="text-[11px] text-zinc-500 uppercase
                tracking-wider">{me.role}</div>
            </div>
            <button onClick={() => {
              localStorage.removeItem("icp_api_key");
              location.reload();
            }} className="text-xs text-zinc-500 hover:text-zinc-200
              border border-zinc-800 hover:border-zinc-700 rounded-lg
              px-3 py-1.5 transition">
              Sign out</button>
          </div>
        </div>
      </header>
      <main className="max-w-7xl mx-auto px-6 py-8">{children}</main>
    </div>);
}
