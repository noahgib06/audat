import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/** Écrit la liste des fichiers construits pour que le service worker les mette en cache (mode hors-ligne, US-22). */
function precacheManifest(): Plugin {
  let outDir = "dist";
  let ssr = false;
  return {
    name: "precache-manifest",
    apply: "build",
    configResolved(c) {
      outDir = c.build.outDir;
      ssr = !!c.build.ssr;
    },
    writeBundle(_opts, bundle) {
      if (ssr) return;
      const files = Object.keys(bundle).filter((f) => !f.endsWith(".map"));
      // fichiers publics (manifeste, icônes) : nécessaires à l'ouverture hors ligne, sauf le service worker lui-même
      for (const f of readdirSync(outDir)) if (/\.(webmanifest|svg|png)$/.test(f) && !files.includes(f)) files.push(f);
      const version = Date.now().toString(36);
      writeFileSync(join(outDir, "precache-manifest.json"), JSON.stringify({ version, files: ["./", ...files] }));
    },
  };
}

export default defineConfig({
  base: "./",
  plugins: [react(), precacheManifest()],
  server: {
    host: true,
    port: 5173,
    proxy: {
      "/api": { target: "http://localhost:8787", changeOrigin: true },
      "/ws": { target: "ws://localhost:8787", ws: true },
    },
  },
  build: { chunkSizeWarningLimit: 2500, sourcemap: false },
  test: { environment: "node", include: ["tests/**/*.test.ts"] },
} as any);
