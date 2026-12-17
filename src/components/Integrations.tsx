import { useState } from "react";
import { Download, Mail, Send } from "lucide-react";
import { api, ApiError } from "../api";
import type { T } from "../i18n";
import { saveBlob } from "../lib/pdf";
import { Section } from "./ui";

/**
 * Send one audit's summary to the tools a team already uses.
 *
 * Slack and email send the short summary. Jira, Linear and Asana get a CSV of
 * the open findings for their own importers, so no vendor token is stored on
 * the engine.
 */
export function Integrations({ auditId, t }: { auditId: string; t: T }) {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const describe = (err: unknown) =>
    err instanceof ApiError && err.message
      ? err.message
      : t("integrations.failed");

  const send = async (channel: "slack" | "email") => {
    setBusy(channel);
    setError(null);
    setMessage(null);
    try {
      const result = await api.integration(auditId, channel, email.trim());
      setMessage(
        channel === "slack"
          ? t("integrations.sentSlack")
          : t("integrations.sentEmail").replace(
              "{email}",
              result.destination ?? email.trim(),
            ),
      );
    } catch (err) {
      setError(describe(err));
    } finally {
      setBusy(null);
    }
  };

  const exportTracker = async (channel: "jira" | "linear" | "asana") => {
    setBusy(channel);
    setError(null);
    setMessage(null);
    try {
      const result = await api.integration(auditId, channel);
      if (!result.content || !result.filename) {
        throw new ApiError(t("integrations.failed"));
      }
      const outcome = await saveBlob(
        new Blob([result.content], {
          type: result.contentType ?? "text/csv;charset=utf-8",
        }),
        result.filename,
      );
      if (outcome.kind !== "cancelled") {
        setMessage(
          t("integrations.downloaded").replace("{file}", outcome.filename),
        );
      }
    } catch (err) {
      setError(describe(err));
    } finally {
      setBusy(null);
    }
  };

  return (
    <Section
      title={t("integrations.title")}
      description={t("integrations.description")}
    >
      <div className="grid gap-4 md:grid-cols-2">
        <div className="rounded-[var(--r-control)] border border-line-soft p-4">
          <p className="label mb-2">{t("integrations.summary")}</p>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              className="btn btn-secondary !min-h-[36px] !px-3 text-[13px]"
              disabled={busy !== null}
              onClick={() => void send("slack")}
            >
              <Send size={14} aria-hidden />
              {busy === "slack"
                ? t("integrations.sending")
                : t("integrations.slack")}
            </button>
          </div>
          <div className="mt-3 flex flex-wrap items-end gap-2">
            <label className="min-w-[200px] flex-1">
              <span className="label mb-1 block">
                {t("integrations.email")}
              </span>
              <input
                type="email"
                className="field !min-h-[36px] !py-1.5 text-[13px]"
                placeholder="you@company.com"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                disabled={busy !== null}
              />
            </label>
            <button
              type="button"
              className="btn btn-secondary !min-h-[36px] !px-3 text-[13px]"
              disabled={busy !== null || email.trim() === ""}
              onClick={() => void send("email")}
            >
              <Mail size={14} aria-hidden />
              {busy === "email"
                ? t("integrations.sending")
                : t("integrations.sendEmail")}
            </button>
          </div>
        </div>

        <div className="rounded-[var(--r-control)] border border-line-soft p-4">
          <p className="label mb-2">{t("integrations.trackers")}</p>
          <div className="flex flex-wrap items-center gap-2">
            {(["jira", "linear", "asana"] as const).map((channel) => (
              <button
                key={channel}
                type="button"
                className="btn btn-secondary !min-h-[36px] !px-3 text-[13px]"
                disabled={busy !== null}
                onClick={() => void exportTracker(channel)}
              >
                <Download size={14} aria-hidden />
                {busy === channel
                  ? t("integrations.sending")
                  : t(`integrations.${channel}`)}
              </button>
            ))}
          </div>
          <p className="mt-2 text-[12px] leading-relaxed text-ink-3">
            {t("integrations.trackersHint")}
          </p>
        </div>
      </div>
      {message && (
        <p className="mt-3 text-[12.5px] text-pass" role="status">
          {message}
        </p>
      )}
      {error && (
        <p className="mt-3 text-[12.5px] text-fail" role="status">
          {error}
        </p>
      )}
    </Section>
  );
}
