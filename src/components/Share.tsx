import { useEffect, useState } from "react";
import { ApiError, api, type ShareMeta } from "../api";
import type { AuditResult } from "../types";
import type { Locale, T } from "../i18n";
import { Empty } from "./ui";
import { Report } from "./Report";

/**
 * A shared audit, resolved from its token.
 *
 * The link is the whole authentication: a random token the operator created
 * and can revoke, carrying nothing the report does not already carry. When the
 * operator protected it further, the policy is read first so the password
 * prompt appears before the dossier is requested, and the same password is
 * forwarded to the capture route.
 */
export function ShareView({
  token,
  locale,
  t,
}: {
  token: string;
  locale: Locale;
  t: T;
}) {
  const [state, setState] = useState<
    | { status: "loading" }
    | { status: "needsPassword" }
    | { status: "ready"; audit: AuditResult; meta: ShareMeta }
    | { status: "missing" }
    | { status: "expired" }
  >({ status: "loading" });
  const [password, setPassword] = useState<string | null>(null);
  const [passwordInput, setPasswordInput] = useState("");
  const [wrongPassword, setWrongPassword] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const meta = await api.getShareMeta(token);
        if (cancelled) return;
        if (meta.passwordProtected && password === null) {
          setState({ status: "needsPassword" });
          return;
        }
        const audit = await api.getShareAudit(
          token,
          meta.passwordProtected ? (password ?? undefined) : undefined,
        );
        if (!cancelled) setState({ status: "ready", audit, meta });
      } catch (error) {
        if (cancelled) return;
        if (error instanceof ApiError && error.status === 403) {
          setWrongPassword(true);
          setState({ status: "needsPassword" });
          return;
        }
        setState({
          status:
            error instanceof ApiError && error.status === 410
              ? "expired"
              : "missing",
        });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [token, password]);

  if (state.status === "loading") {
    return (
      <div className="min-h-screen">
        <main className="gutter-x mx-auto max-w-[760px] pt-16">
          <p className="text-[13.5px] text-ink-3">{t("share.loading")}</p>
        </main>
      </div>
    );
  }
  if (state.status === "needsPassword") {
    return (
      <div className="min-h-screen">
        <main className="gutter-x mx-auto max-w-[460px] pt-16">
          <form
            className="panel p-5"
            onSubmit={(event) => {
              event.preventDefault();
              if (!passwordInput) return;
              setWrongPassword(false);
              setPassword(passwordInput);
            }}
          >
            <h1 className="text-[20px] font-semibold tracking-[-0.02em]">
              {t("share.passwordTitle")}
            </h1>
            <p className="mt-1.5 text-[13px] leading-relaxed text-ink-2">
              {t("share.passwordBody")}
            </p>
            <label className="mt-4 block">
              <span className="label mb-1.5 block">{t("share.password")}</span>
              <input
                type="password"
                className="field"
                value={passwordInput}
                onChange={(event) => setPasswordInput(event.target.value)}
                autoComplete="off"
                autoFocus
                aria-describedby={
                  wrongPassword ? "share-password-error" : undefined
                }
              />
            </label>
            {wrongPassword && (
              <p
                id="share-password-error"
                role="alert"
                className="mt-2 text-[12.5px] text-fail"
              >
                {t("share.passwordWrong")}
              </p>
            )}
            <button
              type="submit"
              className="btn btn-primary mt-4 w-full"
              disabled={!passwordInput}
            >
              {t("share.passwordOpen")}
            </button>
          </form>
        </main>
      </div>
    );
  }
  if (state.status === "missing" || state.status === "expired") {
    return (
      <div className="min-h-screen">
        <main className="gutter-x mx-auto max-w-[760px] pt-16">
          <Empty
            title={t(
              state.status === "expired"
                ? "share.expired.title"
                : "share.missing.title",
            )}
            body={t(
              state.status === "expired"
                ? "share.expired.body"
                : "share.missing.body",
            )}
          />
        </main>
      </div>
    );
  }
  return (
    <Report
      result={state.audit}
      locale={locale}
      t={t}
      shareToken={token}
      sharePassword={password ?? undefined}
      sharePolicy={{
        allowDownload: state.meta.allowDownload,
        watermark: state.meta.watermark,
      }}
      onNewAudit={() => undefined}
      baseline={null}
      series={[]}
    />
  );
}
