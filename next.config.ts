import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  experimental: {
    // Keeps upgrade instructions for AI agents out of AGENTS.md: upgrading is our call.
    agentUpgrade: false,
  },
};

export default nextConfig;
