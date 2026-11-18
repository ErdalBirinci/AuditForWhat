import type { AuditResult } from "../types";
import { FRAMEWORK_SHORT, type T } from "../i18n";
import { readJurisdiction } from "../lib/jurisdiction";
import { Ring, SplitBar, TONE_FILL } from "./charts";

/**
 * What the hosting location decided, in the shape a reader can use.
 *
 * The engine's own paragraph for this section runs to several thousand words:
 * it lists every instrument the hosting presumption excluded, then explains,
 * one by one, what territorial trigger would have pulled each of them in. That
 * is the right text to have on file and the wrong thing to open a section with,
 * because the answer a reader wants is four numbers and a reason per instrument.
 *
 * So the answer comes first — where the service is hosted, how many instruments
 * bind it, how many are cross-references, what is still open inside the binding
 * set — drawn as a composition and a verdict mix, with the instruments
 * themselves as a row of chips. Below it each instrument gets one line: its
 * trigger, with the repeated "reported as a cross-reference" tails trimmed off.
 * The engine's exact wording is still on the page, in its own disclosure, one
 * click further away: a reader arguing with the conclusion needs the engine's
 * words rather than this panel's paraphrase, but nobody needs 6,000 characters
 * of them to find out whether the DSA applies.
 */
export function JurisdictionBlock({
  result,
  t,
}: {
  result: AuditResult;
  t: T;
}) {
  const { territoriality, infrastructure } = result;
  const binding = result.frameworks.filter((framework) => framework.binding);
  const cross = result.frameworks.filter((framework) => !framework.binding);

  const findings = binding.flatMap((framework) => framework.findings);
  const pass = findings.filter((finding) => finding.verdict === "pass").length;
  const warn = findings.filter((finding) => finding.verdict === "warn").length;
  const fail = findings.filter((finding) => finding.verdict === "fail").length;
  const manual = findings.length - pass - warn - fail;
  const open = warn + fail;
  // The share of everything assessed that can actually produce a penalty here.
  const share = Math.round(
    (binding.length / Math.max(1, result.frameworks.length)) * 100,
  );

  const reasoning = result.engine.intelligence?.jurisdictionReasoning ?? "";
  const reading = readJurisdiction(reasoning);

  const hosted = `${infrastructure.country ?? t("verdict.unknown")}${
    infrastructure.countryCode ? ` (${infrastructure.countryCode})` : ""
  }`;
  const declared = territoriality.declaredRegion
    ? t(`region.${territoriality.declaredRegion}`)
    : null;

  // The presumption, said once and with the roll-call of names dropped: those
  // names are the report's cross-reference list, and the count is the point.
  const presumed = t("jurisdiction.presumed")
    .replace("{country}", hosted)
    .replace("{excluded}", String(cross.length))
    .replace("{n}", String(result.frameworks.length));

  const tiles = [
    {
      label: t("jurisdiction.hosted"),
      value: hosted,
      note: `${territoriality.hostingRegion} · ${infrastructure.confidence}`,
    },
    {
      label: t("jurisdiction.bindingCount"),
      value: `${binding.length}`,
      note: t("jurisdiction.ofAssessed").replace(
        "{n}",
        String(result.frameworks.length),
      ),
    },
    {
      label: t("jurisdiction.excludedCount"),
      value: `${cross.length}`,
      note: t("jurisdiction.excludedNote"),
    },
    {
      label: t("jurisdiction.open"),
      value: `${open}`,
      note: t("jurisdiction.openNote")
        .replace("{n}", String(findings.length))
        .replace("{m}", String(binding.length)),
    },
  ];

  return (
    <div className="space-y-6">
      <p className="max-w-[76ch] text-[14px] leading-relaxed text-ink">
        {t("jurisdiction.lead")
          .replace("{country}", hosted)
          .replace("{binding}", String(binding.length))
          .replace("{excluded}", String(cross.length))}
      </p>

      {/* Four numbers, one per question a reader arrives with. */}
      <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {tiles.map((tile) => (
          <div
            key={tile.label}
            className="rounded-[var(--r-control)] border border-line bg-surface p-3.5"
          >
            <dt className="label">{tile.label}</dt>
            <dd className="tabular mt-1.5 text-[19px] font-semibold tracking-[-0.02em]">
              {tile.value}
            </dd>
            <dd className="mt-0.5 text-[12px] leading-snug text-ink-2">
              {tile.note}
            </dd>
          </div>
        ))}
      </dl>

      <div className="grid items-center gap-6 border-t border-line pt-5 md:grid-cols-[auto_1fr]">
        <Ring
          value={share}
          tone="neutral"
          valueText={`${share}%`}
          label={t("jurisdiction.share")}
          caption={t("jurisdiction.shareCaption")
            .replace("{binding}", String(binding.length))
            .replace("{n}", String(result.frameworks.length))}
        />

        <div className="min-w-0">
          <p className="label mb-2.5">{t("jurisdiction.mix")}</p>
          <SplitBar
            caption={t("jurisdiction.mix")}
            segments={[
              { label: t("verdict.pass"), value: pass, tone: "pass" },
              { label: t("verdict.warn"), value: warn, tone: "warn" },
              { label: t("verdict.fail"), value: fail, tone: "fail" },
              { label: t("findings.manual"), value: manual, tone: "neutral" },
            ]}
          />
          <p className="mt-3 max-w-[58ch] text-[12.5px] leading-relaxed text-ink-2">
            {t("jurisdiction.mixNote")
              .replace("{n}", String(binding.length))
              .replace("{open}", String(open))}
          </p>
          {declared && (
            <p className="mt-2 max-w-[58ch] text-[12.5px] leading-relaxed text-ink-2">
              {t("jurisdiction.declared").replace("{region}", declared)}
            </p>
          )}
        </div>
      </div>

      {binding.length > 0 && (
        <div className="border-t border-line pt-5">
          <p className="label mb-2.5">{t("jurisdiction.bindingList")}</p>
          <ul className="flex flex-wrap gap-2" role="list">
            {binding.map((framework) => {
              const tone =
                framework.verdict === "fail"
                  ? "fail"
                  : framework.verdict === "warn"
                    ? "warn"
                    : "pass";
              return (
                <li
                  key={framework.id}
                  className="flex items-center gap-2 rounded-full border border-line bg-surface px-3 py-1.5"
                >
                  <span
                    className="size-2 shrink-0 rounded-full"
                    style={{ background: TONE_FILL[tone] }}
                    aria-hidden
                  />
                  <span className="text-[12.5px] font-medium">
                    {FRAMEWORK_SHORT[
                      framework.id as keyof typeof FRAMEWORK_SHORT
                    ] ?? framework.short}
                  </span>
                  <span className="tabular text-[12px] text-ink-3">
                    {framework.score}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {reasoning ? (
        <details className="group rounded-[var(--r-control)] border border-line-soft bg-surface-2">
          <summary className="cursor-pointer list-none px-4 py-3 text-[13px] font-medium marker:hidden">
            <span className="inline-flex items-center gap-2">
              <span className="text-ink-3 transition-transform group-open:rotate-90">
                ▸
              </span>
              {t("jurisdiction.triggers")}
              <span className="text-[12px] font-normal text-ink-3">
                {t("jurisdiction.triggersCount").replace(
                  "{n}",
                  String(reading.reasons.length),
                )}
              </span>
            </span>
          </summary>
          <div className="space-y-5 border-t border-line-soft px-4 py-4">
            <div>
              <p className="label">{t("jurisdiction.presumedLabel")}</p>
              <p className="mt-1 max-w-[76ch] text-[13px] leading-relaxed text-ink-2">
                {presumed}
              </p>
              {reading.trigger && (
                <p className="mt-2 max-w-[76ch] text-[13px] leading-relaxed text-ink-2">
                  {reading.trigger}
                </p>
              )}
            </div>

            {reading.reasons.length > 0 && (
              <ul className="grid gap-x-8 gap-y-3.5 sm:grid-cols-2">
                {reading.reasons.map((reason) => (
                  <li key={reason.name} className="min-w-0">
                    <p className="text-[12.5px] font-medium">{reason.name}</p>
                    <p className="mt-0.5 text-[12.5px] leading-relaxed text-ink-2">
                      {reason.gist}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </details>
      ) : null}

      {reasoning ? (
        <details className="group rounded-[var(--r-control)] border border-line-soft">
          <summary className="cursor-pointer list-none px-4 py-3 text-[13px] text-ink-2 marker:hidden">
            <span className="inline-flex items-center gap-2">
              <span className="text-ink-3 transition-transform group-open:rotate-90">
                ▸
              </span>
              {t("jurisdiction.exact")}
              <span className="text-[12px] text-ink-3">
                {t("jurisdiction.paragraphs").replace(
                  "{n}",
                  String(reading.paragraphs),
                )}
              </span>
            </span>
          </summary>
          <p className="max-w-[80ch] whitespace-pre-line border-t border-line-soft px-4 py-4 text-[12.5px] leading-[1.8] text-ink-3">
            {reasoning}
          </p>
        </details>
      ) : null}
    </div>
  );
}
