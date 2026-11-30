import type { NextConfig } from "next";

const API_URL = process.env.API_URL ?? "http://localhost:8000";

const nextConfig: NextConfig = {
  output: "standalone",
  async rewrites() {
    // proxy REST calls through the Next server so the browser stays
    // same-origin; WS connects directly to API_URL (documented limit)
    return [{ source: "/v1/:path*", destination: `${API_URL}/v1/:path*` },
            { source: "/healthz", destination: `${API_URL}/healthz` }];
  },
};

export default nextConfig;
