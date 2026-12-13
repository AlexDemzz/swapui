import { defineConfig } from "oxlint";
import core from "ultracite/oxlint/core";
import drizzle from "ultracite/oxlint/drizzle";
import react from "ultracite/oxlint/react";
import shadcn from "ultracite/oxlint/shadcn";
import tanstack from "ultracite/oxlint/tanstack";

export default defineConfig({
  env: {
    ...core.env,
    builtin: true,
  },
  extends: [core, react, tanstack, drizzle, shadcn],
  ignorePatterns: [
    ...core.ignorePatterns,
    "packages/ui/src/components/**",
    "**/routeTree.gen.ts",
    "**/src/env.ts",
    "**/cloudflare-env.d.ts",
    "**/migrations/**",
    ".agents/**",
    ".claude/**",
  ],
  jsPlugins: shadcn.jsPlugins,
  plugins: ["typescript", "unicorn", "oxc"],
  categories: {
    correctness: "error",
  },
  rules: {},
  overrides: [
    {
      files: ["packages/db/src/schema/index.ts"],
      rules: { "oxc/no-barrel-file": "off" },
    },
  ],
});
