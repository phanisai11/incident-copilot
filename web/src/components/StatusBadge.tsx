const COLORS: Record<string, string> = {
  new: "bg-zinc-700/60 text-zinc-300 border-zinc-700",
  triaged: "bg-sky-500/10 text-sky-300 border-sky-500/30",
  investigating: "bg-amber-500/10 text-amber-300 border-amber-500/30",
  resolved: "bg-emerald-500/10 text-emerald-300 border-emerald-500/30",
  escalated: "bg-red-500/10 text-red-300 border-red-500/30",
  completed: "bg-emerald-500/10 text-emerald-300 border-emerald-500/30",
  failed: "bg-red-500/10 text-red-300 border-red-500/30",
  blocked: "bg-orange-500/10 text-orange-300 border-orange-500/30",
  running: "bg-sky-500/10 text-sky-300 border-sky-500/30",
  queued: "bg-zinc-700/60 text-zinc-400 border-zinc-700",
  PASS: "bg-emerald-500/10 text-emerald-300 border-emerald-500/30",
  PASS_WITH_WARNINGS: "bg-amber-500/10 text-amber-300 border-amber-500/30",
  FAIL: "bg-red-500/10 text-red-300 border-red-500/30",
  APPROVE: "bg-emerald-500/10 text-emerald-300 border-emerald-500/30",
  REQUEST_CHANGES: "bg-amber-500/10 text-amber-300 border-amber-500/30",
  ESCALATE: "bg-red-500/10 text-red-300 border-red-500/30",
  NO_CHANGE: "bg-zinc-700/60 text-zinc-300 border-zinc-700",
  IMPROVED: "bg-emerald-500/10 text-emerald-300 border-emerald-500/30",
  REGRESSED: "bg-red-500/10 text-red-300 border-red-500/30",
  MIXED: "bg-amber-500/10 text-amber-300 border-amber-500/30",
};
export default function StatusBadge({ value }: { value: string }) {
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md
      text-[11px] font-semibold border ${COLORS[value] ??
      "bg-zinc-700/60 text-zinc-300 border-zinc-700"}`}>
      {value}</span>);
}
