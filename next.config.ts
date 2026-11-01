import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  images: {
    remotePatterns: [{ protocol: "https", hostname: "i.imgflip.com" }],
  },
  // The face scanner's files are static, so say exactly what they are. A .wasm served with any other
  // type cannot be compiled with WebAssembly.instantiateStreaming, and a wrong .task type can be blocked.
  async headers() {
    const cache = "public, max-age=86400, stale-while-revalidate=604800";
    return [
      { source: "/mediapipe/wasm/:file*.wasm", headers: [{ key: "Content-Type", value: "application/wasm" }, { key: "Cache-Control", value: cache }] },
      { source: "/mediapipe/wasm/:file*.js", headers: [{ key: "Content-Type", value: "text/javascript; charset=utf-8" }, { key: "Cache-Control", value: cache }] },
      { source: "/mediapipe/:file*.task", headers: [{ key: "Content-Type", value: "application/octet-stream" }, { key: "Cache-Control", value: cache }] },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
