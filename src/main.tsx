import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { Landing } from "./Landing";
import "./index.css";

const container = document.getElementById("root");
if (!container) throw new Error("Root element missing from index.html");

/**
 * Two pages, one entry.
 *
 * The auditor lives at `/demo/` and the sales page takes the base path, because
 * the base path is what a visitor types and the product is what they are being
 * sold. GitHub Pages serves no SPA fallback, so `/demo/` is a second HTML file
 * rather than a rewrite rule; both shells load this same entry, and the
 * pathname decides which of them the reader is on.
 *
 * `?audit=` is matched as well, so a deep link minted before the split still
 * opens its report instead of quietly landing on the sales page.
 *
 * Development reverses the base path: the auditor is what is being worked on
 * locally, so opening the origin alone must open the product, and the sales
 * page moves one path over to `/landing` for preview. `DEV` folds to `false`
 * at build time, so the deployed site is decided by the two clauses above —
 * this third one compiles away with them.
 */
const isDemo =
  /\/demo\/?$/.test(window.location.pathname) ||
  new URLSearchParams(window.location.search).has("audit") ||
  (import.meta.env.DEV && window.location.pathname === "/");

// The two public routes, which the app renders read-only: a share link and
// the verify page. Neither has a file on disk — on a static host they
// arrive through the 404 fallback with the path in ?p= — so the app has to
// be what mounts for them, on a project page and in development alike.
const isPublic =
  /(^|\/)share\//.test(window.location.pathname) ||
  /(^|\/)verify\/?$/.test(window.location.pathname);

/* In development both pages arrive through `index.html`, whose <title> is the
   sales one — the tab would keep a price in it while the product is on
   screen. Corrected here, where the entry already knows which page won. */
if (import.meta.env.DEV && (isDemo || isPublic)) {
  document.title = "Sovereign Auditor";
}

createRoot(container).render(
  <StrictMode>{isDemo || isPublic ? <App /> : <Landing />}</StrictMode>,
);
