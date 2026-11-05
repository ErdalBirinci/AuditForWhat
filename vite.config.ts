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
    /**
     * Source maps are an opt-in build, not the default.
     *
     * `dist/` is published to a public Pages site, so `sourcemap: true` shipped
     * ~4.9 MB of `.map` files alongside the bundle: the whole application,
     * readable, from a repository that is private. Nothing about debugging the
     * deployed bundle needs them there — `npm run dev` and a local
     * `BUILD_SOURCEMAPS=1 npm run build` cover that — so they are produced only
     * when somebody asks for them on purpose.
     */
    sourcemap: process.env.BUILD_SOURCEMAPS === "1",
    /**
     * Three HTML shells, one entry. The sales page emits `dist/index.html`, the
     * auditor `dist/demo/index.html` and the operator console
     * `dist/MPR/index.html`.
     *
     * This exists because the host has no SPA fallback: a request for
     * `/demo/` is a request for a file called `demo/index.html`, and without
     * that file in the build the auditor 404s on every deployment that
     * matters. The same is true of `/MPR/`, one directory over. Declaring all
     * three here also keeps the chunks shared, so a visitor who moves between
     * them downloads the application once.
     *
     * `MPR` is capitalised because the path is: Pages serves files, not routes,
     * and `/codeforwhat/MPR/` and `/codeforwhat/mpr/` are different directories
     * to it.
     */
    rollupOptions: {
      input: {
        main: fileURLToPath(new URL("./index.html", import.meta.url)),
        demo: fileURLToPath(new URL("./demo/index.html", import.meta.url)),
        mpr: fileURLToPath(new URL("./MPR/index.html", import.meta.url)),
        // The legal page is a shell with no bundle of its own: an imprint has
        // to render when the application does not. Declared here so the build
        // emits it at /legal/ and rewrites its icon path like the others.
        legal: fileURLToPath(new URL("./legal/index.html", import.meta.url)),
        // The German legal text is its own file, not a translation at runtime:
        // the information a consumer is owed has to render without JavaScript,
        // and a document that declares lang="de" is the only way a screen
        // reader and a search engine both get that right.
        legalDe: fileURLToPath(
          new URL("./legal/de/index.html", import.meta.url),
        ),
        // A real file at /verify/, not only a client route rescued by the 404
        // shell. The footer links here and the link is printed on dossiers:
        // answering HTTP 404 and redirecting in JavaScript is a page that
        // works in a browser and is broken in every link checker and preview.
        verify: fileURLToPath(new URL("./verify/index.html", import.meta.url)),
        // The register an independent auditor reads first: one table of every
        // instrument this site is in the reach of, and the page that answers it.
        compliance: fileURLToPath(
          new URL("./compliance/index.html", import.meta.url),
        ),
        // The three documents a compliance audit of this site looks for, each at
        // its own path so it can be linked, read and cited without the bundle.
        privacy: fileURLToPath(
          new URL("./privacy/index.html", import.meta.url),
        ),
        accessibility: fileURLToPath(
          new URL("./accessibility/index.html", import.meta.url),
        ),
        cookies: fileURLToPath(
          new URL("./cookies/index.html", import.meta.url),
        ),
      },
    },
  },
});
