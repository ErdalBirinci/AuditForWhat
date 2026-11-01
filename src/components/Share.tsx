import { useEffect, useState } from "react";
import { ApiError, api } from "../api";
import type { AuditResult } from "../types";
import type { Locale, T } from "../i18n";
import { Empty } from "./ui";
import { Report } from "./Report";

/**
 * A shared audit, resolved from its token.
 *
 * The link is the whole authentication: a random token the operator created
 * and can revoke, carrying nothing the report does not already carry. What
 * renders is the same read-only report the demo shows — the reader gets the
 * dossier, not the console, and the token grants no way to start a crawl,
 * export a file or read anybody else's audit.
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
    | { status: "ready"; audit: AuditResult }
    | { status: "missing" }
    /* A link that existed and has run out is a different fact from one that
       never existed: the reader was sent this by somebody, and telling them it
       expired sends them back to ask for a new one instead of wondering what
       they mistyped. */
    | { status: "expired" }
  >({ status: "loading" });

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const audit = await api.getShareAudit(token);
        if (cancelled) return;
        setState({ status: "ready", audit });
      } catch (error) {
        if (cancelled) return;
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
  }, [token]);

  if (state.status === "loading") {
    return (
      <div className="min-h-screen">
        <main className="gutter-x mx-auto max-w-[760px] pt-16">
          <p className="text-[13.5px] text-ink-3">{t("share.loading")}</p>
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
      onNewAudit={() => undefined}
      baseline={null}
      series={[]}
    />
  );
}
