import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["@truestay/data-access", "@truestay/types"],
};

export default nextConfig;
