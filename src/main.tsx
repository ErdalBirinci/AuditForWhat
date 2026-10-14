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
 */
const isDemo =
  /\/demo\/?$/.test(window.location.pathname) ||
  new URLSearchParams(window.location.search).has("audit");

createRoot(container).render(
  <StrictMode>
    {isDemo ? <App /> : <Landing />}
  </StrictMode>,
);
