import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: {
    serverActions: {
      allowedOrigins: ["*.trycloudflare.com"],
      bodySizeLimit: "128kb",
    },
  },
};

export default nextConfig;
