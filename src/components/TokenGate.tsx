import {
  useCallback,
  useEffect,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { endpoint, isFrozen } from "../api";
import {
  UNAUTHORIZED_EVENT,
  clearToken,
  readToken,
  writeToken,
} from "../lib/token";
import { forgetUnlock, isConsolePath } from "../lib/mpr";

/**
 * One attempt per tab to repair a credential the engine refuses.
 *
 * `sessionStorage`, not local: it has to survive the reload this triggers and
 * must not survive the tab, or a genuine mismatch would reload forever.
 */
const RECOVERY_KEY = "sa.tokenRecovered";

/**
 * Drop a rejected credential and go back to the gate that can mint a fresh one.
 *
 * The console's operator token is derived from the passphrase. A browser that
 * still holds a token from before that was true sends a value the engine should
 * refuse — correctly — and the operator is then asked to paste a secret by hand
 * to get into a console they had already unlocked with a password. Clearing
 * both and reloading replaces that dead end with the one prompt they can answer.
 *
 * Returns true when a reload is under way, so the caller stops.
 */
function recoverStaleCredential(token: string): boolean {
  if (!token || !isConsolePath()) return false;
  try {
    if (sessionStorage.getItem(RECOVERY_KEY) === "1") return false;
    sessionStorage.setItem(RECOVERY_KEY, "1");
  } catch {
    return false;
  }
  clearToken();
  forgetUnlock();
  window.location.reload();
  return true;
}

/**
 * The prompt an operator sees when the API wants a token.
 *
 * This only ever appears in front of a deployed service: a local instance
 * started without `SA_API_TOKEN` answers everything, and the health probe below
 * then reports that no token is required and the app renders untouched. On a
 * static host — the GitHub Pages preview — there is no `/api/health` at all and
 * the same branch applies, so the demo is not locked behind a login box it
 * could not check.
 *
 * The check is a real request, not the presence of a stored string: a token
 * that was rotated on the server must fail here with a message, rather than
 * storing itself and failing later in the middle of a paid audit.
 */

type Gate = "checking" | "open" | "static" | "locked";

interface HealthLike {
  ok?: boolean;
  auth?: { required?: boolean };
}

async function probeGate(token: string): Promise<Gate> {
  let response: Response;
  try {
    response = await fetch(endpoint("/api/health"), { cache: "no-store" });
  } catch {
    return "static";
  }
  if (!response.ok) return "static";

  let body: HealthLike;
  try {
    body = (await response.json()) as HealthLike;
  } catch {
    return "static";
  }
  if (body?.ok !== true) return "static";
  if (body.auth?.required !== true) return "open";
  if (!token) return "locked";

  // A token is stored and one is required: prove it works before the app
  // renders, using a route that is behind the check and reads nothing.
  try {
    const probe = await fetch(endpoint("/api/schedules"), {
      cache: "no-store",
      headers: { authorization: `Bearer ${token}` },
    });
    if (probe.ok) return "open";
    if (probe.status === 401) return "locked";
    return "open";
  } catch {
    return "locked";
  }
}

export function TokenGate({ children }: { children: ReactNode }) {
  const [gate, setGate] = useState<Gate>(() =>
    isFrozen() ? "static" : "checking",
  );
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);

  const check = useCallback(async (token: string) => {
    setChecking(true);
    const result = await probeGate(token);
    // The engine refused what this browser had stored: repair it rather than
    // asking the operator for a token the console can now produce itself.
    if (result === "locked" && recoverStaleCredential(token)) return;
    setGate(result);
    setChecking(false);
    if (result === "locked") setError(null);
  }, []);

  useEffect(() => {
    // A frozen page (the public demo) never asks: it has the frozen sample and
    // asking a visitor for an operator token would be a login box on a price
    // list.
    if (isFrozen()) return;
    void check(readToken());
  }, [check]);

  useEffect(() => {
    // A 401 from any later request (a rotated token) reopens the prompt.
    const onUnauthorized = () => {
      clearToken();
      setGate("locked");
    };
    window.addEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
  }, []);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const token = value.trim();
    if (!token) {
      setError("Enter the operator token.");
      return;
    }
    writeToken(token);
    setChecking(true);
    const result = await probeGate(token);
    setChecking(false);
    if (result === "open") {
      setValue("");
      setError(null);
      setGate("open");
      return;
    }
    clearToken();
    setError(
      "That token was refused. Check SA_API_TOKEN on the server and paste it again.",
    );
    setGate("locked");
  };

  if (gate === "checking") {
    return (
      <div style={shell}>
        <div style={card}>
          <p style={muted}>Checking this deployment…</p>
        </div>
      </div>
    );
  }

  if (gate === "open" || gate === "static") return <>{children}</>;

  return (
    <div style={shell}>
      <form style={card} onSubmit={submit}>
        <h1 style={{ margin: 0, fontSize: 20, letterSpacing: "-0.01em" }}>
          Operator token required
        </h1>
        <p style={muted}>
          This audit service is reachable from outside the machine it runs on,
          so it asks for the token configured as <code>SA_API_TOKEN</code>. It
          is kept in this browser only and sent as a bearer header.
        </p>
        <input
          type="password"
          autoFocus
          autoComplete="off"
          spellCheck={false}
          value={value}
          onChange={(event) => setValue(event.target.value)}
          placeholder="Paste the operator token"
          aria-label="Operator token"
          style={input}
        />
        {error ? (
          <p style={{ ...muted, color: "#b3261e", margin: 0 }} role="alert">
            {error}
          </p>
        ) : null}
        {isConsolePath() ? (
          <button
            type="button"
            style={linkButton}
            onClick={() => {
              clearToken();
              forgetUnlock();
              window.location.reload();
            }}
          >
            This console signs in with the passphrase — sign in again
          </button>
        ) : null}
        <button type="submit" disabled={checking} style={button}>
          {checking ? "Checking…" : "Unlock"}
        </button>
      </form>
    </div>
  );
}

const shell: React.CSSProperties = {
  minHeight: "100vh",
  display: "grid",
  placeItems: "center",
  background: "#eef1f7",
  color: "#1d1d1f",
  fontFamily:
    "Manrope, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
  padding: 24,
};

const card: React.CSSProperties = {
  width: "min(420px, 100%)",
  display: "grid",
  gap: 14,
  padding: 28,
  borderRadius: 16,
  background: "#ffffff",
  boxShadow: "0 18px 40px rgba(16, 24, 40, 0.12)",
};

const muted: React.CSSProperties = {
  margin: 0,
  fontSize: 13,
  lineHeight: 1.5,
  color: "#5a5a5f",
};

const input: React.CSSProperties = {
  padding: "10px 12px",
  borderRadius: 10,
  border: "1px solid #d3d7e0",
  fontSize: 14,
  fontFamily: "inherit",
};

const linkButton: React.CSSProperties = {
  justifySelf: "start",
  padding: 0,
  border: 0,
  background: "none",
  font: "inherit",
  fontSize: 12.5,
  color: "#0055c4",
  textDecoration: "underline",
  cursor: "pointer",
};

const button: React.CSSProperties = {
  padding: "10px 14px",
  borderRadius: 10,
  border: 0,
  background: "#1d1d1f",
  color: "#ffffff",
  fontSize: 14,
  fontWeight: 600,
  cursor: "pointer",
};
