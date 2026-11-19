import { useState, type FormEvent } from "react";
import { api, type VerifyAuditResponse } from "../api";
import type { T } from "../i18n";
import { printedRootMatches } from "../lib/annexRoot";
import { verifyPageBase } from "../lib/verifyLink";
import { KeyValue, Notice, StatusChip } from "./ui";

/**
 * The dossier's integrity, checkable by anyone who holds its id.
 *
 * A customer who receives a PDF in the mail can confirm it is the sealed
 * dossier and not a draft, an edit or somebody else's file: the id from the
 * report goes in, the ledger chain is recomputed from its entries, and the
 * answer is valid or not. The page deliberately shows no findings — the
 * dossier carries those; this proves the dossier is the one that was sealed.
 *
 * It needs the self-hosted auditor to answer. A static host keeps no
 * records, and a frozen "valid" answer would be a claim rather than a
 * recomputation, so the page says so instead of pretending.
 */
export function VerifyView({ t }: { t: T }) {
  const [id, setId] = useState(
    () => new URLSearchParams(window.location.search).get("audit") ?? "",
  );
  /* The root a reader copies off the paper. Optional, and compared on the
     server's answer rather than on anything this page derived. */
  const [root, setRoot] = useState(
    () => new URLSearchParams(window.location.search).get("annex") ?? "",
  );
  const [state, setState] = useState<
    | { status: "idle" }
    | { status: "loading" }
    | { status: "ready"; result: VerifyAuditResponse }
    | { status: "missing" }
  >({ status: "idle" });

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const auditId = id.trim();
    if (!auditId || state.status === "loading") return;
    setState({ status: "loading" });
    try {
      const result = await api.verifyAudit(auditId);
      setState({ status: "ready", result });
    } catch {
      setState({ status: "missing" });
    }
  };

  const rootMatch =
    state.status === "ready"
      ? printedRootMatches(root, state.result.annex?.root ?? null)
      : null;

  return (
    <div className="min-h-screen">
      <main className="gutter-x mx-auto max-w-[760px] pt-16">
        <h1 className="hero-title">{t("verify.title")}</h1>
        <p className="mx-auto mt-4 max-w-[58ch] text-[15.5px] leading-relaxed text-ink-2">
          {t("verify.body")}
        </p>
        <p className="mx-auto mt-3 max-w-[58ch] text-[13px] leading-relaxed">
          <a
            className="underline decoration-line underline-offset-4 hover:text-ink"
            href={`${verifyPageBase()}offline/`}
          >
            {t("verify.offline")}
          </a>
        </p>
        <form onSubmit={submit} className="mx-auto mt-6 max-w-[560px]">
          <label htmlFor="verify-id" className="label mb-1.5 block">
            {t("verify.label")}
          </label>
          <input
            id="verify-id"
            name="verify-id"
            className="field font-mono !text-[13.5px]"
            value={id}
            onChange={(event) => setId(event.target.value)}
            placeholder={t("verify.placeholder")}
            autoComplete="off"
            spellCheck={false}
          />
          <label htmlFor="verify-root" className="label mb-1.5 mt-5 block">
            {t("verify.rootLabel")}
          </label>
          <input
            id="verify-root"
            name="verify-root"
            className="field font-mono !text-[13.5px]"
            value={root}
            onChange={(event) => setRoot(event.target.value)}
            placeholder={t("verify.rootPlaceholder")}
            autoComplete="off"
            spellCheck={false}
          />
          <p className="mt-1.5 text-[12.5px] leading-relaxed text-ink-3">
            {t("verify.rootHint")}
          </p>
          <button
            type="submit"
            className="btn btn-primary mt-4"
            disabled={state.status === "loading" || !id.trim()}
          >
            {state.status === "loading"
              ? t("verify.checking")
              : t("verify.button")}
          </button>
        </form>

        {state.status === "ready" && (
          <div className="panel mx-auto mt-6 max-w-[560px] p-6">
            <div className="flex items-center justify-between gap-4">
              <StatusChip
                ok={state.result.chain.ok}
                yes={t("verify.valid")}
                no={t("verify.invalid")}
              />
              <span className="font-mono text-[12px] text-ink-3">
                {state.result.auditId}
              </span>
            </div>
            <KeyValue
              items={[
                {
                  key: t("verify.target"),
                  value: state.result.target,
                  mono: true,
                },
                { key: t("verify.finished"), value: state.result.finishedAt },
                {
                  key: t("verify.score"),
                  value: `${state.result.overall}/100`,
                },
                {
                  key: t("verify.chain"),
                  value: `${state.result.chain.entries} ${t("verify.entries")}`,
                },
                {
                  key: t("verify.annex"),
                  value:
                    state.result.annex === null
                      ? t("verify.annexNone")
                      : `${state.result.annex.entries} ${t("verify.entries")}`,
                },
                {
                  key: t("verify.annexSeal"),
                  value:
                    state.result.annex === null
                      ? "—"
                      : state.result.annex.intact
                        ? t("verify.annexIntact")
                        : t("verify.annexBroken"),
                },
                ...(state.result.annex === null
                  ? []
                  : [
                      {
                        key: t("verify.annexRoot"),
                        value: `${state.result.annex.root.slice(0, 16)}…`,
                        mono: true,
                      },
                    ]),
              ]}
            />
            {state.result.annex !== null && !state.result.annex.intact && (
              <div className="mt-4">
                <Notice tone="warn">{t("verify.annexBrokenNote")}</Notice>
              </div>
            )}
            {rootMatch !== null && (
              <div className="mt-4">
                <StatusChip
                  ok={rootMatch}
                  yes={t("verify.rootMatches")}
                  no={t("verify.rootDiffers")}
                />
              </div>
            )}
          </div>
        )}
        {state.status === "missing" && (
          <Notice tone="warn">{t("verify.missing")}</Notice>
        )}
      </main>
    </div>
  );
}
