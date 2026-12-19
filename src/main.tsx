import { StrictMode, Suspense, lazy } from "react";
import { createRoot } from "react-dom/client";
import { freezeRuntime } from "./api";
import { isConsolePath } from "./lib/mpr";
import { publicRouteKind, resolvePublicRoute } from "./lib/publicRoute";
import { AdminGate } from "./components/AdminGate";
import { TokenGate } from "./components/TokenGate";
/* Both surfaces share one type pair. The sales page already imported these;
   the auditor entry does too so the console and the dossier read in the same
   Sora / Manrope voice instead of falling back to the host's system fonts. */
import "@fontsource/manrope/latin-400.css";
import "@fontsource/manrope/latin-600.css";
import "@fontsource/manrope/latin-700.css";
import "@fontsource/sora/latin-600.css";
import "@fontsource/sora/latin-700.css";
import "./index.css";

const container = document.getElementById("root");
if (!container) throw new Error("Root element missing from index.html");

/**
 * Two pages, one entry — but not one chunk.
 *
 * The sales page and the auditor used to be imported statically, so a visitor
 * reading a price list downloaded the entire audit application: the report, the
 * charts, the four-locale dictionary, the PDF tooling. The main chunk was
 * 785 kB before gzip for a page whose only job is a form and a price.
 *
 * `import()` puts each page in its own chunk. The two shells still share the
 * entry and the vendor code, so a visitor who follows the demo link from the
 * sales page pays for one page's worth of application, not two.
 */
const App = lazy(() =>
  import("./App").then((module) => ({ default: module.App })),
);
const Landing = lazy(() =>
  import("./Landing").then((module) => ({ default: module.Landing })),
);

/**
 * The auditor lives at `/demo/` and the sales page takes the base path, because
 * the base path is what a visitor types and the product is what they are being
 * sold. GitHub Pages serves no SPA fallback, so `/demo/` is a second HTML file
 * rather than a rewrite rule; both shells load this same entry, and the
 * pathname decides which of them the reader is on.
 *
 * `?audit=` is matched as well, so a deep link minted before the split still
 * opens its report instead of quietly landing on the sales page.
 *
 * `/MPR/` is the operator console: the same auditor, behind a passphrase, on a
 * third shell that the sales page never links to. It is checked before the two
 * above, because the console's own path must not be mistaken for the demo.
 *
 * Development reverses the base path: the auditor is what is being worked on
 * locally, so opening the origin alone must open the product, and the sales
 * page moves one path over to `/landing` for preview. `DEV` folds to `false`
 * at build time, so the deployed site is decided by the two clauses above —
 * this third one compiles away with them.
 */
const isConsole = isConsolePath();

// The two public routes, which the app renders read-only: a share link and
// the verify page. Neither has a file on disk — on a static host they
// arrive through the 404 fallback with the path in ?p= — so the app has to
// be what mounts for them, on a project page and in development alike. A
// share link that arrived as `/demo/?p=...` is still a share link: reading
// only the pathname would mount the operator gate and freeze the demo
// runtime over a dossier the customer was invited to read.
const publicRoute = resolvePublicRoute(
  window.location.pathname,
  window.location.search,
  String(import.meta.env.BASE_URL),
);
const isPublic = publicRouteKind(publicRoute.path) !== null;

const isDemo =
  !isPublic &&
  (/\/demo\/?$/.test(window.location.pathname) ||
    new URLSearchParams(window.location.search).has("audit") ||
    (import.meta.env.DEV && window.location.pathname === "/"));

/* A built demo is the frozen record and only that, even when this build also
   knows where the operator's engine lives: a visitor opening the demo is reading
   a sample dossier, and the alternative is a token prompt on a sales page. The
   console below is the opposite case — it exists to reach that engine.

   Development is the third case, and none of it freezes. The auditor is what is
   being worked on, and it is reached at both `/` and its real address, `/demo/`.
   Freezing only the root left the screen a developer actually opens — the one
   the router names — pinned to the sample, saying no audit service was attached
   while `npm run dev:server` was running beside it. A production build still
   freezes; only the dev server is exempt. */
if (isDemo && !isConsole && !import.meta.env.DEV) freezeRuntime();

/* In development every page arrives through `index.html`, whose <title> is the
   sales one — the tab would keep a price in it while the product is on screen.
   Corrected here, where the entry already knows which page won. */
if (import.meta.env.DEV && (isDemo || isPublic)) {
  document.title = "AuditForWhat";
}
if (import.meta.env.DEV && isConsole) {
  document.title = "MPR — internal console";
}

createRoot(container).render(
  <StrictMode>
    {/* A blank frame for the one chunk fetch rather than a spinner: the wait
        is a local read or a single request, and a flash of chrome is worse
        than a moment of nothing. */}
    <Suspense fallback={<div />}>
      {isConsole ? (
        // Two locks, in the order they can be answered: the passphrase this
        // bundle can check, then — only if a live API asks for one — the
        // operator token.
        <AdminGate>
          <TokenGate>
            <App />
          </TokenGate>
        </AdminGate>
      ) : isPublic ? (
        /*
         * Two public routes, and no operator gate in front of them.
         *
         * `/verify/` is linked from the sales page's footer and printed on
         * dossiers; `/share/<token>` is what a customer forwards. Both answer
         * without a token on the engine side, so a gate here would ask a
         * stranger for an operator secret to read a page that needs none — and
         * on a deployed engine, which does require a token for everything else,
         * that is exactly what it started doing the moment `/verify/` became a
         * real file instead of a redirect through the demo.
         */
        <App />
      ) : isDemo ? (
        <TokenGate>
          <App />
        </TokenGate>
      ) : (
        <Landing />
      )}
    </Suspense>
  </StrictMode>,
);
