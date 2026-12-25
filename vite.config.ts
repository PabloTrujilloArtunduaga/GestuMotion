import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";
import type { Plugin } from "vite";

/**
 * Production Content Security Policy (Phase 7).
 * Keep this list in sync with public/_headers and vercel.json.
 * `'wasm-unsafe-eval'` is required for the self-hosted MediaPipe WASM runtime.
 */
const CSP_DIRECTIVES = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "require-trusted-types-for 'script'",
  "trusted-types gestumotion",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' blob: data:",
  "font-src 'self' data:",
  "media-src 'self' blob:",
  "connect-src 'self' data:",
  "worker-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'none'",
];

/** Header value: includes frame-ancestors, which meta tags cannot set. */
const CSP_HEADER = [...CSP_DIRECTIVES, "frame-ancestors 'none'"].join("; ");

const SECURITY_HEADERS: Record<string, string> = {
  "Content-Security-Policy": CSP_HEADER,
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "X-Frame-Options": "DENY",
  "Permissions-Policy": "camera=(self), microphone=(), geolocation=()",
};

/**
 * Adds the CSP meta tag to production HTML only. Dev mode skips it because
 * Vite's React refresh preamble uses an inline script. Static hosts that
 * cannot set headers (for example GitHub Pages) still get the CSP this way.
 */
function cspMetaPlugin(): Plugin {
  return {
    name: "gestumotion-csp-meta",
    apply: "build",
    transformIndexHtml() {
      return [
        {
          tag: "meta",
          attrs: { "http-equiv": "Content-Security-Policy", content: CSP_DIRECTIVES.join("; ") },
          injectTo: "head",
        },
      ];
    },
  };
}

export default defineConfig({
  plugins: [react(), cspMetaPlugin()],
  worker: { format: "es" },
  build: { target: "es2022" },
  preview: { headers: SECURITY_HEADERS },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
  },
});
