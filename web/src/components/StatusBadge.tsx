const COLORS: Record<string, string> = {
  new: "bg-zinc-700 text-zinc-200", triaged: "bg-sky-900 text-sky-200",
  investigating: "bg-amber-900 text-amber-200",
  resolved: "bg-emerald-900 text-emerald-200",
  escalated: "bg-red-900 text-red-200",
  completed: "bg-emerald-900 text-emerald-200",
  failed: "bg-red-900 text-red-200", blocked: "bg-orange-900 text-orange-200",
  running: "bg-sky-900 text-sky-200", queued: "bg-zinc-700 text-zinc-300",
  PASS: "bg-emerald-900 text-emerald-200",
  PASS_WITH_WARNINGS: "bg-amber-900 text-amber-200",
  FAIL: "bg-red-900 text-red-200",
};
export default function StatusBadge({ value }: { value: string }) {
  return (
    <span className={`inline-block px-2 py-0.5 rounded text-xs font-medium ${COLORS[value] ?? "bg-zinc-700 text-zinc-300"}`}>
      {value}</span>);
}
