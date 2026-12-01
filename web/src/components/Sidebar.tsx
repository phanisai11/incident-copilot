"use client";
import { usePathname, useRouter } from "next/navigation";
import {
  Box, List, ListItemButton, ListItemIcon, ListItemText,
  Typography, Divider, Tooltip,
} from "@mui/material";
import {
  SpaceDashboardOutlined, ReportProblemOutlined,
  TimelineOutlined, VpnKeyOutlined, LogoutOutlined,
  GraphicEqOutlined,
} from "@mui/icons-material";
import type { Me } from "@/lib/types";

const NAV = [
  { section: "OVERVIEW", items: [
    { label: "Mission control", icon: <SpaceDashboardOutlined />,
      to: "/" },
    { label: "Live telemetry", icon: <GraphicEqOutlined />,
      to: "/telemetry" },
  ]},
  { section: "INCIDENTS", items: [
    { label: "All incidents", icon: <ReportProblemOutlined />,
      to: "/incidents" },
    { label: "Audit trail", icon: <TimelineOutlined />,
      to: "/audit", roles: ["admin", "operator"] },
  ]},
  { section: "ADMIN", items: [
    { label: "API keys", icon: <VpnKeyOutlined />,
      to: "/keys", roles: ["admin"] },
  ]},
];

export const DRAWER_WIDTH = 232;

export default function Sidebar({ me }: { me: Me }) {
  const pathname = usePathname();
  const router = useRouter();

  const visible = NAV.map((g) => ({
    ...g,
    items: g.items.filter((i) =>
      !i.roles || i.roles.includes(me.role)),
  })).filter((g) => g.items.length);

  return (
    <Box sx={{
      width: DRAWER_WIDTH, flexShrink: 0,
      borderRight: "1px solid rgba(148,163,184,0.12)",
      bgcolor: "#0D1119", height: "100vh",
      position: "fixed", left: 0, top: 0, display: "flex",
      flexDirection: "column", zIndex: 30,
    }}>
      <Box sx={{ display: "flex", alignItems: "center", gap: 1.5,
        px: 2.5, height: 60, borderBottom:
          "1px solid rgba(148,163,184,0.10)" }}>
        <Box sx={{
          width: 30, height: 30, borderRadius: "8px",
          background: "linear-gradient(135deg,#38BDF8,#818CF8)",
          display: "flex", alignItems: "center", justifyContent: "center",
          boxShadow: "0 2px 10px rgba(56,189,248,0.35)",
        }}>
          <GraphicEqOutlined sx={{ color: "#04121F", fontSize: 17 }} />
        </Box>
        <Box>
          <Typography sx={{ fontWeight: 700, fontSize: 14,
            letterSpacing: -0.2, lineHeight: 1.1 }}>
            incident-copilot</Typography>
          <Typography sx={{ fontSize: 10, color: "text.secondary",
            letterSpacing: 0.4, textTransform: "uppercase" }}>
            agent console</Typography>
        </Box>
      </Box>

      <Box sx={{ flex: 1, overflowY: "auto", py: 1.5, px: 1.5 }}>
        {visible.map((g) => (
          <Box key={g.section} sx={{ mb: 1.5 }}>
            <Typography sx={{ px: 1.5, pb: 0.5, fontSize: 10,
              fontWeight: 700, letterSpacing: 1,
              color: "text.secondary", textTransform: "uppercase" }}>
              {g.section}</Typography>
            <List dense disablePadding>
              {g.items.map((i) => {
                const active = pathname === i.to ||
                  (i.to !== "/" && pathname.startsWith(i.to));
                return (
                  <ListItemButton key={i.label} selected={active}
                    onClick={() => router.push(i.to!)}
                    sx={{
                      borderRadius: 1.5, mb: 0.25, py: 0.75,
                      "&.Mui-selected": {
                        bgcolor: "rgba(56,189,248,0.12)",
                        color: "#7DD3FC",
                        "& .MuiListItemIcon-root": { color: "#7DD3FC" },
                        "&:hover": { bgcolor: "rgba(56,189,248,0.16)" },
                      },
                      "&:hover": { bgcolor: "rgba(148,163,184,0.07)" },
                    }}>
                    <ListItemIcon sx={{ minWidth: 34, color:
                      "text.secondary" }}>{i.icon}</ListItemIcon>
                    <ListItemText primary={i.label}
                      slotProps={{ primary: { sx: { fontSize: 13,
                        fontWeight: active ? 600 : 500 } } }} />
                  </ListItemButton>);
              })}
            </List>
          </Box>))}
      </Box>

      <Divider sx={{ borderColor: "rgba(148,163,184,0.10)" }} />
      <Box sx={{ p: 1.5 }}>
        <Box sx={{ display: "flex", alignItems: "center", gap: 1.25,
          px: 1, py: 1 }}>
          <Box sx={{
            width: 28, height: 28, borderRadius: "50%",
            bgcolor: "rgba(56,189,248,0.15)", color: "#7DD3FC",
            display: "flex", alignItems: "center", justifyContent:
              "center", fontSize: 12, fontWeight: 700,
          }}>
            {me.user.slice(0, 1).toUpperCase()}
          </Box>
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Typography sx={{ fontSize: 12.5, fontWeight: 600,
              overflow: "hidden", textOverflow: "ellipsis",
              whiteSpace: "nowrap" }}>{me.user}</Typography>
            <Typography sx={{ fontSize: 10.5, color: "text.secondary",
              textTransform: "uppercase", letterSpacing: 0.5 }}>
              {me.role}</Typography>
          </Box>
          <Tooltip title="Sign out">
            <LogoutOutlined sx={{ fontSize: 17, color: "text.secondary",
              cursor: "pointer",
              "&:hover": { color: "#F87171" } }}
              onClick={() => {
                localStorage.removeItem("icp_api_key");
                location.reload();
              }} />
          </Tooltip>
        </Box>
      </Box>
    </Box>);
}
