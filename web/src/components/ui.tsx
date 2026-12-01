"use client";
import { Card, CardContent, Chip, Typography, Box,
  type ChipProps } from "@mui/material";

const MAP: Record<string, { label: string; color: ChipProps["color"];
  variant?: "filled" | "outlined" }> = {
  new: { label: "new", color: "default", variant: "outlined" },
  triaged: { label: "triaged", color: "info", variant: "outlined" },
  investigating: { label: "investigating", color: "warning",
    variant: "outlined" },
  resolved: { label: "resolved", color: "success", variant: "outlined" },
  escalated: { label: "escalated", color: "error" },
  completed: { label: "completed", color: "success", variant: "outlined" },
  failed: { label: "failed", color: "error" },
  blocked: { label: "blocked", color: "warning", variant: "outlined" },
  running: { label: "running", color: "info", variant: "outlined" },
  queued: { label: "queued", color: "default", variant: "outlined" },
  PASS: { label: "PASS", color: "success", variant: "outlined" },
  PASS_WITH_WARNINGS: { label: "WARN", color: "warning",
    variant: "outlined" },
  FAIL: { label: "FAIL", color: "error" },
  APPROVE: { label: "APPROVE", color: "success", variant: "outlined" },
  REQUEST_CHANGES: { label: "CHANGES", color: "warning",
    variant: "outlined" },
  ESCALATE: { label: "ESCALATE", color: "error" },
  NO_CHANGE: { label: "no change", color: "default",
    variant: "outlined" },
  IMPROVED: { label: "improved", color: "success", variant: "outlined" },
  REGRESSED: { label: "regressed", color: "error" },
  MIXED: { label: "mixed", color: "warning", variant: "outlined" },
};

export function StatusChip({ value }: { value: string }) {
  const m = MAP[value] ?? { label: value, color: "default" as const,
    variant: "outlined" as const };
  return (
    <Chip size="small" label={m.label} color={m.color}
      variant={m.variant} />);
}

export const SEV_COLOR: Record<string, string> = {
  "SEV-1": "#F87171", "SEV-2": "#FB923C",
  "SEV-3": "#FBBF24", "SEV-4": "#94A3B8",
};

export function SevChip({ sev }: { sev: string }) {
  return (
    <Chip size="small" label={sev}
      sx={{
        fontFamily: "monospace", fontWeight: 700, fontSize: 11,
        color: SEV_COLOR[sev] ?? "#94A3B8",
        borderColor: `${SEV_COLOR[sev] ?? "#94A3B8"}55`,
        bgcolor: `${SEV_COLOR[sev] ?? "#94A3B8"}14`,
      }} variant="outlined" />);
}

export function KpiCard({ icon, label, value, sub, accent, onClick }: {
  icon?: React.ReactNode; label: string;
  value: string | number; sub?: string; accent?: string;
  onClick?: () => void;
}) {
  return (
    <Card onClick={onClick}
      sx={{ cursor: onClick ? "pointer" : "default",
        transition: "border-color .15s, transform .15s",
        "&:hover": onClick ? { borderColor: "rgba(56,189,248,0.4)",
          transform: "translateY(-1px)" } : {},
        height: "100%" }}>
      <CardContent sx={{ display: "flex", alignItems: "flex-start",
        justifyContent: "space-between", p: "16px !important" }}>
        <Box>
          <Typography variant="caption" color="text.secondary"
            sx={{ textTransform: "uppercase", letterSpacing: 0.8 }}>
            {label}</Typography>
          <Typography sx={{
            fontSize: 30, fontWeight: 700, lineHeight: 1.15, mt: 0.5,
            color: accent ?? "text.primary",
          }}>{value}</Typography>
          {sub && <Typography variant="caption"
            color="text.secondary" sx={{ mt: 0.25, display: "block" }}>
            {sub}</Typography>}
        </Box>
        {icon && <Box sx={{ color: accent ?? "#38BDF8",
          opacity: 0.9, mt: 0.5, display: "flex" }}>{icon}</Box>}
      </CardContent>
    </Card>);
}

export function SectionCard({ title, action, children, height }: {
  title?: string; action?: React.ReactNode;
  children: React.ReactNode; height?: number | string;
}) {
  return (
    <Card sx={{ height: height ?? "100%", display: "flex",
      flexDirection: "column" }}>
      {title && (
        <Box sx={{ display: "flex", alignItems: "center",
          justifyContent: "space-between", px: 2, pt: 1.75, pb: 1 }}>
          <Typography variant="subtitle2" sx={{ fontWeight: 700,
            fontSize: 13 }}>{title}</Typography>
          {action}
        </Box>)}
      <CardContent sx={{ flex: 1, p: title ? "0 16px 14px" : 2,
        "&:last-child": { pb: title ? 1.75 : 2 } }}>
        {children}
      </CardContent>
    </Card>);
}
