import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Check,
  Loader2,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { api, ApiError } from "../api";
import type {
  Attestation,
  AttestationResult,
  AttestedScore,
  FrameworkAssessment,
  FrameworkId,
  Finding,
} from "../types";
import {
  FRAMEWORK_SHORT,
  severityLabel,
  verdictLabel,
  type Locale,
  type T,
} from "../i18n";
import { Notice, SeverityMark, VERDICT_GLYPH } from "./ui";

/**
 * What a person proved, beside what the machine measured.
 *
 * The register carries controls a crawl cannot decide — whether a DPIA exists,
 * whether the Art. 30 record is kept, whether a key rotation has happened — and
 * a report that shows them as "not evaluated" leaves the reader with a number
 * that is honest about the machine and silent about the work the organisation
 * actually did. The outcome of that work is recorded here, on its own sealed
 * chain, and reported as a second score rather than merged into the first: the
 * record's seal is what makes the evidence checkable, and a human assertion
 * typed a month later must not move a hash the machine signed.
 *
 * The panel is deliberately the only place an attestation can be made. Filing
 * one requires the control, the method that produced it, the sample it was
 * tested on and the person who tested it, because an outcome without those is
 * an opinion, and an opinion with a seal on it is worse than no record at all.
 */

/** The controls a person has to decide, with the framework they belong to. */
type ManualControl = { framework: FrameworkId; finding: Finding };

function manualControls(frameworks: FrameworkAssessment[]): ManualControl[] {
  return frameworks
    .filter((assessment) => assessment.binding)
    .flatMap((assessment) =>
      assessment.findings
        .filter(
          (finding) => finding.manualOnly || finding.verdict === "unknown",
        )
        .map((finding) => ({ framework: assessment.id, finding })),
    );
}

/* Four outcomes, not three. A statute that does not reach this service cannot
   be answered "pass" without claiming work nobody did, and cannot be left
   undecided without the dossier reporting it as a gap forever. "na" carries the
   screening that showed why the duty does not attach. */
const RESULTS: AttestationResult[] = ["pass", "warn", "fail", "na"];

function AttestationRow({
  auditId,
  control,
  entry,
  locale,
  t,
  onChanged,
}: {
  auditId: string;
  control: ManualControl;
  entry: Attestation | null;
  locale: Locale;
  t: T;
  onChanged: (entries: Attestation[], score: AttestedScore) => void;
}) {
  const [open, setOpen] = useState(false);
  const [result, setResult] = useState<AttestationResult>(
    entry?.result ?? "pass",
  );
  const [method, setMethod] = useState(entry?.method ?? "");
  const [sample, setSample] = useState(entry?.sample ?? "");
  const [who, setWho] = useState(entry?.attestedBy ?? "");
  const [note, setNote] = useState(entry?.note ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { finding } = control;
  const complete =
    method.trim() !== "" && sample.trim() !== "" && who.trim() !== "";

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const next = await api.setAttestation(auditId, {
        controlId: finding.id,
        result,
        method,
        sample,
        attestedBy: who,
        note,
      });
      onChanged(next.entries, next.score);
      setOpen(false);
    } catch (err) {
      setError(
        err instanceof ApiError && err.message
          ? err.message
          : t("attestation.failed"),
      );
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    setBusy(true);
    setError(null);
    try {
      const next = await api.clearAttestation(auditId, finding.id);
      onChanged(next.entries, next.score);
      setOpen(false);
      setMethod("");
      setSample("");
      setWho("");
      setNote("");
    } catch (err) {
      setError(
        err instanceof ApiError && err.message
          ? err.message
          : t("attestation.failed"),
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <li className="border-t border-line-soft first:border-t-0">
      <div className="flex flex-wrap items-start gap-3 px-5 py-3.5">
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
            <span className="font-mono text-[11.5px] text-ink-3">
              {finding.id}
            </span>
            <span className="text-[13.5px] font-medium">{finding.title}</span>
          </p>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-ink-2">
            {FRAMEWORK_SHORT[control.framework]} · {finding.article}
            {entry ? (
              <span
                className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10.5px] font-medium uppercase tracking-[0.06em] ${
                  entry.result === "pass"
                    ? "border-pass/30 bg-pass/5 text-pass"
                    : entry.result === "warn"
                      ? "border-warn/30 bg-warn/5 text-warn"
                      : entry.result === "na"
                        ? "border-line-soft bg-surface-2 text-ink-2"
                        : "border-fail/30 bg-fail/5 text-fail"
                }`}
              >
                <Check size={11} aria-hidden />
                {t("attestation.attested")} ·{" "}
                {verdictLabel(locale, entry.result)}
              </span>
            ) : null}
          </p>
          {/* The method and the sample are the two things a later reader can
              repeat, so they are shown even when the row is closed. */}
          {entry && !open ? (
            <p className="mt-1.5 text-[12px] leading-relaxed text-ink-2">
              {entry.method} · {entry.sample}
            </p>
          ) : null}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <SeverityMark
            severity={finding.severity}
            label={severityLabel(locale, finding.severity)}
          />
          <span className={`badge badge-${finding.verdict}`}>
            {VERDICT_GLYPH[finding.verdict]}
            {verdictLabel(locale, finding.verdict)}
          </span>
          <button
            type="button"
            onClick={() => {
              setOpen((v) => !v);
              setError(null);
            }}
            aria-expanded={open}
            className="btn btn-quiet !min-h-[28px] !px-2.5 !py-1 text-[12px]"
          >
            <Plus size={12} aria-hidden />
            {entry ? t("attestation.edit") : t("attestation.add")}
          </button>
        </div>
      </div>

      {open && (
        <div className="grid gap-2.5 bg-surface-2 px-5 pb-4 pt-1 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <p className="label mb-1.5">{t("attestation.result")}</p>
            <div className="flex flex-wrap gap-1.5">
              {RESULTS.map((option) => (
                <button
                  key={option}
                  type="button"
                  aria-pressed={result === option}
                  disabled={busy}
                  onClick={() => setResult(option)}
                  className={`inline-flex items-center gap-1.5 rounded-[var(--r-control)] border px-2.5 py-1 text-[12px] transition-colors ${
                    result === option
                      ? "border-ink-3 bg-surface font-medium text-ink"
                      : "border-line-soft text-ink-2 hover:border-ink-3"
                  }`}
                >
                  {VERDICT_GLYPH[option]}
                  {verdictLabel(locale, option)}
                </button>
              ))}
            </div>
          </div>
          <label className="block">
            <span className="label">{t("attestation.method")}</span>
            <input
              type="text"
              value={method}
              onChange={(event) => setMethod(event.target.value)}
              maxLength={240}
              className="field mt-1 w-full !min-h-[34px] !py-1.5 text-[13px]"
            />
          </label>
          <label className="block">
            <span className="label">{t("attestation.sample")}</span>
            <input
              type="text"
              value={sample}
              onChange={(event) => setSample(event.target.value)}
              maxLength={400}
              className="field mt-1 w-full !min-h-[34px] !py-1.5 text-[13px]"
            />
          </label>
          <label className="block">
            <span className="label">{t("attestation.who")}</span>
            <input
              type="text"
              value={who}
              onChange={(event) => setWho(event.target.value)}
              maxLength={120}
              className="field mt-1 w-full !min-h-[34px] !py-1.5 text-[13px]"
            />
          </label>
          <label className="block">
            <span className="label">{t("attestation.noteField")}</span>
            <input
              type="text"
              value={note}
              onChange={(event) => setNote(event.target.value)}
              maxLength={1000}
              className="field mt-1 w-full !min-h-[34px] !py-1.5 text-[13px]"
            />
          </label>
          <div className="flex flex-wrap items-center gap-2 sm:col-span-2">
            <button
              type="button"
              disabled={busy || !complete}
              onClick={() => void save()}
              className="btn btn-primary !min-h-[32px] !px-3 !py-1 text-[12.5px]"
            >
              {t("attestation.save")}
            </button>
            {entry ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => void remove()}
                className="btn btn-quiet !min-h-[32px] !px-3 !py-1 text-[12.5px]"
              >
                <Trash2 size={12} aria-hidden />
                {t("attestation.remove")}
              </button>
            ) : null}
            {busy && (
              <Loader2
                size={13}
                className="animate-spin text-ink-3"
                aria-hidden
              />
            )}
            {/* The three fields that make the outcome repeatable are the ones
                that gate the button, so a blank attestation cannot be saved. */}
            <span className="text-[11.5px] text-ink-3">
              {complete ? "" : t("attestation.required")}
            </span>
          </div>
          {error && (
            <div className="sm:col-span-2">
              <Notice tone="warn">{error}</Notice>
            </div>
          )}
        </div>
      )}
    </li>
  );
}

export function Attestation({
  auditId,
  frameworks,
  measured,
  locale,
  t,
}: {
  auditId: string;
  frameworks: FrameworkAssessment[];
  /** What the engine measured, before any manual outcome is counted. */
  measured: number;
  locale: Locale;
  t: T;
}) {
  const [entries, setEntries] = useState<Attestation[]>([]);
  const [score, setScore] = useState<AttestedScore | null>(null);
  const [intact, setIntact] = useState<boolean | null>(null);
  const [unavailable, setUnavailable] = useState(false);

  /* Read once per audit. A static build has no store to keep an attestation in,
     so the panel explains that instead of failing on every click; the rest of
     the report is unaffected. */
  useEffect(() => {
    let live = true;
    setUnavailable(false);
    api
      .listAttestations(auditId)
      .then((view) => {
        if (!live) return;
        setEntries(view.entries);
        setScore(view.score);
        setIntact(view.seal?.intact ?? null);
      })
      .catch(() => {
        if (live) setUnavailable(true);
      });
    return () => {
      live = false;
    };
  }, [auditId]);

  const controls = useMemo(() => manualControls(frameworks), [frameworks]);
  const attested = useMemo(
    () => new Map(entries.map((entry) => [entry.controlId, entry])),
    [entries],
  );

  const onChanged = useCallback(
    (nextEntries: Attestation[], nextScore: AttestedScore) => {
      setEntries(nextEntries);
      setScore(nextScore);
      setIntact(true);
    },
    [],
  );

  if (unavailable) {
    return <Notice>{t("attestation.unavailable")}</Notice>;
  }

  const attestedScore = score?.overall ?? measured;
  const pending = score?.manualReview ?? controls.length - entries.length;

  return (
    <div>
      {/* The two numbers are the point of the panel: the measured score is what
          the engine signed, the attested one is the same record with a person's
          evidence counted in. Keeping them apart is what stops a human claim
          from silently becoming part of a machine measurement. */}
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-[var(--r-control)] border border-line-soft p-4">
          <p className="label">{t("attestation.measured")}</p>
          <p className="tabular mt-1 text-[28px] font-semibold leading-none">
            {measured}
            <span className="ml-1 text-[13px] font-normal text-ink-3">
              / 100
            </span>
          </p>
          <p className="mt-1.5 text-[12px] text-ink-2">
            {t("attestation.measuredNote")}
          </p>
        </div>
        <div className="rounded-[var(--r-control)] border border-line-soft p-4">
          <p className="label">{t("attestation.withAttestations")}</p>
          <p className="tabular mt-1 text-[28px] font-semibold leading-none">
            {attestedScore}
            <span className="ml-1 text-[13px] font-normal text-ink-3">
              / 100
            </span>
          </p>
          <p className="mt-1.5 text-[12px] text-ink-2">
            {t("attestation.pending").replace(
              "{n}",
              String(Math.max(0, pending)),
            )}
          </p>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <span
          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11.5px] ${
            intact === false
              ? "border-fail/30 bg-fail/5 text-fail"
              : "border-line-soft text-ink-2"
          }`}
        >
          {intact === false ? (
            <ShieldAlert size={12} aria-hidden />
          ) : (
            <ShieldCheck size={12} aria-hidden />
          )}
          {intact === false ? t("attestation.broken") : t("attestation.intact")}
        </span>
        <span className="text-[12px] text-ink-3">
          {t("attestation.counts")
            .replace("{n}", String(entries.length))
            .replace("{total}", String(controls.length))}
        </span>
      </div>

      {controls.length === 0 ? (
        <p className="py-6 text-center text-[13px] text-ink-2">
          {t("attestation.empty")}
        </p>
      ) : (
        <ul className="mt-4 rounded-[var(--r-control)] border border-line-soft">
          {controls.map((control) => (
            <AttestationRow
              key={control.finding.id}
              auditId={auditId}
              control={control}
              entry={attested.get(control.finding.id) ?? null}
              locale={locale}
              t={t}
              onChanged={onChanged}
            />
          ))}
        </ul>
      )}
    </div>
  );
}
