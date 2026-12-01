"use client";
import { ThemeProvider, createTheme } from "@mui/material/styles";
import CssBaseline from "@mui/material/CssBaseline";
import type { ReactNode } from "react";

// "Mission control" dark theme — per uiux-design book ch.17 §17.3.3:
// desaturated blue-gray ramp (never pure #000/#fff), canvas darker
// than cards, borders MORE visible on dark, accent hue reserved for
// interactive/brand meaning only (severity keeps its own hues).
const SKY = "#38BDF8";
const INK = "#E6EAF2";
const INK_DIM = "#8B94A7";

const theme = createTheme({
  palette: {
    mode: "dark",
    primary: { main: SKY, light: "#7DD3FC", dark: "#0284C7",
      contrastText: "#04121F" },
    secondary: { main: "#A78BFA" },
    error: { main: "#F87171", light: "#FCA5A5", dark: "#DC2626" },
    warning: { main: "#FBBF24", light: "#FCD34D", dark: "#D97706" },
    info: { main: "#38BDF8" },
    success: { main: "#34D399", light: "#6EE7B7", dark: "#059669" },
    background: { default: "#0B0E14", paper: "#131824" },
    text: { primary: INK, secondary: INK_DIM },
    divider: "rgba(148, 163, 184, 0.14)",
    action: {
      hover: "rgba(148, 163, 184, 0.08)",
      selected: "rgba(56, 189, 248, 0.12)",
    },
  },
  shape: { borderRadius: 8 },
  typography: {
    fontFamily: "'Inter', ui-sans-serif, system-ui, -apple-system, " +
      "'Segoe UI', sans-serif",
    fontSize: 13.5,
    h4: { fontWeight: 700, letterSpacing: -0.4, fontSize: "1.35rem" },
    h5: { fontWeight: 700, letterSpacing: -0.3, fontSize: "1.1rem" },
    h6: { fontWeight: 650, letterSpacing: -0.2, fontSize: "0.95rem" },
    subtitle1: { fontWeight: 600 },
    body1: { fontSize: 13.5, lineHeight: 1.55 },
    body2: { fontSize: 12.5, lineHeight: 1.5 },
    caption: { fontSize: 11.5, fontWeight: 500 },
    button: { fontWeight: 600, textTransform: "none", letterSpacing: 0.1 },
  },
  components: {
    MuiCssBaseline: {
      styleOverrides: {
        body: {
          fontVariantNumeric: "tabular-nums",
          "& *": { "&::-webkit-scrollbar": { width: 8, height: 8 } },
        },
      },
    },
    MuiCard: {
      styleOverrides: {
        root: {
          backgroundImage: "none",
          border: "1px solid rgba(148,163,184,0.14)",
          boxShadow: "0 1px 2px rgba(0,0,0,0.35)",
        },
      },
    },
    MuiPaper: {
      styleOverrides: {
        root: { backgroundImage: "none" },
      },
    },
    MuiButton: {
      defaultProps: { disableElevation: true },
      styleOverrides: {
        root: { borderRadius: 7, fontSize: 13 },
        sizeSmall: { fontSize: 12 },
      },
    },
    MuiChip: {
      styleOverrides: {
        root: { fontWeight: 600, fontSize: 11.5, borderRadius: 6,
          height: 22 },
        sizeSmall: { height: 20, fontSize: 10.5 },
      },
    },
    MuiTableCell: {
      styleOverrides: {
        root: { borderBottom: "1px solid rgba(148,163,184,0.10)",
          padding: "10px 14px", fontSize: 13 },
        head: { fontSize: 11, fontWeight: 700, letterSpacing: 0.6,
          textTransform: "uppercase", color: INK_DIM,
          backgroundColor: "rgba(148,163,184,0.04)" },
      },
    },
    MuiOutlinedInput: {
      styleOverrides: {
        root: { borderRadius: 7, fontSize: 13,
          backgroundColor: "rgba(148,163,184,0.05)" },
      },
    },
    MuiTooltip: {
      styleOverrides: {
        tooltip: { fontSize: 11.5, borderRadius: 6 },
      },
    },
    MuiLinearProgress: {
      styleOverrides: {
        root: { borderRadius: 4, backgroundColor: "rgba(148,163,184,0.15)" },
      },
    },
  },
});

export default function ThemeRegistry({ children }: { children: ReactNode }) {
  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />
      {children}
    </ThemeProvider>
  );
}
