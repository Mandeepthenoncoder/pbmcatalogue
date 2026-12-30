import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The backend address and publishable key are safe in the browser: access is
  // decided by the database policies in migrations/.
  env: {
    AMPLIFY_BACKEND_URL: process.env.AMPLIFY_BACKEND_URL,
    AMPLIFY_BACKEND_PUBLISHABLE_KEY: process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY,
  },
  serverExternalPackages: ["sharp", "onnxruntime-node"],
  // The photo matching model travels with the photo route, with the engine for the processor
  // that builds it: Amplify builds and runs on Linux arm64, most computers are x64.
  outputFileTracingIncludes: { "/api/photos": ["./model/**", `./node_modules/onnxruntime-node/bin/napi-v*/linux/${process.arch}/**`] },
  headers: async () => [{
    source: "/:path*",
    headers: [
      { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "Content-Security-Policy", value: "frame-ancestors 'none'; object-src 'none'; base-uri 'self'" },
      { key: "Referrer-Policy", value: "same-origin" },
    ],
  }],
};

export default nextConfig;
