import type { NextConfig } from "next";
const config: NextConfig = {
  output: "standalone",
  distDir: process.env.PHARMACY_ORDER_DEBUG === "1" ? ".next-order-debug" : ".next",
  turbopack: { root: __dirname },
  async rewrites() {
    return {
      fallback: [
        {
          source: "/api/:path*",
          destination: `${process.env.API_ORIGIN || "http://127.0.0.1:4100"}/:path*`,
        },
      ],
    };
  },
};
export default config;
