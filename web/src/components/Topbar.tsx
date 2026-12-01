"use client";
import { usePathname } from "next/navigation";
import { AppBar, Toolbar, Box, Typography, Chip, Tooltip,
  IconButton, Badge } from "@mui/material";
import { NotificationsNoneOutlined, RefreshOutlined,
  GraphicEqOutlined } from "@mui/icons-material";
import { DRAWER_WIDTH } from "./Sidebar";

const TITLES: [RegExp, string][] = [
  [/^\/telemetry/, "Live telemetry"],
  [/^\/incidents\/[^/]+/, "Incident detail"],
  [/^\/incidents/, "All incidents"],
  [/^\/audit/, "Audit trail"],
  [/^\/keys/, "API keys"],
  [/^\/$/, "Mission control"],
];

export default function Topbar({ onRefresh, refreshing, live }: {
  onRefresh?: () => void; refreshing?: boolean; live?: boolean;
}) {
  const pathname = usePathname();
  const title = TITLES.find(([re]) => re.test(pathname))?.[1] ?? "";

  return (
    <AppBar position="fixed" elevation={0}
      sx={{
        left: DRAWER_WIDTH, right: 0, height: 56,
        bgcolor: "rgba(13,17,25,0.85)",
        backdropFilter: "blur(12px)",
        borderBottom: "1px solid rgba(148,163,184,0.12)",
      }}>
      <Toolbar sx={{ minHeight: "56px !important", px: 3, gap: 2 }}>
        <Typography sx={{ fontWeight: 700, fontSize: 15,
          letterSpacing: -0.2 }}>{title}</Typography>
        <Box sx={{ flex: 1 }} />
        {live !== undefined && (
          <Chip size="small" icon={
            <Box sx={{ width: 7, height: 7, borderRadius: "50%",
              bgcolor: live ? "#34D399" : "#64748B",
              animation: live ? "pulse 1.6s infinite" : "none" }} />}
          label={live ? "streaming" : "offline"}
          sx={{ fontSize: 11, height: 22,
            color: live ? "#34D399" : "text.secondary",
            borderColor: live ? "rgba(52,211,153,0.4)" : "divider",
            bgcolor: live ? "rgba(52,211,153,0.08)" : "transparent" }} />)}
        {onRefresh && (
          <Tooltip title="Refresh">
            <IconButton size="small" onClick={onRefresh}
              disabled={refreshing}
              sx={{ color: "text.secondary" }}>
              <RefreshOutlined sx={{ fontSize: 18,
                animation: refreshing ? "spin 1s linear infinite" : "none" }} />
            </IconButton>
          </Tooltip>)}
        <Tooltip title="Synthetic load generator">
          <IconButton size="small" component="a" href="/telemetry"
            sx={{ color: "text.secondary" }}>
            <GraphicEqOutlined sx={{ fontSize: 18 }} />
          </IconButton>
        </Tooltip>
        <IconButton size="small" sx={{ color: "text.secondary" }}>
          <Badge badgeContent={0} color="error">
            <NotificationsNoneOutlined sx={{ fontSize: 18 }} />
          </Badge>
        </IconButton>
      </Toolbar>
      <style>{`@keyframes pulse { 0%,100%{opacity:1} 50%{opacity:.3} }
        @keyframes spin { to { transform: rotate(360deg) } }`}</style>
    </AppBar>);
}
