import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // We run ESLint ourselves via `npm run lint`; don't duplicate it during builds.
  eslint: { ignoreDuringBuilds: true },
};

export default nextConfig;
