import type { NextConfig } from "next";
import { originOf } from "./src/lib/origin";

const dev = process.env.NODE_ENV === "development";
const origin = (url: string | undefined) => (url ? originOf(url) : "");
const database = origin(process.env.NEXT_PUBLIC_SUPABASE_URL);
const ai = `https://openrouter.ai ${origin(process.env.NEXT_PUBLIC_OPENROUTER_URL)}`;

/**
 * The learner's key lives in the browser, so the page can only talk to us, to the
 * database and to OpenRouter: if something foreign ever got in, it would have
 * nowhere to send it. Next puts small scripts inside the page, and that is why
 * they are allowed.
 */
const policy = {
  "default-src": "'self'",
  "script-src": `'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ""}`,
  "style-src": "'self' 'unsafe-inline'",
  "img-src": `'self' blob: data: ${database}`,
  "media-src": `'self' blob: data: ${database}`,
  "font-src": "'self'",
  "connect-src": `'self' blob: data: ${database} ${ai}${dev ? " ws:" : ""}`,
  "worker-src": "'self'",
  "object-src": "'none'",
  "base-uri": "'none'",
  "form-action": "'self'",
  "frame-ancestors": "'none'",
};

const nextConfig: NextConfig = {
  // So that an error in the log says in which version it happened.
  env: { NEXT_PUBLIC_APP_VERSION: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? "local" },
  poweredByHeader: false,
  headers: async () => [
    {
      source: "/:path*",
      headers: [
        { key: "Content-Security-Policy", value: Object.entries(policy).map(([k, v]) => `${k} ${v.trim()}`).join("; ") },
        { key: "X-Content-Type-Options", value: "nosniff" },
        // An invitation or a recovery link must not travel in the address we come from.
        { key: "Referrer-Policy", value: "same-origin" },
        { key: "Permissions-Policy", value: "camera=(self), microphone=(self), geolocation=(), payment=(), usb=()" },
        { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
      ],
    },
    { source: "/sw.js", headers: [{ key: "Cache-Control", value: "no-cache" }] },
  ],
  // Its badge sits on top of our bottom bar. Errors still show.
  devIndicators: false,
  cacheComponents: true,
  partialPrefetching: true,
  experimental: {
    // Every page sits behind client-side auth and loads its data in the browser,
    // so there's no static shell to validate. Only validate segments that opt in.
    instantInsights: { validationLevel: "manual-warning" },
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
