"use client";
import { Box } from "@mui/material";
import Sidebar, { DRAWER_WIDTH } from "./Sidebar";
import Topbar from "./Topbar";
import type { Me } from "@/lib/types";

export default function AppShell({ me, children, onRefresh,
  refreshing, live }: {
  me: Me;
  children: React.ReactNode;
  onRefresh?: () => void;
  refreshing?: boolean;
  live?: boolean;
}) {
  return (
    <Box sx={{ display: "flex", minHeight: "100vh" }}>
      <Sidebar me={me} />
      <Topbar onRefresh={onRefresh} refreshing={refreshing} live={live} />
      <Box component="main"
        sx={{ flexGrow: 1, ml: `${DRAWER_WIDTH}px`, mt: "56px",
              minHeight: "calc(100vh - 56px)", p: { xs: 2, md: 3 } }}>
        {children}
      </Box>
    </Box>);
}
