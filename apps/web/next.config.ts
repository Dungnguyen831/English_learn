import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  outputFileTracingRoot: path.join(__dirname, "../../"),
  transpilePackages: [
    "@english-learn/tokens",
    "@english-learn/domain",
    "@english-learn/contracts",
    "@english-learn/ai-providers",
    "@english-learn/db",
  ],
  reactStrictMode: true,
  devIndicators: false,
};

export default nextConfig;
