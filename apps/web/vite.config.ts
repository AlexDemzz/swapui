import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  server: {
    port: 3001,
    host: true,
    allowedHosts: [".ts.net"],
  },
  build: {
    rollupOptions: {
      external: [
        // resolved by workerd at runtime; node builds cannot bundle it
        "cloudflare:workers",
        // Alchemy's Cloudflare plugin bundles .wasm?module as WebAssembly.Module; standalone vite build skips it.
        ...(process.env.ALCHEMY_CLOUDFLARE_VITE_INJECTED === "1"
          ? []
          : [/\.wasm\?module$/u]),
      ],
    },
  },
  resolve: {
    tsconfigPaths: true,
  },
  plugins: [tailwindcss(), tanstackStart(), viteReact()],
});
