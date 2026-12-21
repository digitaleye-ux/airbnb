import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  outputFileTracingIncludes: {
    "/": ["./Kyoto Eval Listings, 14 December 2026 Snapshot.csv"],
    "/api/chat": ["./Kyoto Eval Listings, 14 December 2026 Snapshot.csv"],
  },
};

export default nextConfig;
