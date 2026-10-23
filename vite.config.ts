import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

// In dev, /api/* is forwarded to `npm run dev:api` (wrangler pages dev on :8788),
// which runs the Cloudflare Pages Functions with the API key from .dev.vars.
export default defineConfig({
  plugins: [react()],
  server: {
    host: true,
    proxy: { "/api": "http://localhost:8788" },
  },
  test: {
    include: ["src/**/*.test.ts"],
  },
});
