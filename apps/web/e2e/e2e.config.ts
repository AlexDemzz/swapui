import { web } from "@e2e-dev/web";
import { defineConfig } from "e2e";

// The app runs under alchemy local dev (`pnpm dev:local` at the repo root); the suite reuses it.
export default defineConfig({
  tests: "**/*.e2e.ts",
  output: ".output",
  targets: [
    {
      name: "chromium",
      engine: web(),
      app: { url: process.env.APP_URL ?? "http://localhost:3001" },
    },
  ],
  workers: 2,
  // Vite dev compiles routes on first visit, so the first loads are slow.
  assertionTimeout: 15_000,
  cache: "off",
});
