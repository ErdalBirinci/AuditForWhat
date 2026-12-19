import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { LockKeyhole } from "lucide-react";
import {
  deriveOperatorToken,
  isUnlocked,
  rememberUnlock,
  unlockPassphrase,
} from "../lib/mpr";
import { writeToken } from "../lib/token";

/**
 * The passphrase prompt at `/MPR/`.
 *
 * Deliberately not the auditor's token prompt (`TokenGate`): that one asks for
 * the server's operator token and proves it against a running API, which a
 * static host cannot do. This one checks a passphrase against a PBKDF2
 * verifier compiled into the bundle, and then gets out of the way.
 *
 * The copy says what the gate is rather than pretending it is more. A visitor
 * who reaches an unlinked path has already found something unexpected; telling
 * them plainly that the engine is not here is both honest and the reason this
 * page holds nothing worth bypassing.
 */
export function AdminGate({ children }: { children: ReactNode }) {
  const [unlocked, setUnlocked] = useState(isUnlocked);
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const field = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!unlocked) field.current?.focus();
  }, [unlocked]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (checking) return;

    setChecking(true);
    setError(null);
    const marker = await unlockPassphrase(value);
    setChecking(false);

    if (!marker) {
      setError("That passphrase is not the one for this console.");
      setValue("");
      field.current?.focus();
      return;
    }

    rememberUnlock(marker);

    // Unlocking the console also authenticates to the engine: the operator
    // token is derived from the same passphrase, so nobody is asked for a
    // second secret they would have to go and find.
    //
    // It *replaces* whatever was stored, including a token from before this
    // derivation existed. Keeping a stale one was worse than it looked: the
    // console then sent a credential the engine had every right to refuse, and
    // the operator was asked to paste a secret by hand to get into a console
    // they had just unlocked with a password. A deployment whose engine really
    // does use its own token should set that token from `npm run
    // token:derive` — `deploy/engine/.env.example` says so — and then the two
    // halves agree again.
    try {
      writeToken(await deriveOperatorToken(value));
    } catch {
      // No Web Crypto, or storage refused: the token prompt is the fallback,
      // and it is a working one.
    }

    setValue("");
    setUnlocked(true);
  };

  if (unlocked) return <>{children}</>;

  return (
    <main style={shell}>
      <form style={card} onSubmit={submit} noValidate>
        <p style={kicker}>
          <LockKeyhole size={13} strokeWidth={2} aria-hidden="true" />
          AuditForWhat · MPR
        </p>

        <h1 style={heading}>Restricted console</h1>
        <p style={body}>
          This console is where audits are opened, read and re-sealed. It is not
          linked from the site and it is not indexed.
        </p>

        <div style={{ display: "grid", gap: 8 }}>
          <label htmlFor="mpr-passphrase" style={label}>
            Passphrase
          </label>
          <input
            id="mpr-passphrase"
            ref={field}
            type="password"
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            value={value}
            onChange={(event) => {
              setValue(event.target.value);
              if (error) setError(null);
            }}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? "mpr-error" : undefined}
            style={{
              ...input,
              borderColor: error ? "var(--color-fail)" : "var(--color-line)",
            }}
          />
        </div>

        <div style={{ display: "grid", gap: 10 }} aria-live="polite">
          {error ? (
            <p id="mpr-error" role="alert" style={errorText}>
              {error}
            </p>
          ) : null}
          <button type="submit" disabled={checking} style={button}>
            {checking ? "Checking…" : "Unlock"}
          </button>
        </div>

        <p style={footnote}>
          The passphrase is checked in this browser. The engine the console
          talks to is not published on this host, so there is nothing behind
          this door but the interface.
        </p>
      </form>
    </main>
  );
}

const shell: React.CSSProperties = {
  minHeight: "100vh",
  display: "grid",
  placeItems: "center",
  padding: "clamp(20px, 5vw, 40px)",
  background: "var(--color-page)",
  color: "var(--color-ink)",
  fontFamily: "var(--font-sans)",
};

const card: React.CSSProperties = {
  width: "min(430px, 100%)",
  display: "grid",
  gap: 16,
  padding: "clamp(24px, 4vw, 32px)",
  borderRadius: "var(--r-surface)",
  background: "var(--color-surface)",
  border: "1px solid var(--color-line)",
  boxShadow: "var(--shadow-card)",
};

const kicker: React.CSSProperties = {
  margin: 0,
  display: "flex",
  alignItems: "center",
  gap: 7,
  fontFamily: "var(--font-mono)",
  fontSize: 11,
  letterSpacing: "0.1em",
  textTransform: "uppercase",
  color: "var(--color-ink-3)",
};

const heading: React.CSSProperties = {
  margin: 0,
  fontSize: 24,
  lineHeight: 1.2,
  letterSpacing: "-0.02em",
};

const body: React.CSSProperties = {
  margin: 0,
  fontSize: 13.5,
  lineHeight: 1.55,
  color: "var(--color-ink-2)",
};

const label: React.CSSProperties = {
  fontSize: 12,
  fontWeight: 600,
  letterSpacing: "0.02em",
  color: "var(--color-ink-2)",
};

const input: React.CSSProperties = {
  width: "100%",
  boxSizing: "border-box",
  padding: "11px 13px",
  borderRadius: "var(--r-control)",
  border: "1px solid var(--color-line)",
  background: "var(--color-surface-2)",
  color: "var(--color-ink)",
  fontFamily: "inherit",
  fontSize: 15,
};

const errorText: React.CSSProperties = {
  margin: 0,
  fontSize: 13,
  lineHeight: 1.5,
  color: "var(--color-fail)",
};

const button: React.CSSProperties = {
  padding: "11px 16px",
  borderRadius: "var(--r-control)",
  border: 0,
  background: "var(--color-accent)",
  color: "var(--color-accent-on)",
  fontFamily: "inherit",
  fontSize: 14,
  fontWeight: 600,
  cursor: "pointer",
};

const footnote: React.CSSProperties = {
  margin: 0,
  paddingTop: 14,
  borderTop: "1px solid var(--color-line-soft)",
  fontSize: 12,
  lineHeight: 1.55,
  color: "var(--color-ink-3)",
};
