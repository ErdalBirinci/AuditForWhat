import { fileURLToPath, URL } from "node:url";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

const API_TARGET = process.env.API_TARGET ?? "http://127.0.0.1:5181";

/**
 * Where this build is served from.
 *
 * `"/"` locally and `"/<repo>/"` under a project page on GitHub Pages, which
 * is mounted one level below the domain root. Left unset it stays `"/"`, so a
 * plain `npm run build` is unchanged; the deploy workflow is what sets it, and
 * it is read from the environment rather than hardcoded to the repository name
 * so renaming the repository is a one-line change instead of a code edit.
 *
 * Everything the browser asks for by path — bundle entries, icons, the web
 * manifest — is prefixed from this, which is why assets resolve on Pages and
 * still resolve at the root everywhere else.
 */
const base = process.env.VITE_BASE ?? "/";

export default defineConfig({
  base,
  plugins: [react(), tailwindcss()],
  server: {
    port: 5180,
    proxy: {
      "/api": {
        target: API_TARGET,
        changeOrigin: true,
        ws: true,
      },
    },
  },
  build: {
    outDir: "dist",
    sourcemap: true,
    /**
     * Two HTML shells, one entry. The sales page emits `dist/index.html` and
     * the auditor emits `dist/demo/index.html`.
     *
     * This exists because the host has no SPA fallback: a request for
     * `/demo/` is a request for a file called `demo/index.html`, and without
     * that file in the build the auditor404s on every deployment that
     * matters. Declaring both here also keeps the chunks shared, so the
     * auditor is not downloaded twice by a visitor who opens both pages.
     */
    rollupOptions: {
      input: {
        main: fileURLToPath(new URL("./index.html", import.meta.url)),
        demo: fileURLToPath(new URL("./demo/index.html", import.meta.url)),
      },
    },
  },
});
