// Data and auth live in the FastAPI backend (backend/). The browser only ever talks to this
// Next.js origin; these rewrites proxy /api/* to the API, so cookies stay first-party.
const API_URL = process.env.API_URL || "http://127.0.0.1:8000";
const isDev = process.env.NODE_ENV !== "production";

const csp = [
  "default-src 'self'",
  // Next.js injects inline bootstrap scripts; dev mode also needs eval for fast refresh.
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  ...(isDev
    ? []
    : [{ key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" }]),
];

/** @type {import('next').NextConfig} */
const nextConfig = {
  eslint: {
    ignoreDuringBuilds: true,
  },
  typescript: {
    ignoreBuildErrors: false,
  },
  images: {
    unoptimized: true,
  },
  poweredByHeader: false,
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
  async rewrites() {
    return {
      beforeFiles: [
        { source: "/api/painel", destination: `${API_URL}/api/painel` },
        { source: "/api/brasil", destination: `${API_URL}/api/brasil` },
        { source: "/api/market-data", destination: `${API_URL}/api/market-data` },
        { source: "/api/news", destination: `${API_URL}/api/news` },
        { source: "/api/history", destination: `${API_URL}/api/history` },
        { source: "/api/auth/:path*", destination: `${API_URL}/api/auth/:path*` },
      ],
    };
  },
};

export default nextConfig;
