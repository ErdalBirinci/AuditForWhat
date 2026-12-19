import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";
import {
  BadgeCheck,
  Cookie,
  Eye,
  FileCode2,
  Globe2,
  Landmark,
  Layers,
  Link2,
  Lock,
  Radar,
  ScrollText,
  ShieldAlert,
  CheckCircle2,
  Trash2,
} from "lucide-react";
import type { AuditResult, RestoreRefusal } from "../types";
import {
  api,
  demoCanScan,
  type AuditSummary,
  type DeletionEntry,
  type ShareOptions,
} from "../api";
import { isUnparsableSpam, splitUnparsable } from "../shared/unparsable";
import {
  FRAMEWORK_SHORT,
  LOCALES,
  verdictLabel,
  type Locale,
  type T,
} from "../i18n";
import type { ReportLanguage } from "../shared/reportLanguage";
import {
  DOSSIER_LANGUAGES,
  dossierLanguageLabel,
  type DossierLanguage,
} from "../lib/dossierLanguage";
import type { PdfBranding, SaveOutcome } from "../lib/pdf";
import { endpoint, knownRuntime, probeRuntime } from "../api";
import { authorizationHeader } from "../lib/token";
import { compareAudits } from "../lib/compare";
import { readAnnexForExport } from "../lib/annexFor";
import { gistOf } from "../lib/jurisdiction";
import { diffObservations } from "../shared/drift";
import { AccessibilityDocs } from "./AccessibilityDocs";
import { ObservationDrift } from "./Drift";
import { Comparison } from "./Comparison";
import { Findings } from "./Findings";
import { Attestation } from "./Attestation";
import { FindingsMatrix } from "./FindingsMatrix";
import { PriorityMatrix } from "./PriorityMatrix";
import { EvidenceCaptures } from "./EvidenceCaptures";
import { Evidence } from "./Evidence";
import { Remediation } from "./Remediation";
import { VerdictHero } from "./VerdictHero";
import { AiActBadge } from "./AiActBadge";
import { Overview } from "./Overview";
import { JurisdictionBlock } from "./Jurisdiction";
import {
  KeyValue,
  Meter,
  Notice,
  Section,
  SeverityMark,
  StatusChip,
  Tone,
  VerdictBadge,
} from "./ui";
import {
  CrawlMap,
  PhaseBar,
  Ring,
  SplitBar,
  TONE_FILL,
  Waterfall,
} from "./charts";
import { Masthead } from "./Masthead";
import { GlossaryTerm } from "./Glossary";
import { IntegrityBadge } from "./IntegrityBadge";
import { StickySummary } from "./StickySummary";
import { VerifyFixes } from "./VerifyFixes";
import { Integrations } from "./Integrations";
import { MobileActionBar } from "./MobileActionBar";
import { CompareAudits } from "./CompareAudits";

/**
 * Split an analysis paragraph into its conclusion and its support.
 *
 * The engine writes one paragraph per block. Splitting at the first sentence
 * lets the report set the conclusion larger than the reasoning behind it —
 * an editorial hierarchy that no amount of raw prose can provide. Falls back
 * to presenting everything as the lead if the text has no sentence boundary,
 * so a malformed or single-sentence paragraph is never silently dropped.
 */
function splitLead(text: string): { lead: string; rest: string } {
  const trimmed = text.trim();
  const match = /^([^.!?]+[.!?])[\s]+([\s\S]+)$/.exec(trimmed);
  const lead = match?.[1];
  const rest = match?.[2];
  if (!lead) return { lead: trimmed, rest: "" };
  return { lead: lead.trim(), rest: (rest ?? "").trim() };
}

interface BrandingState {
  title: string;
  accent: string;
  logo: string;
}

const BRANDING_KEY = "auditforwhat:pdf-branding";

function readBranding(): BrandingState {
  const fallback: BrandingState = {
    title: "",
    accent: "#4063de",
    logo: "",
  };
  if (typeof window === "undefined") return fallback;
  try {
    const raw = JSON.parse(window.localStorage.getItem(BRANDING_KEY) ?? "");
    if (!raw || typeof raw !== "object") return fallback;
    const row = raw as Record<string, unknown>;
    return {
      title: typeof row.title === "string" ? row.title.slice(0, 80) : "",
      accent:
        typeof row.accent === "string" && /^#[0-9a-f]{6}$/i.test(row.accent)
          ? row.accent
          : fallback.accent,
      logo:
        typeof row.logo === "string" &&
        /^data:image\/(png|jpeg);base64,/.test(row.logo) &&
        row.logo.length < 500_000
          ? row.logo
          : "",
    };
  } catch {
    return fallback;
  }
}

function FrameworkTile({
  result,
  locale,
  t,
}: {
  result: AuditResult;
  locale: Locale;
  t: T;
}) {
  const binding = result.frameworks.filter((f) => f.binding);
  const excluded = result.frameworks.filter((f) => !f.binding);

  return (
    <div>
      {/* Binding instruments are elevated because they are the ones that can
          produce a penalty. Equal treatment would misrepresent the difference. */}
      {/* One legend for the whole grid: every tile repeats the same four
          verdicts, and a legend per tile would print them four times over. */}
      <ul className="mb-3 flex flex-wrap gap-x-4 gap-y-1.5" role="list">
        {(
          [
            ["pass", t("verdict.pass")],
            ["warn", t("verdict.warn")],
            ["fail", t("verdict.fail")],
            ["neutral", t("findings.manual")],
          ] as const
        ).map(([tone, label]) => (
          <li
            key={tone}
            className="flex items-center gap-1.5 text-[12px] text-ink-2"
          >
            <span
              className="size-2.5 shrink-0 rounded-[3px]"
              style={{ background: TONE_FILL[tone] }}
              aria-hidden
            />
            {label}
          </li>
        ))}
      </ul>
      <div className="grid gap-3 md:grid-cols-2">
        {binding.map((framework) => {
          const tone = Tone({ verdict: framework.verdict });
          // The composition behind the score. The score itself is weighted
          // and says nothing about how many checks are actually outstanding,
          // so the mix is drawn beside it rather than folded into it.
          const counts = {
            pass: framework.findings.filter((f) => f.verdict === "pass").length,
            warn: framework.findings.filter((f) => f.verdict === "warn").length,
            fail: framework.findings.filter((f) => f.verdict === "fail").length,
            manual: framework.needsManualReview,
          };
          return (
            <article
              key={framework.id}
              className="rounded-[var(--r-control)] border border-line bg-surface p-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="text-[14px] font-semibold">
                    <GlossaryTerm id={framework.id} t={t}>
                      {framework.short}
                    </GlossaryTerm>
                  </h3>
                  <p className="mt-0.5 text-[12px] text-ink-2">
                    {framework.citation}
                  </p>
                </div>
                <span
                  className={`tabular text-[19px] font-semibold ${
                    framework.verdict === "fail"
                      ? "text-fail"
                      : framework.verdict === "warn"
                        ? "text-warn"
                        : "text-pass"
                  }`}
                >
                  {framework.score}
                </span>
              </div>
              <div className="mt-3">
                <Meter value={framework.score} tone={tone} />
              </div>
              <div className="mt-3">
                {/* The tile carries no legend of its own; the one above the
                    grid speaks for every bar in it. */}
                <SplitBar
                  caption={framework.short}
                  height={8}
                  showLegend={false}
                  segments={[
                    {
                      label: t("verdict.pass"),
                      value: counts.pass,
                      tone: "pass",
                    },
                    {
                      label: t("verdict.warn"),
                      value: counts.warn,
                      tone: "warn",
                    },
                    {
                      label: t("verdict.fail"),
                      value: counts.fail,
                      tone: "fail",
                    },
                    {
                      label: t("findings.manual"),
                      value: counts.manual,
                      tone: "neutral",
                    },
                  ]}
                />
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <VerdictBadge
                  verdict={framework.verdict}
                  label={verdictLabel(locale, framework.verdict)}
                />
                <span className="text-[12px] text-ink-2">
                  {
                    framework.findings.filter((f) => f.verdict === "fail")
                      .length
                  }{" "}
                  {t("verdict.fail").toLowerCase()} ·{" "}
                  {framework.needsManualReview}{" "}
                  {t("findings.manual").toLowerCase()}
                </span>
              </div>
              <p className="mt-3 text-[12px] leading-relaxed text-ink-2">
                {framework.applicability}
              </p>
            </article>
          );
        })}
      </div>

      {excluded.length > 0 && (
        <div className="mt-5">
          <p className="label mb-1">{t("territoriality.excluded")}</p>
          <p className="mb-2 text-[12px] leading-relaxed text-ink-3">
            {t("territoriality.excludedNote")}
          </p>
          <ul className="divide-y divide-line-soft rounded-[var(--r-control)] border border-line-soft">
            {excluded.map((framework) => {
              /* The same split the jurisdiction panel makes: the trigger is
                 the line, the rest of the engine's reason is behind the row.
                 Sixty full paragraphs were the wall this list used to be. */
              const gist = gistOf(framework.applicability);
              const full = framework.applicability.trim();
              const hasMore = gist !== full;
              return (
                <li key={framework.id}>
                  {hasMore ? (
                    <details className="group">
                      <summary className="flex cursor-pointer list-none items-start gap-2 px-4 py-3 marker:hidden">
                        <span
                          className="mt-[3px] text-[11px] text-ink-3 transition-transform group-open:rotate-90"
                          aria-hidden
                        >
                          ▸
                        </span>
                        <span className="min-w-0">
                          <span className="block text-[13px] font-medium">
                            {framework.name}
                          </span>
                          <span className="mt-0.5 block text-[12.5px] leading-relaxed text-ink-2">
                            {gist}
                          </span>
                        </span>
                      </summary>
                      <p className="px-4 pb-3 pl-[34px] text-[12.5px] leading-relaxed text-ink-3">
                        {full}
                      </p>
                    </details>
                  ) : (
                    <div className="px-4 py-3">
                      <p className="text-[13px] font-medium">
                        {framework.name}
                      </p>
                      <p className="mt-0.5 text-[12.5px] leading-relaxed text-ink-2">
                        {full}
                      </p>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}

/**
 * The store's median, for the one line the dossier prints beside its score.
 *
 * `null` is a real answer, not a failure being swallowed: a static build has no
 * store, and a store with one record has no median worth printing. Both cases
 * mean the same thing to the document — say nothing rather than compare a
 * score to itself.
 */
async function storeBenchmark(): Promise<{
  count: number;
  median: number;
} | null> {
  try {
    const store = await api.distribution();
    return store.count > 1
      ? { count: store.count, median: store.median }
      : null;
  } catch {
    return null;
  }
}

export function Report({
  result,
  restoreRefusals = [],
  priorDeletions = [],
  locale,
  t,
  onNewAudit,
  onDeleted,
  onOpenAudit,
  baseline,
  series,
  shareToken,
  sharePassword,
  sharePolicy,
  history = [],
}: {
  result: AuditResult;
  /**
   * Pictures a restore tried to file into this dossier and the engine would
   * not — recorded beside the record, never inside it, because the seal covers
   * the audit and a note appended to the file would break the hash that makes
   * it checkable. Empty for a dossier nothing was ever aimed at, and then the
   * section is not drawn at all: a heading over nothing reads as "we looked and
   * found nothing", which is a claim this report has no basis to make.
   */
  restoreRefusals?: RestoreRefusal[];
  /**
   * Earlier dossiers of this same site that the engine has removed, newest
   * first — attached by the engine when it reads the record, never sealed into
   * it. Printed for the same reason the refusals are: the reader holding this
   * report a month later is the one who needs to know that an earlier report of
   * their own site once existed and was deleted, because nothing else on the
   * page accounts for that gap. Empty draws no section at all.
   */
  priorDeletions?: DeletionEntry[];
  locale: Locale;
  t: T;
  /**
   * Called once the engine has removed this record, so the console can drop it
   * from the rail and leave the report — the page it is showing no longer exists
   * behind it, and staying on it would offer exports of a record that answers
   * 404.
   */
  onDeleted?: (id: string) => void;
  onNewAudit?: () => void;
  /** Open another stored audit, used after a fix verification creates one. */
  onOpenAudit?: (id: string) => void;
  /** The most recent earlier audit of the same target, when one exists. */
  baseline?: AuditResult | null;
  /** Every stored score for this target, oldest first. */
  series?: { label: string; value: number }[];
  /** The share token this report was opened under, when it came from a link.
   *  It is what lets the pictures load without an operator token. */
  shareToken?: string;
  /** Password for a protected share link, forwarded to capture requests. */
  sharePassword?: string;
  /** Policy the share link carries: download switch and watermark. */
  sharePolicy?: { allowDownload: boolean; watermark?: string | null };
  /** Stored audits, for the any-two comparison screen. */
  history?: AuditSummary[];
}) {
  const {
    headers,
    infrastructure,
    consent,
    accessibility,
    trackers,
    territoriality,
    transparency,
    serviceSurface: surface,
    deepInspection: inspection,
  } = result;
  // Per-page marker readings. Records written before the markers were reduced
  // across the crawl have none, and the table is hidden for them rather than
  // rendering an empty grid.
  const a11yPages = accessibility.pages ?? [];
  // The export used to be `void exportDossier(...)`: any failure became a
  // rejected promise nobody was watching, so a broken export looked exactly
  // like a working one. State is kept so the button can say which it was.
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [shareLink, setShareLink] = useState<string | null>(null);
  /* When the link stops working. Kept beside the link rather than derived from
     it: the engine decides the lifetime, and a date the console computed for
     itself would be a second implementation of the same rule. */
  const [shareExpiresAt, setShareExpiresAt] = useState<string | null>(null);
  const [shareError, setShareError] = useState(false);
  const [shareOptions, setShareOptions] = useState<{
    passwordProtected: boolean;
    allowDownload: boolean;
    watermark: string | null;
  } | null>(null);
  const [shareTtlDays, setShareTtlDays] = useState(90);
  const [sharePasswordInput, setSharePasswordInput] = useState("");
  const [shareAllowDownload, setShareAllowDownload] = useState(true);
  const [shareWatermark, setShareWatermark] = useState("");
  const [branding, setBranding] = useState<BrandingState>(() => readBranding());
  const [brandingError, setBrandingError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const canDownload = sharePolicy?.allowDownload !== false;
  const pdfBranding = useMemo<PdfBranding>(
    () => ({
      title: branding.title.trim() || undefined,
      accentHex: branding.accent || undefined,
      logoDataUrl: branding.logo || undefined,
    }),
    [branding],
  );
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      window.localStorage.setItem(BRANDING_KEY, JSON.stringify(branding));
    } catch {
      // A full quota leaves the in-memory choice in force for this export.
    }
  }, [branding]);
  const [summaryExporting, setSummaryExporting] = useState(false);
  const [demoCopied, setDemoCopied] = useState(false);
  /**
   * What became of the last export.
   *
   * Not the file — the *outcome*. The save dialog runs before the bytes exist
   * and after, so by the time it resolves the download is either on disk or
   * cancelled, and the interface knows which instead of printing a warning and
   * hoping.
   */
  const [saved, setSaved] = useState<SaveOutcome | null>(null);
  /*
   * Deleting the record is the one control on this page that destroys evidence,
   * so it takes two presses: the first arms it, the second does it, and an armed
   * button disarms itself after ten seconds. A single press next to "Export
   * PDF" is a misclick away from an audit that cannot be recovered, and the
   * record is sealed precisely so that nothing can put it back.
   */
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  // An armed button that nobody pressed puts itself away, so an operator who
  // walked away from a half-finished delete does not come back to a live one
  // button away from deleting the record they were reading.
  useEffect(() => {
    if (!confirmingDelete || deleting) return;
    const timer = window.setTimeout(() => setConfirmingDelete(false), 10_000);
    return () => window.clearTimeout(timer);
  }, [confirmingDelete, deleting]);
  // The one outcome where the page still owns the byte source is a URL it has
  // to give back, so it is tracked outside render to be revocable on unmount
  // or when a later export supersedes it.
  const offeredUrl = useRef<string | null>(null);

  const releaseOffered = useCallback(() => {
    if (offeredUrl.current) {
      URL.revokeObjectURL(offeredUrl.current);
      offeredUrl.current = null;
    }
  }, []);

  /* Delivery sits beside export with its own state because the two fail
     differently. An export that vanishes is visible at once — the file is not
     in the folder. A delivery that vanishes is not: the customer simply never
     writes back. So this keeps an address, a busy flag and a result the
     operator has to read rather than infer. */
  const [deliveryEmail, setDeliveryEmail] = useState("");
  const [sending, setSending] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [sendError, setSendError] = useState<string | null>(null);

  /* The start screen hides its form where no server answers, and this panel is
     the same promise to someone who reached a report through the bundled
     sample. A Send button that ends in a 404 is the failure the whole runtime
     branch exists to prevent, so it is not offered at all. */
  const [canDeliver, setCanDeliver] = useState(
    () => !shareToken && knownRuntime() === "live",
  );
  useEffect(() => {
    // A shared report has no operator controls and must not probe `/api/health`
    // for a runtime it never uses; its open data comes from the share routes.
    if (shareToken || canDeliver) return;
    let alive = true;
    void probeRuntime().then((runtime) => {
      if (alive) setCanDeliver(runtime === "live");
    });
    return () => {
      alive = false;
    };
  }, [canDeliver, shareToken]);

  /**
   * The manual annex, asked for at export time rather than held in state.
   *
   * The panel above reads it too, but that read belongs to the panel, and the
   * dossier must be built from the annex as the engine holds it now: an entry
   * filed in another tab a minute ago belongs in the file being printed. The
   * bundled sample has no engine to ask and exports without one. A live engine
   * that cannot be asked does not stop the export either: the dossier is
   * printed with a line saying the annex was not read, because a button that
   * dies on a 404 leaves the operator with no document at all. See
   * readAnnexForExport.
   */
  const annexFor = useCallback(
    () =>
      readAnnexForExport(canDeliver && !shareToken, () =>
        api.listAttestations(result.id),
      ),
    [canDeliver, result.id, shareToken],
  );

  /*
   * The language this dossier was bought in.
   *
   * A customer who pays for a German report is not served by a PDF that comes
   * out in whatever language the operator's console was last set to, and the
   * console cannot know which language was bought unless it asks. The engine
   * learned it from the payment webhook, so it is asked once per record.
   *
   * A failed read is silence rather than an error banner: it falls back to the
   * console's own language, which is the behaviour that existed before any of
   * this, and a warning about an order lookup would be noise on every dossier
   * that was never sold.
   */
  const [orderedIn, setOrderedIn] = useState<{
    language: ReportLanguage;
    orderedAt: string;
  } | null>(null);
  useEffect(() => {
    if (!canDeliver || shareToken) {
      setOrderedIn(null);
      return;
    }
    let alive = true;
    void api
      .orderedLanguage(result.canonicalUrl || result.target)
      .then((row) => {
        if (!alive) return;
        setOrderedIn(
          row ? { language: row.language, orderedAt: row.orderedAt } : null,
        );
      })
      .catch(() => {
        if (alive) setOrderedIn(null);
      });
    return () => {
      alive = false;
    };
  }, [canDeliver, result.canonicalUrl, result.target, shareToken]);
  /* Set when the operator decides this copy should read like the console
     rather than like the order. Deliberately not remembered: the next record
     they open asks the same question again, because the next record is
     somebody else's order. */
  const [printInConsoleLanguage, setPrintInConsoleLanguage] = useState(false);
  /**
   * An explicit choice of dossier language for this copy.
   *
   * Separate from the order: an operator printing a copy for a German lawyer,
   * or a Turkish client whose order was placed in English, should not have to
   * edit the order to get the cover and headings in the right language. Null
   * means "follow the order, then the console", which is the old behaviour.
   */
  const [dossierLanguage, setDossierLanguage] =
    useState<DossierLanguage | null>(null);
  /** The language every export and delivery below is built in. */
  const printLocale: Locale =
    orderedIn && !printInConsoleLanguage ? orderedIn.language : locale;
  const printLanguage = dossierLanguage ?? printLocale;

  /**
   * Mail the dossier the operator has just been looking at.
   *
   * The bytes are built here rather than requested from the server, for the
   * same reason the download is: jsPDF is already warm in this page, and the
   * file that gets attached is then provably the file that was on screen.
   * Asking the server to rebuild would allow the two to disagree, on a
   * document someone paid to have sent to them.
   */
  const deliver = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    if (sending) return;
    const email = deliveryEmail.trim();
    if (!email) return;

    setSending(true);
    setSendError(null);
    setSentTo(null);
    try {
      const { dossierAttachment } = await import("../lib/pdf");
      const annex = await annexFor();
      const attachment = await dossierAttachment(
        result,
        printLanguage,
        restoreRefusals,
        baseline ?? null,
        await storeBenchmark(),
        priorDeletions,
        annex.annex,
        annex.unreadable,
        pdfBranding,
      );
      const response = await fetch(endpoint("/api/deliver"), {
        method: "POST",
        headers: {
          "content-type": "application/json",
          ...authorizationHeader(),
        },
        body: JSON.stringify({
          auditId: result.id,
          email,
          // The attachment was built in `printLocale`; sending it is the whole
          // job here — the engine does not rebuild the file.
          pdf: attachment.base64,
        }),
      });
      const payload = (await response.json().catch(() => null)) as {
        error?: string;
      } | null;
      if (!response.ok || !payload) {
        throw new Error(
          payload?.error ?? `The service answered ${response.status}.`,
        );
      }
      setSentTo(email);
    } catch (error) {
      setSendError(error instanceof Error ? error.message : String(error));
    } finally {
      setSending(false);
    }
  };

  // Warm the PDF library once the report is on screen rather than when the
  // button is pressed. See warmPdf(): loading it on click puts the download
  // outside the user gesture, and Chrome drops the file without a word.
  useEffect(() => {
    const timer = window.setTimeout(
      () => void import("../lib/pdf").then((m) => m.warmPdf()),
      1200,
    );
    return () => {
      window.clearTimeout(timer);
      releaseOffered();
    };
  }, [releaseOffered]);
  /** Export the full dossier. Shared by the desktop action row and the mobile bar. */
  const runExport = useCallback(() => {
    setExporting(true);
    setExportError(null);
    releaseOffered();
    setSaved(null);
    Promise.all([
      import("../lib/pdf"),
      shareToken ? Promise.resolve(null) : storeBenchmark(),
      annexFor(),
    ])
      .then(([{ exportDossier }, benchmark, annex]) =>
        exportDossier(
          result,
          printLanguage,
          restoreRefusals,
          baseline ?? null,
          benchmark,
          priorDeletions,
          shareToken,
          annex.annex,
          annex.unreadable,
          pdfBranding,
        ),
      )
      .then((outcome) => {
        setExporting(false);
        if (outcome.kind !== "cancelled") {
          if (outcome.kind === "offered") offeredUrl.current = outcome.url;
          setSaved(outcome);
        }
      })
      .catch((err: unknown) => {
        setExporting(false);
        setExportError(err instanceof Error ? err.message : String(err));
      });
  }, [
    annexFor,
    baseline,
    pdfBranding,
    printLanguage,
    priorDeletions,
    releaseOffered,
    result,
    restoreRefusals,
    shareToken,
  ]);

  /** Export the one-page executive summary. */
  const runSummaryExport = useCallback(() => {
    setSummaryExporting(true);
    setExportError(null);
    releaseOffered();
    setSaved(null);
    void import("../lib/pdf")
      .then(({ exportExecutiveSummary }) =>
        exportExecutiveSummary(result, printLanguage, pdfBranding),
      )
      .then((outcome) => {
        setSummaryExporting(false);
        if (outcome.kind !== "cancelled") {
          if (outcome.kind === "offered") offeredUrl.current = outcome.url;
          setSaved(outcome);
        }
      })
      .catch((err: unknown) => {
        setSummaryExporting(false);
        setExportError(err instanceof Error ? err.message : String(err));
      });
  }, [pdfBranding, printLanguage, releaseOffered, result]);

  /** Create or revoke the read-only share link. */
  const toggleShare = useCallback(() => {
    setCopied(false);
    if (shareLink) {
      void api
        .revokeShare(result.id)
        .catch(() => undefined)
        .finally(() => {
          setShareLink(null);
          setShareExpiresAt(null);
          setShareOptions(null);
          setSharePasswordInput("");
        });
      return;
    }
    setShareError(false);
    const options: ShareOptions = { ttlDays: shareTtlDays };
    if (sharePasswordInput.length > 0) options.password = sharePasswordInput;
    if (!shareAllowDownload) options.allowDownload = false;
    if (shareWatermark.trim()) options.watermark = shareWatermark.trim();
    void api
      .createShare(result.id, options)
      .then((outcome) => {
        setShareLink(`${window.location.origin}${outcome.path}`);
        setShareExpiresAt(outcome.expiresAt ?? null);
        setShareOptions(outcome.options ?? null);
        setSharePasswordInput("");
      })
      .catch(() => setShareError(true));
  }, [
    result.id,
    shareAllowDownload,
    shareLink,
    sharePasswordInput,
    shareTtlDays,
    shareWatermark,
  ]);

  const demoLink =
    typeof window !== "undefined" && demoCanScan()
      ? `${window.location.origin}${window.location.pathname}?audit=${encodeURIComponent(result.id)}`
      : null;

  const summary = splitLead(result.engine.intelligence?.summary ?? "");
  const diff = useMemo(
    () => (baseline ? compareAudits(baseline, result) : null),
    [baseline, result],
  );
  const baselineLabel = baseline
    ? new Date(baseline.finishedAt).toLocaleDateString(locale, {
        dateStyle: "long",
      })
    : "";
  // The target, spelled the way a filename can carry it.
  const a11ySlug = result.canonicalUrl
    .replace(/^https?:\/\//, "")
    .replace(/[^a-z0-9.-]+/gi, "-")
    .replace(/-+$/, "");
  // The same two records read a second time, at the level of what the site
  // loads and sends rather than at the level of the controls: see Drift.tsx.
  const observationDrift = useMemo(
    () => (baseline ? diffObservations(baseline, result) : []),
    [baseline, result],
  );
  // Shown as its own section only when there is something in it. An empty
  // "captures" panel would read as a failure rather than as a switch being off.
  const hasCaptures = result.crawl.pages.some((page) => page.screenshot);
  // The audit's own telemetry, which the report otherwise leaves on the floor:
  // which pages were reached and in what state, and where the seconds went.
  const phaseSegments = result.phases
    .filter((phase) => phase.startedAt && phase.finishedAt)
    .map((phase) => ({
      label: t(`phase.${phase.id}`),
      ms: Math.max(
        0,
        Date.parse(phase.finishedAt as string) -
          Date.parse(phase.startedAt as string),
      ),
    }))
    .filter((segment) => segment.ms > 0);
  const waterfallEntries = result.timeline
    .map((entry) => ({
      at: Date.parse(entry.at),
      label: entry.url,
      method: entry.method,
      status: entry.status,
      ms: entry.ms,
      bytes: entry.bytes,
      outcome: entry.outcome,
    }))
    .filter((entry) => Number.isFinite(entry.at))
    .sort((a, b) => a.at - b.at);

  /* The security.txt row, bounded at the render. The record holds whatever
     the engine saw: a path and one or two field problems for a normal file,
     and for a hostile one the pre-cap flood — 1,444 "Unparsable line:"
     entries in the stored example, which made this one row 31,000 pixels
     tall. Field problems come out whole; flood lines give way to two
     samples and an exact count, because a column nobody can finish reading
     conveys less than a bounded one. */
  const securityTxt = headers.securityTxt;
  const securityTxtIssues = splitUnparsable(securityTxt.issues);
  const securityTxtSamples = securityTxt.issues
    .filter(isUnparsableSpam)
    .slice(0, 2);
  const securityTxtRest = securityTxtIssues.dropped - securityTxtSamples.length;
  const securityTxtValue = securityTxt.valid ? (
    <>
      {securityTxt.foundAt} — {t("headers.valid")}
    </>
  ) : (
    <span className="block space-y-1">
      {securityTxt.foundAt ? (
        <span className="block break-all font-mono text-[11.5px] text-ink-3">
          {securityTxt.foundAt}
        </span>
      ) : null}
      {securityTxtIssues.real.length + securityTxtSamples.length > 0 ? (
        <ul className="space-y-1">
          {[...securityTxtIssues.real, ...securityTxtSamples].map(
            (issue, index) => (
              <li key={index} className="flex gap-2">
                <span
                  className="mt-[7px] h-1 w-1 shrink-0 rounded-full bg-ink-3"
                  aria-hidden="true"
                />
                <span className="min-w-0 break-words">{issue}</span>
              </li>
            ),
          )}
        </ul>
      ) : null}
      {securityTxtRest > 0 ? (
        <span className="block text-ink-3">
          {t("common.more").replace("{n}", String(securityTxtRest))}
        </span>
      ) : null}
    </span>
  );

  const headerRows = [
    {
      key: "HTTPS",
      value: headers.https ? t("headers.present") : t("headers.absent"),
    },
    {
      key: t("headers.hsts"),
      value: headers.hsts.present
        ? (headers.hsts.value ?? t("headers.present"))
        : t("headers.absent"),
    },
    {
      key: t("headers.csp"),
      value: headers.csp.present
        ? `${headers.csp.value?.slice(0, 160) ?? t("headers.present")}${headers.csp.unsafeInline ? " — includes 'unsafe-inline'" : ""}`
        : t("headers.absent"),
    },
    {
      key: t("headers.xfo"),
      value: headers.xFrameOptions.value ?? t("headers.absent"),
    },
    {
      key: t("headers.referrer"),
      value: headers.referrerPolicy.value ?? t("headers.absent"),
    },
    {
      key: t("headers.xcto"),
      value: headers.xContentTypeOptions.value ?? t("headers.absent"),
    },
    {
      key: t("headers.permissions"),
      value: headers.permissionsPolicy.present
        ? t("headers.present")
        : t("headers.absent"),
    },
    {
      key: t("headers.cookies"),
      value: `${headers.setCookie.count}${headers.setCookie.secure ? " · Secure" : ""}${headers.setCookie.httpOnly ? " · HttpOnly" : ""}${headers.setCookie.sameSite ? ` · SameSite=${headers.setCookie.sameSite}` : ""}`,
    },
    {
      key: t("headers.securityTxt"),
      value: securityTxtValue,
    },
  ];

  /*
   * The three leakage measurements, side by side.
   *
   * They ask one question — did the site act before it had permission — through
   * the three channels a visitor can use: none, the decline control, and the
   * browser's own opt-out header. Kept together because a site can pass one and
   * fail the next, and a reader who sees only the passing one draws the wrong
   * conclusion about the whole.
   */
  const gpcReading = consent.timing?.gpc ?? null;
  const leakRows: {
    label: string;
    requests: string[];
    cookies: string[];
    note: string | null;
  }[] = [
    {
      label: t("leak.before"),
      requests: consent.timing?.firedBeforeConsent ?? [],
      cookies: consent.preConsentCookies.map((cookie) => cookie.name),
      note: null,
    },
    {
      label: t("leak.afterReject"),
      requests: consent.timing?.reject?.firedAfterReject ?? [],
      cookies: [],
      note:
        consent.timing?.reject && consent.timing.reject.clicked === false
          ? t("leak.unmeasured")
          : null,
    },
    {
      label: t("leak.gpc"),
      requests: gpcReading?.requests ?? [],
      cookies: gpcReading?.cookies ?? [],
      note: !gpcReading
        ? t("leak.unmeasured")
        : gpcReading.honored
          ? t("leak.gpcHonored")
          : (consent.gpcSupported
              ? t("leak.gpcIgnored")
              : t("leak.gpcUnpromised")
            )
              .replace("{n}", String(gpcReading.requests.length))
              .replace("{m}", String(gpcReading.cookies.length)),
    },
  ];

  return (
    <div className="space-y-5 pb-24 md:pb-0">
      {sharePolicy?.watermark && (
        <div className="share-watermark" aria-hidden="true">
          {Array.from({ length: 18 }, (_, index) => (
            <span key={index}>{sharePolicy.watermark}</span>
          ))}
        </div>
      )}
      <h1 className="sr-only">
        {t("report.heading").replace("{target}", result.target)}
      </h1>
      <StickySummary
        result={result}
        baseline={baseline}
        locale={locale}
        t={t}
      />
      <Masthead result={result} locale={locale} t={t} />
      <VerdictHero result={result} locale={locale} t={t} />
      <IntegrityBadge result={result} t={t} shareToken={shareToken} />

      {/* Score, then what it is made of, then the actions on it. */}
      <Overview result={result} t={t} />

      {diff && (
        <Comparison
          diff={diff}
          series={series ?? []}
          baselineLabel={baselineLabel}
          locale={locale}
          t={t}
        />
      )}

      {diff && <ObservationDrift entries={observationDrift} t={t} />}

      {history.length >= 2 && (
        <CompareAudits history={history} locale={locale} t={t} />
      )}

      {!demoCanScan() && !shareToken && (
        <VerifyFixes auditId={result.id} onOpenAudit={onOpenAudit} t={t} />
      )}

      {/* The two documents a customer publishes, from the same measurement.
          Only where a server answers: the sample record has an audit, not an
          engine to generate a conformance table from. */}
      <AccessibilityDocs
        auditId={result.id}
        slug={a11ySlug}
        provider={result.provider?.name ?? null}
        enabled={canDeliver && !shareToken}
        t={t}
      />

      {/*
        The order's language, said out loud before anything is exported.

        The PDF follows what was bought while the console stays in the
        operator's own language, which means the two disagree on purpose — and
        a document that silently disagrees with the screen it was made from is
        how the wrong language gets mailed to a client. So the difference is
        stated, and the operator can take the console's language for this copy
        instead.
      */}
      {orderedIn && (
        <Notice tone={printInConsoleLanguage ? "warn" : "info"}>
          <strong className="mr-1.5">
            {t("order.language.title").replace(
              "{language}",
              LOCALES.find((entry) => entry.id === orderedIn.language)
                ?.native ?? orderedIn.language,
            )}
          </strong>
          {(printInConsoleLanguage
            ? t("order.language.bodyOwn")
            : t("order.language.body")
          ).replace(
            "{language}",
            LOCALES.find((entry) => entry.id === orderedIn.language)?.native ??
              orderedIn.language,
          )}{" "}
          <button
            type="button"
            className="btn btn-quiet !ml-1 !min-h-[26px] !px-2 text-[12px] underline underline-offset-2"
            onClick={() => setPrintInConsoleLanguage((current) => !current)}
          >
            {printInConsoleLanguage
              ? t("order.language.restore")
              : t("order.language.override")}
          </button>
        </Notice>
      )}

      <label className="mb-2 flex items-center gap-2 text-[12.5px] text-ink-2">
        {t("action.dossierLanguage")}
        <select
          className="field !w-auto !py-1.5 !text-[12.5px]"
          value={dossierLanguage ?? ""}
          onChange={(event) =>
            setDossierLanguage(
              (event.target.value || null) as DossierLanguage | null,
            )
          }
        >
          <option value="">
            {t("action.dossierLanguageAuto").replace(
              "{language}",
              dossierLanguageLabel(printLocale as DossierLanguage),
            )}
          </option>
          {DOSSIER_LANGUAGES.map((entry) => (
            <option key={entry.id} value={entry.id}>
              {entry.native}
            </option>
          ))}
        </select>
      </label>

      <div id="actions" className="flex flex-wrap gap-2">
        {canDownload && (
          <>
            <button
              type="button"
              disabled={exporting}
              onClick={runExport}
              className="btn btn-primary"
            >
              <FileCode2 size={15} aria-hidden />
              {exporting ? t("action.exporting") : t("action.exportPdf")}
            </button>
            <button
              type="button"
              disabled={summaryExporting}
              onClick={runSummaryExport}
              className="btn btn-secondary"
            >
              {summaryExporting
                ? t("action.exporting")
                : t("action.exportSummary")}
            </button>
            <button
              type="button"
              onClick={() => {
                releaseOffered();
                setExportError(null);
                void import("../lib/pdf")
                  .then(({ exportJson }) => exportJson(result))
                  .then((outcome) => {
                    if (outcome.kind !== "cancelled") {
                      if (outcome.kind === "offered")
                        offeredUrl.current = outcome.url;
                      setSaved(outcome);
                    }
                  })
                  .catch((err: unknown) => {
                    setExportError(
                      err instanceof Error ? err.message : String(err),
                    );
                  });
              }}
              className="btn btn-secondary"
            >
              {t("action.exportJson")}
            </button>
            {/* The same findings as a spreadsheet: the format the client's engineer
            sorts, filters and pastes into a tracker, which is the step after
            reading the PDF and the one where transcription errors enter. */}
            <button
              type="button"
              onClick={() => {
                releaseOffered();
                setExportError(null);
                void import("../lib/csv")
                  .then(({ exportFindingsCsv }) => exportFindingsCsv(result))
                  .then((outcome) => {
                    if (outcome.kind !== "cancelled") {
                      if (outcome.kind === "offered")
                        offeredUrl.current = outcome.url;
                      setSaved(outcome);
                    }
                  })
                  .catch((err: unknown) => {
                    setExportError(
                      err instanceof Error ? err.message : String(err),
                    );
                  });
              }}
              className="btn btn-secondary"
            >
              {t("action.exportCsv")}
            </button>
          </>
        )}
        {!shareToken && (
          <button
            type="button"
            onClick={toggleShare}
            className="btn btn-secondary"
          >
            <Link2 size={15} aria-hidden />
            {shareLink ? t("share.revoke") : t("share.action")}
          </button>
        )}
        {demoLink && !shareToken && (
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => {
              void navigator.clipboard
                ?.writeText(demoLink)
                .then(() => setDemoCopied(true))
                .catch(() => setDemoCopied(false));
            }}
          >
            <Link2 size={15} aria-hidden />
            {demoCopied ? t("demo.copied") : t("demo.copyLink")}
          </button>
        )}
        {onNewAudit && (
          <button type="button" onClick={onNewAudit} className="btn btn-quiet">
            {t("action.newAudit")}
          </button>
        )}
      </div>

      {!shareToken && !shareLink && (
        <details className="panel p-4">
          <summary className="cursor-pointer text-[13px] font-medium">
            {t("share.options")}
          </summary>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <label>
              <span className="label mb-1.5 block">{t("share.ttl")}</span>
              <select
                className="field !min-h-[38px] !py-1.5 text-[13px]"
                value={shareTtlDays}
                onChange={(event) =>
                  setShareTtlDays(Number(event.target.value))
                }
              >
                {[7, 30, 90, 365].map((days) => (
                  <option key={days} value={days}>
                    {t("share.days").replace("{n}", String(days))}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span className="label mb-1.5 block">
                {t("share.passwordOptional")}
              </span>
              <input
                type="password"
                autoComplete="new-password"
                className="field !min-h-[38px] !py-1.5 text-[13px]"
                value={sharePasswordInput}
                maxLength={100}
                onChange={(event) => setSharePasswordInput(event.target.value)}
                placeholder={t("share.passwordPlaceholder")}
              />
            </label>
            <label>
              <span className="label mb-1.5 block">{t("share.watermark")}</span>
              <input
                type="text"
                className="field !min-h-[38px] !py-1.5 text-[13px]"
                value={shareWatermark}
                maxLength={120}
                onChange={(event) => setShareWatermark(event.target.value)}
                placeholder={t("share.watermarkPlaceholder")}
              />
            </label>
            <label className="flex items-start gap-2 self-end pb-2 text-[12.5px]">
              <input
                type="checkbox"
                className="mt-0.5 size-4 accent-[var(--color-accent)]"
                checked={shareAllowDownload}
                onChange={(event) =>
                  setShareAllowDownload(event.target.checked)
                }
              />
              <span>{t("share.allowDownload")}</span>
            </label>
          </div>
          <p className="mt-2 text-[12px] leading-relaxed text-ink-3">
            {t("share.optionsHint")}
          </p>
        </details>
      )}

      {!shareToken && canDownload && (
        <details className="panel p-4">
          <summary className="cursor-pointer text-[13px] font-medium">
            {t("branding.title")}
          </summary>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <label>
              <span className="label mb-1.5 block">
                {t("branding.reportTitle")}
              </span>
              <input
                type="text"
                className="field !min-h-[38px] !py-1.5 text-[13px]"
                value={branding.title}
                maxLength={80}
                onChange={(event) =>
                  setBranding((current) => ({
                    ...current,
                    title: event.target.value,
                  }))
                }
                placeholder={t("branding.reportTitlePlaceholder")}
              />
            </label>
            <label>
              <span className="label mb-1.5 block">{t("branding.accent")}</span>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  className="h-10 w-14 rounded border border-line bg-surface p-1"
                  value={branding.accent}
                  onChange={(event) =>
                    setBranding((current) => ({
                      ...current,
                      accent: event.target.value,
                    }))
                  }
                  aria-label={t("branding.accent")}
                />
                <span className="font-mono text-[12px] text-ink-2">
                  {branding.accent}
                </span>
              </div>
            </label>
            <div className="sm:col-span-2">
              <span className="label mb-1.5 block">{t("branding.logo")}</span>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  id="pdf-branding-logo"
                  type="file"
                  accept="image/png,image/jpeg"
                  className="sr-only"
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    event.target.value = "";
                    if (!file) return;
                    if (!["image/png", "image/jpeg"].includes(file.type)) {
                      setBrandingError(t("branding.logoType"));
                      return;
                    }
                    if (file.size > 250 * 1024) {
                      setBrandingError(t("branding.logoSize"));
                      return;
                    }
                    const reader = new FileReader();
                    reader.onload = () => {
                      if (typeof reader.result === "string") {
                        setBranding((current) => ({
                          ...current,
                          logo: reader.result as string,
                        }));
                        setBrandingError(null);
                      }
                    };
                    reader.onerror = () =>
                      setBrandingError(t("branding.logoRead"));
                    reader.readAsDataURL(file);
                  }}
                />
                <label
                  htmlFor="pdf-branding-logo"
                  className="btn btn-secondary !min-h-[36px] !px-3 text-[13px]"
                >
                  {t("branding.chooseLogo")}
                </label>
                {branding.logo && (
                  <>
                    <img
                      src={branding.logo}
                      alt=""
                      className="h-9 max-w-[140px] rounded border border-line-soft bg-white object-contain p-1"
                    />
                    <button
                      type="button"
                      className="btn btn-quiet !min-h-[36px] !px-3 text-[12.5px]"
                      onClick={() =>
                        setBranding((current) => ({ ...current, logo: "" }))
                      }
                    >
                      {t("branding.removeLogo")}
                    </button>
                  </>
                )}
              </div>
              {brandingError && (
                <p className="mt-1.5 text-[12px] text-fail" role="status">
                  {brandingError}
                </p>
              )}
              <p className="mt-1.5 text-[12px] text-ink-3">
                {t("branding.logoHint")}
              </p>
            </div>
          </div>
        </details>
      )}

      {/* Apart from the exports, and behind its own confirmation: this is the
          only control on the page that removes the record rather than reading
          it, and the engine keeps the deletion in its trail either way. */}
      {onDeleted && canDeliver && (
        <div className="flex flex-wrap items-center gap-2 border-t border-line-soft pt-3">
          {!confirmingDelete ? (
            <button
              type="button"
              className="btn btn-quiet text-fail"
              onClick={() => {
                setDeleteError(null);
                setConfirmingDelete(true);
              }}
            >
              <Trash2 size={14} aria-hidden />
              {t("action.deleteRecord")}
            </button>
          ) : (
            <>
              <span className="text-[12.5px] text-ink-2">
                {t("delete.confirm")}
              </span>
              <button
                type="button"
                className="btn btn-primary"
                disabled={deleting}
                onClick={() => {
                  setDeleting(true);
                  setDeleteError(null);
                  api
                    .deleteAudit(result.id)
                    .then(() => {
                      setDeleting(false);
                      setConfirmingDelete(false);
                      onDeleted(result.id);
                    })
                    .catch((err: unknown) => {
                      setDeleting(false);
                      setDeleteError(
                        err instanceof Error ? err.message : String(err),
                      );
                    });
                }}
              >
                <Trash2 size={14} aria-hidden />
                {deleting ? t("delete.working") : t("delete.action")}
              </button>
              <button
                type="button"
                className="btn btn-quiet"
                disabled={deleting}
                onClick={() => setConfirmingDelete(false)}
              >
                {t("delete.cancel")}
              </button>
            </>
          )}
          {deleteError && (
            <span className="text-[12.5px] text-fail">{deleteError}</span>
          )}
        </div>
      )}

      {/* The share link, once created: what it grants, how to take it back. The
          warning is part of the control, not a footnote — a link that opens a
          dossier is a decision the reader should make with the scope in view. */}
      {shareLink && (
        <div className="panel mt-4 p-5">
          <p className="text-[13px] leading-relaxed text-ink-2">
            {t("share.created")}
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <input
              readOnly
              value={shareLink}
              onFocus={(event) => event.target.select()}
              className="field min-w-0 flex-1 font-mono !text-[12.5px]"
              aria-label={t("share.action")}
            />
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                void navigator.clipboard
                  ?.writeText(shareLink)
                  .then(() => setCopied(true))
                  .catch(() => setCopied(false));
              }}
            >
              {copied ? t("share.copied") : t("share.copy")}
            </button>
            <button
              type="button"
              className="btn btn-quiet"
              onClick={() => {
                void api
                  .revokeShare(result.id)
                  .catch(() => undefined)
                  .finally(() => {
                    setShareLink(null);
                    setShareExpiresAt(null);
                  });
              }}
            >
              {t("share.revoke")}
            </button>
          </div>
          {shareExpiresAt && (
            <p className="mt-2 text-[12px] text-ink-2">
              {t("share.expires").replace(
                "{date}",
                new Date(shareExpiresAt).toLocaleDateString(locale),
              )}
            </p>
          )}
          {shareOptions && (
            <p className="mt-1 text-[12px] text-ink-2">
              {[
                shareOptions.passwordProtected ? t("share.optPassword") : null,
                shareOptions.allowDownload ? null : t("share.optNoDownload"),
                shareOptions.watermark
                  ? t("share.optWatermark").replace(
                      "{text}",
                      shareOptions.watermark,
                    )
                  : null,
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
          )}
        </div>
      )}
      {shareError && !shareLink && (
        <Notice tone="warn">{t("share.unavailable")}</Notice>
      )}

      {demoLink && (
        <div className="panel p-4">
          <p className="label mb-1">{t("demo.linkTitle")}</p>
          <p className="text-[12.5px] leading-relaxed text-ink-2">
            {t("demo.linkBody")}
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <input
              readOnly
              value={demoLink}
              onFocus={(event) => event.target.select()}
              className="field min-w-0 flex-1 font-mono !text-[12px]"
              aria-label={t("demo.linkTitle")}
            />
            <button
              type="button"
              className="btn btn-secondary !min-h-[34px] !px-3 text-[12.5px]"
              onClick={() => {
                void navigator.clipboard
                  ?.writeText(demoLink)
                  .then(() => setDemoCopied(true))
                  .catch(() => setDemoCopied(false));
              }}
            >
              {demoCopied ? t("demo.copied") : t("share.copy")}
            </button>
          </div>
        </div>
      )}

      {/* One line for a file on disk, one for a file merely offered. The
          second only appears on the anchor path, where the page cannot tell
          the difference between "saved" and "silently dropped" — the message
          used to be unconditional, which trained every reader to see a
          successful export as a failed one. */}
      {saved?.kind === "saved" && (
        <p className="flex items-center gap-1.5 text-[12.5px] text-pass">
          <CheckCircle2 size={14} aria-hidden />
          {t("action.savedTo")}{" "}
          <span className="font-medium break-all">{saved.filename}</span>
        </p>
      )}

      {saved?.kind === "offered" && (
        <p className="text-[12.5px] text-ink-2">
          {t("action.exportSaved")}{" "}
          <a
            href={saved.url}
            download={saved.filename}
            className="font-medium text-accent underline underline-offset-2"
          >
            {t("action.downloadFallback")}
          </a>
        </p>
      )}

      {exportError && (
        <Notice tone="warn">
          <strong className="mr-1.5">{t("action.exportFailed")}</strong>
          {exportError}
        </Notice>
      )}

      {/* The only control here that has to be right twice: once when the
          dossier is built and again when it arrives. It carries its own
          address field because the address on the order form and the person
          actually waiting for the mail are not reliably the same thing, and
          this is the last point at which a wrong one can be caught. */}
      {canDeliver && !shareToken && (
        <form
          onSubmit={(event) => void deliver(event)}
          className="panel flex flex-wrap items-end gap-3 p-4"
        >
          <div className="min-w-[240px] flex-1">
            <label htmlFor="delivery-email" className="label mb-1.5 block">
              {t("delivery.email")}
            </label>
            <input
              id="delivery-email"
              name="email"
              type="email"
              autoComplete="email"
              spellCheck={false}
              className="field"
              placeholder="you@company.com"
              value={deliveryEmail}
              onChange={(event) => {
                setDeliveryEmail(event.target.value);
                if (sendError) setSendError(null);
              }}
              disabled={sending}
              aria-describedby="delivery-hint"
            />
            <p id="delivery-hint" className="mt-1.5 text-[12.5px] text-ink-2">
              {t("delivery.hint")}
            </p>
          </div>
          <button
            type="submit"
            className="btn btn-primary"
            disabled={sending || !deliveryEmail.trim()}
            aria-busy={sending || undefined}
          >
            {sending ? t("delivery.sending") : t("delivery.send")}
          </button>
        </form>
      )}

      {sentTo && (
        <p
          className="flex items-center gap-1.5 text-[12.5px] text-pass"
          role="status"
          aria-live="polite"
        >
          <CheckCircle2 size={14} aria-hidden />
          {t("delivery.sent")}{" "}
          <span className="font-medium break-all">{sentTo}</span>
        </p>
      )}

      {sendError && (
        <Notice tone="warn">
          <strong className="mr-1.5">{t("delivery.failed")}</strong>
          {sendError}
        </Notice>
      )}

      {!demoCanScan() && !shareToken && (
        <Integrations auditId={result.id} t={t} />
      )}

      <MobileActionBar
        onExport={runExport}
        onShare={toggleShare}
        onNewAudit={shareToken ? undefined : onNewAudit}
        exporting={exporting}
        shareActive={Boolean(shareLink)}
        showExport={canDownload}
        showShare={!shareToken}
        t={t}
      />

      <Section
        title={t("section.intelligence")}
        description={`${t("engine.note")}${result.engine.latencyMs > 0 ? ` ${result.engine.latencyMs}ms.` : ""}`}
      >
        {result.engine.intelligence && (
          <div className="space-y-7">
            <div>
              <h3 className="text-[14.5px] font-semibold">
                {t("engine.summary")}
              </h3>
              {/* The first sentence is the conclusion the engine reached; the
                  rest is its support. Setting them at different sizes gives
                  the reader a place to stop if they only want the answer, and
                  costs nothing in words. */}
              <p className="mt-2.5 max-w-[68ch] text-[15.5px] font-medium leading-[1.6] text-ink">
                {summary.lead}
              </p>
              {summary.rest && (
                <p className="mt-2.5 max-w-[72ch] text-[14px] leading-[1.8] text-ink-2">
                  {summary.rest}
                </p>
              )}
            </div>

            <div className="border-t border-line pt-5">
              <h3 className="text-[14.5px] font-semibold">
                {t("engine.jurisdiction")}
              </h3>
              <div className="mt-3">
                <JurisdictionBlock result={result} t={t} />
              </div>
            </div>

            <div className="border-t border-line pt-5">
              <h3 className="text-[14.5px] font-semibold">
                {t("engine.priority")}
              </h3>
              <ol className="mt-3 divide-y divide-line-soft rounded-[var(--r-control)] border border-line-soft">
                {result.engine.intelligence.priorityActions.map(
                  (action, index) => (
                    <li key={index} className="flex gap-3 px-4 py-3">
                      <span className="tabular mt-0.5 w-5 shrink-0 text-[12px] text-ink-3">
                        {index + 1}
                      </span>
                      <div className="min-w-0">
                        <p className="text-[13.5px] font-medium">
                          {action.action}
                        </p>
                        <p className="mt-0.5 text-[12.5px] leading-relaxed text-ink-2">
                          {action.rationale}
                        </p>
                        <span className="badge badge-unknown mt-1.5">
                          {FRAMEWORK_SHORT[
                            action.framework as keyof typeof FRAMEWORK_SHORT
                          ] ?? action.framework}
                        </span>
                      </div>
                    </li>
                  ),
                )}
              </ol>
            </div>

            <div className="border-t border-line pt-5">
              <h3 className="text-[14.5px] font-semibold">
                {t("engine.residual")}
              </h3>
              <p className="mt-2.5 max-w-[72ch] text-[13.5px] leading-[1.8] text-ink-2">
                {result.engine.intelligence.residualRisk}
              </p>
            </div>
          </div>
        )}
      </Section>

      <Section
        title={t("section.territoriality")}
        description={t("territoriality.note")}
      >
        <KeyValue
          items={[
            {
              key: t("territoriality.hosting"),
              value: `${infrastructure.country ?? t("verdict.unknown")} (${infrastructure.countryCode ?? "--"}) · ${territoriality.hostingRegion}`,
            },
            ...(territoriality.declaredRegion
              ? [
                  {
                    key: t("territoriality.declaredLabel"),
                    value: t(`region.${territoriality.declaredRegion}`),
                  },
                ]
              : []),
            {
              key: t("territoriality.confidence"),
              value: `${infrastructure.confidence} · ${infrastructure.resolverSource}`,
            },
            {
              key: t("territoriality.binding"),
              value:
                territoriality.binding
                  .map((id) => FRAMEWORK_SHORT[id])
                  .join(", ") || "—",
            },
          ]}
        />
        <div className="mt-4 space-y-2">
          {territoriality.reasoning.slice(0, 6).map((reason, index) => (
            <p key={index} className="text-[12.5px] leading-relaxed text-ink-2">
              {reason}
            </p>
          ))}
        </div>
      </Section>

      <Section title={t("section.crawl")} description={t("crawl.note")}>
        <CrawlMap pages={result.crawl.pages} caption={t("section.crawl")} />
        <div className="mt-5 border-t border-line pt-5">
          <KeyValue
            items={[
              { key: t("crawl.requested"), value: `${result.crawl.requested}` },
              { key: t("crawl.fetched"), value: `${result.crawl.fetched}` },
              {
                key: t("crawl.robots"),
                value: !result.crawl.robots.fetched
                  ? t("crawl.robotsAbsent")
                  : result.crawl.robots.respected
                    ? t("crawl.robotsRespected")
                    : t("crawl.robotsIgnored"),
              },
              { key: t("crawl.waf"), value: result.crawl.waf ?? "—" },
              {
                key: t("crawl.blocked"),
                value: result.crawl.blocked ? t("common.yes") : t("common.no"),
              },
            ]}
          />
        </div>
      </Section>

      {hasCaptures && (
        <Section title={t("section.captures")} description={t("captures.note")}>
          <EvidenceCaptures
            result={result}
            locale={locale}
            t={t}
            shareToken={shareToken}
            sharePassword={sharePassword}
          />
        </Section>
      )}

      <Section title={t("section.timing")} description={t("timing.note")}>
        <p className="label mb-2">{t("timing.phases")}</p>
        <PhaseBar segments={phaseSegments} caption={t("timing.phases")} />

        {waterfallEntries.length > 0 && (
          <div className="mt-6 border-t border-line pt-5">
            <p className="label mb-2.5">{t("timing.waterfall")}</p>
            <Waterfall
              entries={waterfallEntries}
              caption={t("timing.waterfall")}
            />
          </div>
        )}
      </Section>

      <div className="grid gap-5 lg:grid-cols-2">
        <Section title={t("section.infrastructure")}>
          <KeyValue
            items={[
              { key: "Host", value: infrastructure.hostname },
              {
                key: t("infra.ip"),
                value: infrastructure.primaryIp ?? "—",
                mono: true,
              },
              {
                key: t("infra.reverse"),
                value: infrastructure.reverseDns ?? "—",
                mono: true,
              },
              { key: t("infra.asn"), value: infrastructure.asn ?? "—" },
              {
                key: t("infra.operator"),
                value: infrastructure.organization ?? "—",
              },
              {
                key: t("infra.nameservers"),
                value:
                  infrastructure.nameservers.map((n) => n.host).join(", ") ||
                  "—",
              },
              {
                key: t("infra.mail"),
                value: (
                  <span className="flex flex-wrap gap-1.5">
                    {(
                      [
                        ["SPF", Boolean(infrastructure.mailPolicy.spf)],
                        ["DMARC", Boolean(infrastructure.mailPolicy.dmarc)],
                        ["MTA-STS", Boolean(infrastructure.mailPolicy.mtasts)],
                      ] as [string, boolean][]
                    ).map(([name, ok]) => (
                      <StatusChip key={name} ok={ok} yes={name} no={name} />
                    ))}
                  </span>
                ),
              },
            ]}
          />
          {infrastructure.notes.length > 0 && (
            <div className="mt-4 space-y-2">
              {infrastructure.notes.map((note, index) => (
                <Notice key={index}>{note}</Notice>
              ))}
            </div>
          )}
        </Section>

        <Section
          title={t("headers.title")}
          description={`Security header score ${headers.score}/100`}
        >
          <KeyValue items={headerRows} />
        </Section>
      </div>

      <Section title={t("section.frameworks")}>
        <FrameworkTile result={result} locale={locale} t={t} />
      </Section>

      <Section id="findings" title={t("section.findings")}>
        <FindingsMatrix frameworks={result.frameworks} locale={locale} t={t} />
        <PriorityMatrix frameworks={result.frameworks} t={t} />
        <div className="mt-6 border-t border-line pt-6">
          <Findings
            frameworks={result.frameworks}
            locale={locale}
            t={t}
            auditId={result.id}
            pages={result.crawl.pages}
            shareToken={shareToken}
            sharePassword={sharePassword}
          />
        </div>
      </Section>

      {!shareToken && (
        <Section
          title={t("section.attestation")}
          description={t("attestation.note")}
        >
          <Attestation
            auditId={result.id}
            frameworks={result.frameworks}
            measured={result.scorecard.overall}
            locale={locale}
            t={t}
          />
        </Section>
      )}

      <Section
        title={t("section.trackers")}
        description={`${trackers.length} ${t("trackers.vendors")} · ${trackers.filter((x) => x.transfersOutsideEu).length} ${t("trackers.transfers")} · ${trackers.filter((x) => x.runtime).length} ${t("trackers.seenLive")}`}
      >
        {trackers.length > 0 && (
          <p className="mb-3 max-w-[68ch] text-[13px] leading-relaxed text-ink-2">
            {t("trackers.runtimeExplainer")}
          </p>
        )}
        {trackers.length === 0 ? (
          <p className="py-6 text-center text-[13px] text-ink-2">
            {t("trackers.empty")}
          </p>
        ) : (
          <div
            tabIndex={0}
            className="overflow-x-auto rounded-[var(--r-control)] border border-line-soft"
          >
            <table className="w-full border-collapse text-[13px]">
              <thead>
                <tr className="border-b border-line-soft bg-surface-2 text-left">
                  <th scope="col" className="px-4 py-2.5 font-medium">
                    {t("trackers.vendors")}
                  </th>
                  <th scope="col" className="px-4 py-2.5 font-medium">
                    {t("trackers.category")}
                  </th>
                  <th scope="col" className="px-4 py-2.5 font-medium">
                    {t("trackers.establishment")}
                  </th>
                  <th
                    scope="col"
                    className="px-4 py-2.5 text-right font-medium"
                  >
                    {t("trackers.requests")}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line-soft">
                {trackers.slice(0, 30).map((tracker) => (
                  <tr key={`${tracker.name}|${tracker.domain}`}>
                    <td className="px-4 py-2.5">
                      <span className="block font-medium">{tracker.name}</span>
                      <span className="block font-mono text-[11.5px] text-ink-3">
                        {tracker.domain}
                      </span>
                      {/* Only shown when there is something to say. The absence
                          of the marker is not a badge. */}
                      {tracker.runtime && (
                        <span className="mt-1 block text-[11.5px] text-ink-3">
                          {t("trackers.seenLive")}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-ink-2">
                      {tracker.category}
                    </td>
                    <td className="px-4 py-2.5">
                      <span
                        className={
                          tracker.transfersOutsideEu
                            ? "text-warn"
                            : "text-ink-2"
                        }
                      >
                        {tracker.countryHint ?? "—"}
                        {tracker.transfersOutsideEu ? " · transfer" : ""}
                      </span>
                    </td>
                    <td className="tabular px-4 py-2.5 text-right text-ink-2">
                      {tracker.count}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>

      <Section title={t("section.notice")}>
        {/* `== null` rather than `=== null`: a record written before the
            notice was measured carries no field at all, and it did not
            fetch the notice either — so it belongs in the same branch as
            an explicit null, not in a table of rows that do not exist. */}
        {transparency.noticeCheckedUrl == null ? (
          <p className="py-6 text-center text-[13px] text-ink-2">
            {t("notice.notFetched")}
          </p>
        ) : (
          <>
            <p className="mb-3 max-w-[68ch] text-[13px] leading-relaxed text-ink-2">
              {t("notice.explainer")}
              <span className="block font-mono text-[11.5px] text-ink-3">
                {transparency.noticeCheckedUrl}
              </span>
            </p>
            {/* One row per required item, with the sentence that was matched
                in place of a tick. The sentence is what makes the finding
                arguable: a reader who thinks "recipients" is disclosed
                somewhere can go and read the line the audit read. */}
            <div tabIndex={0} className="overflow-x-auto">
              <table className="w-full border-collapse text-[13px]">
                <caption className="sr-only">{t("notice.caption")}</caption>
                <thead>
                  <tr className="border-b border-line-soft text-left">
                    <th scope="col" className="label py-2 pr-3 font-medium">
                      {t("notice.article")}
                    </th>
                    <th scope="col" className="label px-3 py-2 font-medium">
                      {t("notice.requirement")}
                    </th>
                    <th scope="col" className="label py-2 pl-3 font-medium">
                      {t("notice.found")}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line-soft">
                  {(transparency.noticeDisclosures ?? []).map((d) => (
                    <tr key={d.article} className="align-top">
                      <th
                        scope="row"
                        className="py-2.5 pr-3 text-left font-mono text-[11.5px] font-normal text-ink-2"
                      >
                        {d.article}
                      </th>
                      <td className="px-3 py-2.5 text-ink-2">
                        {d.requirement}
                        {/* The sentence, when there was one. Absent for a missing
                            item - there is no evidence to show. */}
                        {d.evidence && (
                          <span className="mt-1 block text-[11.5px] leading-relaxed text-ink-3">
                            {d.evidence}
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 pl-3">
                        <span className={d.present ? "text-pass" : "text-fail"}>
                          {d.present ? t("common.yes") : t("common.no")}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </Section>

      <Section
        title={t("section.inspection")}
        description={t("inspection.explainer")}
      >
        {inspection === undefined ? (
          <p className="py-6 text-center text-[13px] text-ink-2">
            {t("inspection.notMeasured")}
          </p>
        ) : (
          <>
            {/* The comparison, not the checklist: the notice's own sentence
                beside the measurement that supports or contradicts it. The
                quote is printed verbatim so a reader can go and read the line
                the audit read, which is what makes a contradiction arguable
                rather than asserted. */}
            <p className="label mb-2">{t("inspection.claims")}</p>
            {inspection.claims.length === 0 ? (
              <p className="pb-4 text-[13px] text-ink-2">
                {t("inspection.noClaims")}
              </p>
            ) : (
              <div
                tabIndex={0}
                className="overflow-x-auto rounded-[var(--r-control)] border border-line-soft"
              >
                <table className="w-full border-collapse text-[13px]">
                  <thead>
                    <tr className="border-b border-line-soft bg-surface-2 text-left">
                      <th scope="col" className="px-4 py-2.5 font-medium">
                        {t("inspection.claim")}
                      </th>
                      <th scope="col" className="px-4 py-2.5 font-medium">
                        {t("inspection.measured")}
                      </th>
                      <th scope="col" className="px-4 py-2.5 font-medium">
                        {t("inspection.status")}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line-soft">
                    {inspection.claims.map((claim) => (
                      <tr key={claim.id} className="align-top">
                        <td className="max-w-[42ch] px-4 py-3">
                          <q className="block text-ink-2">{claim.claim}</q>
                          {claim.sourceUrl && (
                            <span className="mt-1 block break-all font-mono text-[11px] text-ink-3">
                              {claim.sourceUrl}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-ink-2">
                          {claim.measured}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={
                              claim.status === "contradicted"
                                ? "text-fail"
                                : claim.status === "consistent"
                                  ? "text-pass"
                                  : "text-warn"
                            }
                          >
                            {t(`inspection.${claim.status}`)}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {/* The notice's inventory beside the headers. Only the three
                columns the audit can actually measure are compared; the
                provider column is not in the table because a first-party
                response cannot say which vendor's script wrote a cookie. */}
            <p className="label mt-6 mb-2">{t("inspection.cookieTable")}</p>
            {inspection.cookieTable === undefined ? (
              <p className="pb-4 text-[13px] text-ink-2">
                {t("inspection.cookieTableUnmeasured")}
              </p>
            ) : inspection.cookieTable.declaredCount === 0 ? (
              <p className="pb-4 text-[13px] text-ink-2">
                {t("inspection.cookieTableMissing")}
              </p>
            ) : (
              <>
                <p className="mb-2 text-[13px] text-ink-2">
                  {inspection.cookieTable.declaredCount}{" "}
                  {t("inspection.cookieDeclared")} ·{" "}
                  {inspection.cookieTable.observedCount}{" "}
                  {t("inspection.cookieObserved")} ·{" "}
                  {inspection.cookieTable.undeclared}{" "}
                  {t("inspection.cookieUndeclared")} ·{" "}
                  {inspection.cookieTable.durationMismatches}{" "}
                  {t("inspection.cookieDuration")} ·{" "}
                  {inspection.cookieTable.purposeMismatches}{" "}
                  {t("inspection.cookiePurpose")} ·{" "}
                  {inspection.cookieTable.unverified}{" "}
                  {t("inspection.cookieUnverified")}
                </p>
                {inspection.cookieTable.issues.length === 0 ? (
                  <p className="pb-4 text-[13px] text-ink-2">
                    {t("inspection.cookieClean")}
                  </p>
                ) : (
                  <div
                    tabIndex={0}
                    className="overflow-x-auto rounded-[var(--r-control)] border border-line-soft"
                  >
                    <table className="w-full border-collapse text-[13px]">
                      <thead>
                        <tr className="border-b border-line-soft bg-surface-2 text-left">
                          <th scope="col" className="px-4 py-2.5 font-medium">
                            {t("inspection.cookie")}
                          </th>
                          <th scope="col" className="px-4 py-2.5 font-medium">
                            {t("inspection.cookieDeclared")}
                          </th>
                          <th scope="col" className="px-4 py-2.5 font-medium">
                            {t("inspection.cookieObserved")}
                          </th>
                          <th scope="col" className="px-4 py-2.5 font-medium">
                            {t("inspection.cookieFinding")}
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-line-soft">
                        {inspection.cookieTable.issues
                          .slice(0, 20)
                          .map((issue) => (
                            <tr
                              key={`${issue.kind}:${issue.name}`}
                              className="align-top"
                            >
                              <td className="px-4 py-3 font-mono text-[12px]">
                                {issue.name}
                                <span
                                  className={`mt-1 block text-[11px] capitalize ${
                                    issue.kind === "undeclared" ||
                                    issue.kind === "duration" ||
                                    issue.kind === "purpose"
                                      ? "text-warn"
                                      : "text-ink-3"
                                  }`}
                                >
                                  {t(
                                    `inspection.cookie${issue.kind[0]?.toUpperCase()}${issue.kind.slice(1)}`,
                                  )}
                                </span>
                              </td>
                              <td className="px-4 py-3 text-ink-2">
                                {issue.declared}
                              </td>
                              <td className="px-4 py-3 text-ink-2">
                                {issue.observed}
                              </td>
                              <td className="max-w-[46ch] px-4 py-3 text-[12px] text-ink-2">
                                {issue.detail}
                              </td>
                            </tr>
                          ))}
                      </tbody>
                    </table>
                  </div>
                )}
                {inspection.cookieTable.notes.length > 0 && (
                  <p className="mt-2 text-[12px] text-ink-3">
                    {inspection.cookieTable.notes[0]}
                  </p>
                )}

                {/* The two documents beside each other: the categories the
                    notice's own table describes, and the keys the banner puts
                    in front of the visitor. A notice can declare analytics and
                    advertising in detail while the banner offers a single
                    accept button, and only the pair shows that. Absent on
                    records written before this comparison ran, which is said
                    rather than rendered as a clean result. */}
                <p className="label mt-6 mb-2">
                  {t("inspection.categoryParity")}
                </p>
                {inspection.cookieTable.categories === undefined ? (
                  <p className="pb-4 text-[13px] text-ink-2">
                    {t("inspection.categoryUnmeasured")}
                  </p>
                ) : (
                  <>
                    {/* Nothing is claimed when a side was missing. An empty
                        issue list means "no disagreement" only if the two
                        sides were held against each other at all; on a record
                        where the banner's keys were never read, printing the
                        clean sentence would report a comparison that did not
                        happen. The note below says which side was missing.
                        `compared` is absent on older records, so only an
                        explicit true earns the clean verdict; findings are
                        printed whenever they exist. */}
                    {inspection.cookieTable.categories.compared !== false && (
                      <p className="mb-2 text-[13px] text-ink-2">
                        {inspection.cookieTable.categories.declared.length}{" "}
                        {t("inspection.categoryDeclared")} ·{" "}
                        {inspection.cookieTable.categories.offered.length}{" "}
                        {t("inspection.categoryOffered")} ·{" "}
                        {inspection.cookieTable.categories.notOffered}{" "}
                        {t("inspection.categoryNotOffered")} ·{" "}
                        {inspection.cookieTable.categories.observedWithoutKey}{" "}
                        {t("inspection.categoryObserved")} ·{" "}
                        {inspection.cookieTable.categories.unusedKeys}{" "}
                        {t("inspection.categoryUnusedKey")}
                        {inspection.cookieTable.categories.source && (
                          <span className="block text-[11.5px] text-ink-3">
                            {t(
                              inspection.cookieTable.categories.source ===
                                "rendered"
                                ? "inspection.categorySourceRendered"
                                : "inspection.categorySourceMarkup",
                            )}
                            {inspection.cookieTable.categories.labels.length >
                              0 &&
                              ` (${inspection.cookieTable.categories.labels
                                .slice(0, 8)
                                .join(", ")})`}
                          </span>
                        )}
                      </p>
                    )}
                    {inspection.cookieTable.categories.issues.length > 0 ? (
                      <div
                        tabIndex={0}
                        className="overflow-x-auto rounded-[var(--r-control)] border border-line-soft"
                      >
                        <table className="w-full border-collapse text-[13px]">
                          <thead>
                            <tr className="border-b border-line-soft bg-surface-2 text-left">
                              <th
                                scope="col"
                                className="px-4 py-2.5 font-medium"
                              >
                                {t("inspection.category")}
                              </th>
                              <th
                                scope="col"
                                className="px-4 py-2.5 font-medium"
                              >
                                {t("inspection.categorySides")}
                              </th>
                              <th
                                scope="col"
                                className="px-4 py-2.5 font-medium"
                              >
                                {t("inspection.cookieFinding")}
                              </th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-line-soft">
                            {inspection.cookieTable.categories.issues.map(
                              (issue) => (
                                <tr
                                  key={`${issue.kind}:${issue.category}`}
                                  className="align-top"
                                >
                                  <td className="px-4 py-3">
                                    <span className="capitalize">
                                      {issue.category}
                                    </span>
                                    <span className="mt-1 block text-[11px] text-warn">
                                      {t(
                                        `inspection.category${issue.kind === "not-offered" ? "NotOffered" : issue.kind === "unused-key" ? "UnusedKey" : "Observed"}`,
                                      )}
                                    </span>
                                  </td>
                                  <td className="px-4 py-3 text-ink-2">
                                    {issue.declared} · {issue.offered}
                                  </td>
                                  <td className="max-w-[46ch] px-4 py-3 text-[12px] text-ink-2">
                                    {issue.detail}
                                  </td>
                                </tr>
                              ),
                            )}
                          </tbody>
                        </table>
                      </div>
                    ) : inspection.cookieTable.categories.compared === true ? (
                      <p className="pb-4 text-[13px] text-ink-2">
                        {t("inspection.categoryClean")}
                      </p>
                    ) : null}
                    {inspection.cookieTable.categories.notes.length > 0 && (
                      <p className="mt-2 text-[12px] text-ink-3">
                        {inspection.cookieTable.categories.notes[0]}
                      </p>
                    )}
                  </>
                )}
              </>
            )}

            {/* Three posture readings side by side. The grade is comparative,
                the defect list beside it is the explanation. */}
            <p className="label mt-6 mb-2">{t("inspection.transport")}</p>
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-[var(--r-control)] border border-line-soft p-4">
                <span className="label block">{t("inspection.cspGrade")}</span>
                <span className="mt-1 block font-mono text-[22px]">
                  {inspection.csp.present ? inspection.csp.grade : "—"}
                </span>
                <span className="mt-1 block text-[12px] text-ink-3">
                  {inspection.csp.present
                    ? `${inspection.csp.score}/100 · ${inspection.csp.defects.length} ${t("inspection.defects")}`
                    : t("inspection.cspNone")}
                </span>
              </div>
              <div className="rounded-[var(--r-control)] border border-line-soft p-4">
                <span className="label block">{t("inspection.integrity")}</span>
                <span className="mt-1 block font-mono text-[22px]">
                  {inspection.integrity.scriptsWithSri}/
                  {inspection.integrity.externalScripts}
                </span>
                <span className="mt-1 block text-[12px] text-ink-3">
                  {t("inspection.scripts")} ·{" "}
                  {inspection.integrity.stylesWithSri}/
                  {inspection.integrity.externalStyles}{" "}
                  {t("inspection.stylesheets")}
                </span>
              </div>
              <div className="rounded-[var(--r-control)] border border-line-soft p-4">
                <span className="label block">
                  {t("inspection.certificate")}
                </span>
                <span className="mt-1 block text-[13px] text-ink-2">
                  {inspection.certificate
                    ? (inspection.certificate.issuer ?? "—")
                    : (inspection.certificateError ??
                      t("inspection.certMissing"))}
                </span>
                {inspection.certificate && (
                  <span className="mt-1 block text-[12px] text-ink-3">
                    {inspection.certificate.protocol ?? "—"} ·{" "}
                    {inspection.certificate.daysRemaining ?? "—"}{" "}
                    {t("inspection.daysShort")}
                  </span>
                )}
              </div>
            </div>

            {inspection.csp.defects.length > 0 && (
              <ul className="mt-4 space-y-1.5 text-[12.5px] leading-relaxed text-ink-2">
                {inspection.csp.defects.map((defect) => (
                  <li key={`${defect.directive}:${defect.issue}`}>
                    <span className="font-mono text-[11px] text-ink-3">
                      {defect.directive}
                    </span>
                    {" — "}
                    {defect.issue}
                  </li>
                ))}
              </ul>
            )}

            {inspection.integrity.unprotectedHosts.length > 0 && (
              <p className="mt-3 text-[12.5px] text-ink-2">
                {t("inspection.unprotectedHosts")}{" "}
                <span className="font-mono text-[11.5px] text-ink-3">
                  {inspection.integrity.unprotectedHosts.join(", ")}
                </span>
              </p>
            )}

            <p className="mt-3 text-[12.5px] text-ink-2">
              {t("inspection.mixedContent")}{" "}
              {inspection.mixedContent.length === 0
                ? t("inspection.none")
                : inspection.mixedContent.join(", ")}
            </p>

            <p className="label mt-6 mb-2">{t("inspection.forms")}</p>
            {inspection.forms.length === 0 ? (
              <p className="pb-4 text-[13px] text-ink-2">
                {t("inspection.noForms")}
              </p>
            ) : (
              <div
                tabIndex={0}
                className="overflow-x-auto rounded-[var(--r-control)] border border-line-soft"
              >
                <table className="w-full border-collapse text-[13px]">
                  <thead>
                    <tr className="border-b border-line-soft bg-surface-2 text-left">
                      <th scope="col" className="px-4 py-2.5 font-medium">
                        {t("inspection.form")}
                      </th>
                      <th scope="col" className="px-4 py-2.5 font-medium">
                        {t("inspection.sensitive")}
                      </th>
                      <th
                        scope="col"
                        className="px-4 py-2.5 text-right font-medium"
                      >
                        {t("inspection.fields")}
                      </th>
                      <th scope="col" className="px-4 py-2.5 font-medium">
                        {t("inspection.notes")}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line-soft">
                    {inspection.forms.slice(0, 20).map((form) => (
                      <tr
                        key={`${form.pageUrl}|${form.action ?? ""}|${form.fields.length}`}
                        className="align-top"
                      >
                        <td className="max-w-[30ch] px-4 py-3">
                          <span className="block font-mono text-[11.5px] text-ink-3">
                            {form.pageUrl}
                          </span>
                          <span className="mt-1 block break-all font-mono text-[11px] text-ink-3">
                            {form.method} {form.actionOrigin ?? form.action}
                          </span>
                          {form.thirdParty && (
                            <span className="mt-1 block text-[11.5px] text-warn">
                              {t("inspection.thirdPartyAction")}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-ink-2">
                          {form.sensitive.length
                            ? form.sensitive.join(", ")
                            : t("inspection.none")}
                          {form.captcha && (
                            <span className="mt-1 block text-[11.5px] text-ink-3">
                              {form.captcha}
                            </span>
                          )}
                        </td>
                        <td className="tabular px-4 py-3 text-right text-ink-2">
                          {form.fields.length}
                        </td>
                        <td className="max-w-[40ch] px-4 py-3 text-[12px] text-ink-2">
                          {form.notes.length ? (
                            <ul className="space-y-1">
                              {form.notes.map((note) => (
                                <li key={note}>{note}</li>
                              ))}
                            </ul>
                          ) : (
                            <span className="text-ink-3">—</span>
                          )}
                          {form.consentControl && (
                            <span className="mt-1 block text-[11.5px] text-pass">
                              {t("inspection.consentControl")}
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </Section>

      <Section title={t("section.serviceSurface")}>
        {surface === undefined ? (
          <p className="py-6 text-center text-[13px] text-ink-2">
            {t("surface.notMeasured")}
          </p>
        ) : surface.unavailableReason !== null ? (
          <p className="py-6 text-center text-[13px] text-ink-2">
            {t("surface.unavailable")}{" "}
            <span className="block font-mono text-[11.5px] text-ink-3">
              {surface.unavailableReason}
            </span>
          </p>
        ) : (
          <>
            <p className="mb-4 max-w-[68ch] text-[13px] leading-relaxed text-ink-2">
              {t("surface.explainer")}
            </p>
            <KeyValue
              items={[
                {
                  key: t("surface.reachable"),
                  value: String(surface.reachableCount),
                },
                {
                  key: t("surface.securityTxt"),
                  value: surface.securityTxtPresent ? (
                    surface.securityTxtExpired ? (
                      <span className="text-warn">
                        {t("surface.securityTxtExpired")}
                      </span>
                    ) : (
                      <span className="text-pass">{t("common.yes")}</span>
                    )
                  ) : (
                    <span className="text-fail">{t("common.no")}</span>
                  ),
                },
                {
                  key: t("surface.oidc"),
                  value: surface.oidc ? (
                    <span className="text-pass">{t("common.yes")}</span>
                  ) : (
                    <span className="text-ink-3">{t("common.none")}</span>
                  ),
                },
                {
                  key: t("surface.pkce"),
                  value: surface.oidc ? (
                    surface.oidc.advertisesPkceS256 ? (
                      <span className="text-pass">{t("common.yes")}</span>
                    ) : (
                      <span className="text-warn">
                        {t("surface.pkceMissing")}
                      </span>
                    )
                  ) : (
                    "—"
                  ),
                },
                {
                  key: t("surface.redirectUri"),
                  value:
                    surface.redirectUriValidation === "not-applicable" ? (
                      "—"
                    ) : surface.redirectUriValidation === "accepted" ? (
                      <span className="text-fail">
                        {t("surface.redirectAccepted")}
                      </span>
                    ) : (
                      <span className="text-pass">
                        {t("surface.redirectRejected")}
                      </span>
                    ),
                },
                {
                  key: t("surface.errorLeak"),
                  value:
                    surface.errorLeakage.length === 0 ? (
                      <span className="text-pass">{t("common.none")}</span>
                    ) : (
                      <span className="text-fail">
                        {surface.errorLeakage.length}
                      </span>
                    ),
                },
              ]}
            />
            {/* The discovery document's endpoints, named rather than summarised:
                a reader who can see the issuer and the token endpoint can check
                whether the site's own documentation agrees. */}
            {surface.oidc && (
              <div className="mt-5">
                <p className="label mb-2">{t("surface.discovery")}</p>
                <KeyValue
                  items={[
                    { key: "Issuer", value: surface.oidc.issuer ?? "—" },
                    {
                      key: "Authorization",
                      value: surface.oidc.authorizationEndpoint ?? "—",
                    },
                    { key: "Token", value: surface.oidc.tokenEndpoint ?? "—" },
                    { key: "JWKS", value: surface.oidc.jwksUri ?? "—" },
                    {
                      key: "End session",
                      value: surface.oidc.endSessionEndpoint ?? "—",
                    },
                    {
                      key: "Grant types",
                      value: surface.oidc.grantTypes.join(", ") || "—",
                    },
                  ]}
                />
                {surface.oidc.riskyGrantTypes.length > 0 && (
                  <p className="mt-2.5 text-[12.5px] leading-relaxed text-warn">
                    {t("surface.riskyGrants")}:{" "}
                    {surface.oidc.riskyGrantTypes.join(", ")}
                  </p>
                )}
              </div>
            )}
            {/* The leakage paths verbatim. A count of leaks is not a finding a
                reader can act on; a path is. */}
            {surface.errorLeakage.length > 0 && (
              <div className="mt-5">
                <p className="label mb-2">{t("surface.leakDetail")}</p>
                <ul className="space-y-1.5">
                  {surface.errorLeakage.map((leak) => (
                    <li
                      key={leak.path}
                      className="text-[12.5px] leading-relaxed text-ink-2"
                    >
                      <span className="block font-mono text-[11.5px] text-ink-3">
                        {leak.path}
                      </span>
                      {leak.markers.join(", ")}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </>
        )}
      </Section>

      <div className="grid gap-5 lg:grid-cols-2">
        <Section title={t("section.consent")}>
          <KeyValue
            items={[
              {
                key: t("consent.banner"),
                value: consent.bannerDetected
                  ? t("headers.present")
                  : t("consent.none"),
              },
              {
                key: t("consent.library"),
                value: consent.bannerLibrary ?? "—",
              },
              {
                key: t("consent.accept"),
                value: consent.acceptAllLabel ?? "—",
              },
              {
                key: t("consent.reject"),
                value: consent.rejectAllLabel ?? "—",
              },
              {
                key: t("consent.parity"),
                value: (
                  <StatusChip
                    ok={consent.rejectParity}
                    yes={t("common.yes")}
                    no={t("common.no")}
                  />
                ),
              },
              {
                key: t("consent.rejectProbe"),
                value: consent.timing?.reject
                  ? consent.timing.reject.clicked
                    ? consent.timing.reject.firedAfterReject.length > 0
                      ? t("consent.rejectIgnored").replace(
                          "{count}",
                          String(consent.timing.reject.firedAfterReject.length),
                        )
                      : t("consent.rejectHonoured")
                    : t("consent.rejectNotExercised")
                  : t("consent.rejectNotRun"),
              },
              {
                key: t("consent.granular"),
                value: (
                  <StatusChip
                    ok={consent.granularCategories}
                    yes={t("common.yes")}
                    no={t("common.no")}
                  />
                ),
              },
              {
                key: t("consent.withdrawal"),
                value: (
                  <StatusChip
                    ok={consent.withdrawalMechanism}
                    yes={t("common.yes")}
                    no={t("common.no")}
                  />
                ),
              },
              {
                key: t("consent.policy"),
                value: (
                  <StatusChip
                    ok={consent.cookiePolicyLink}
                    yes={t("common.yes")}
                    no={t("common.no")}
                  />
                ),
              },
              {
                key: t("consent.preconsent"),
                value: consent.priorConsent
                  ? "None detected"
                  : `${consent.preConsentCookies.map((c) => c.name).join(", ") || "—"}${consent.preConsentScripts.length ? ` · ${consent.preConsentTrackers.join(", ")}` : ""}`,
              },
            ]}
          />
          {consent.timing?.ran && (
            <div className="mt-5">
              <p className="label mb-1.5 flex items-center gap-1.5">
                <Cookie size={12} aria-hidden />
                {t("consent.timingHeading")}
              </p>
              <p className="mb-2.5 text-[12px] leading-relaxed text-ink-2">
                {t("consent.timingNote")}
              </p>
              <KeyValue
                items={[
                  {
                    key: t("consent.timingBefore"),
                    value:
                      consent.timing.firedBeforeConsent.length === 0
                        ? t("consent.timingNone")
                        : `${consent.timing.firedBeforeConsent.length} request(s)`,
                  },
                  {
                    key: t("consent.timingAfter"),
                    value:
                      consent.timing.releasedAfterConsent.length === 0
                        ? t("consent.timingNone")
                        : `${consent.timing.releasedAfterConsent.length} request(s)`,
                  },
                ]}
              />
              {/* The URLs, not a count. A count cannot be checked by the reader
                  and the finding is only credible if it can be. */}
              {consent.timing.firedBeforeConsent.length > 0 && (
                <ul className="mt-2.5 space-y-1">
                  {consent.timing.firedBeforeConsent.slice(0, 8).map((u) => (
                    <li
                      key={u}
                      className="truncate font-mono text-[11.5px] text-fail"
                      title={u}
                    >
                      {u}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
          {consent.timing && !consent.timing.ran && (
            <p className="mt-5 text-[12px] leading-relaxed text-ink-2">
              {t("consent.timingUnmeasured")}
              {/* The reason, when there is one. A reader told the probe did not
                  run without being told why cannot tell "no browser on this
                  host" from "the page produced no document". */}
              {consent.timing.reason && (
                <span className="block font-mono text-[11.5px] text-ink-3">
                  {consent.timing.reason}
                </span>
              )}
            </p>
          )}
          {consent.timing?.ran && (
            <div className="mt-5">
              <p className="label mb-1.5 flex items-center gap-1.5">
                <Eye size={12} aria-hidden />
                {t("leak.heading")}
              </p>
              <p className="mb-2.5 text-[12px] leading-relaxed text-ink-2">
                {t("leak.note")}
              </p>
              <ul className="space-y-2.5">
                {leakRows.map((row) => {
                  const empty =
                    row.requests.length === 0 && row.cookies.length === 0;
                  const counts = [
                    ...(row.requests.length
                      ? [
                          t("leak.requests").replace(
                            "{n}",
                            String(row.requests.length),
                          ),
                        ]
                      : []),
                    ...(row.cookies.length
                      ? [
                          t("leak.cookies").replace(
                            "{n}",
                            String(row.cookies.length),
                          ),
                        ]
                      : []),
                  ];
                  return (
                    <li
                      key={row.label}
                      className="border-t border-line-soft pt-2.5 first:border-t-0 first:pt-0"
                    >
                      <p className="text-[12.5px] font-medium text-ink">
                        {row.label}
                      </p>
                      <p className="mt-0.5 text-[12.5px] leading-relaxed">
                        {row.note ??
                          (empty ? (
                            <span className="text-pass">{t("leak.none")}</span>
                          ) : (
                            <span className="text-fail">
                              {counts.join(" · ")}
                            </span>
                          ))}
                      </p>
                      {row.requests.length > 0 && (
                        <ul className="mt-1 space-y-0.5">
                          {row.requests.slice(0, 4).map((url) => (
                            <li
                              key={url}
                              className="truncate font-mono text-[11px] text-ink-3"
                              title={url}
                            >
                              {url}
                            </li>
                          ))}
                        </ul>
                      )}
                      {row.cookies.length > 0 && (
                        <p className="mt-0.5 truncate font-mono text-[11px] text-ink-3">
                          {row.cookies.slice(0, 8).join(", ")}
                        </p>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
          {consent.suspiciousPatterns.length > 0 && (
            <div className="mt-4">
              <p className="label mb-2 flex items-center gap-1.5">
                <Cookie size={12} aria-hidden />
                {t("consent.suspicious")}
              </p>
              <ul className="space-y-2">
                {consent.suspiciousPatterns.map((pattern, index) => (
                  <li
                    key={index}
                    className="text-[12.5px] leading-relaxed text-ink-2"
                  >
                    {pattern}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </Section>

        <Section
          title={t("section.accessibility")}
          description={`WCAG marker score ${accessibility.score}/100`}
        >
          {/* The score, shown rather than described in the caption. */}
          <div className="mb-5 flex items-center gap-5">
            <Ring
              value={accessibility.score}
              size={104}
              stroke={9}
              tone={
                accessibility.score >= 80
                  ? "pass"
                  : accessibility.score >= 50
                    ? "warn"
                    : "fail"
              }
              valueText={String(accessibility.score)}
              label="WCAG marker score"
            />
            <p className="text-[12.5px] leading-relaxed text-ink-2">
              {t("accessibility.explainer")}
            </p>
          </div>

          <KeyValue
            items={[
              {
                key: "Language",
                value: accessibility.markers.hasLang ? (
                  (accessibility.markers.langValue ?? t("common.yes"))
                ) : (
                  <StatusChip
                    ok={false}
                    yes={t("common.yes")}
                    no={t("common.no")}
                  />
                ),
              },
              {
                key: "Title",
                value: accessibility.markers.hasTitle ? (
                  (accessibility.markers.titleValue ?? t("common.yes"))
                ) : (
                  <StatusChip
                    ok={false}
                    yes={t("common.yes")}
                    no={t("common.no")}
                  />
                ),
              },
              {
                key: "Images without alt",
                value: `${accessibility.markers.imagesWithoutAlt} / ${accessibility.markers.imagesTotal}`,
              },
              {
                key: "Unlabelled controls",
                value: `${accessibility.markers.unlabelledControls} / ${accessibility.markers.formControls}`,
              },
              {
                key: "Zoom",
                value: (
                  <StatusChip
                    ok={!accessibility.markers.zoomDisabled}
                    yes={t("accessibility.zoomOk")}
                    no={t("accessibility.zoomBlocked")}
                  />
                ),
              },
              {
                key: "Focus indicator",
                value: (
                  <StatusChip
                    ok={!accessibility.markers.focusOutlineRemoved}
                    yes={t("accessibility.focusOk")}
                    no={t("accessibility.focusSuppressed")}
                  />
                ),
              },
              {
                key: "Skip link",
                value: (
                  <StatusChip
                    ok={accessibility.markers.hasSkipLink}
                    yes={t("common.yes")}
                    no={t("common.no")}
                  />
                ),
              },
              {
                key: "Heading skips",
                value: `${accessibility.markers.headingsSkips}`,
              },
              {
                key: "Captions",
                value: `${accessibility.markers.videosWithoutCaptions} video(s) without captions`,
              },
              {
                key: "Statement",
                value: (
                  <StatusChip
                    ok={accessibility.accessibilityStatement.present}
                    yes={t("common.yes")}
                    no={t("common.no")}
                  />
                ),
              },
            ]}
          />

          {/* The measured half. The markers above read the markup; this reads
              the rendered page in a real browser, and a verdict the markup
              could only guess at is one the reader can reproduce. Hidden
              entirely when the scan did not run — an empty "not measured"
              table reads as a failure rather than as an absence of evidence. */}
          {accessibility.axe && (
            <div className="mt-5 border-t border-line-soft pt-5">
              <h3 className="text-[14.5px] font-semibold">
                {t("a11y.axe.title")}
              </h3>
              {accessibility.axe.ran ? (
                accessibility.axe.violations.length > 0 ? (
                  <table className="mt-3 w-full text-[12.5px]">
                    <thead>
                      <tr className="text-left text-ink-3">
                        <th className="pb-2 pr-3 font-medium">
                          {t("a11y.axe.rule")}
                        </th>
                        <th className="pb-2 pr-3 font-medium">
                          {t("a11y.axe.criterion")}
                        </th>
                        <th className="pb-2 pr-3 font-medium">
                          {t("a11y.axe.impact")}
                        </th>
                        <th className="pb-2 pr-3 font-medium">
                          {t("a11y.axe.nodes")}
                        </th>
                        <th className="pb-2 font-medium">
                          {t("a11y.axe.target")}
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {accessibility.axe.violations.map((violation) => (
                        <tr
                          key={violation.rule}
                          className="border-t border-line-soft align-top"
                        >
                          <td className="py-2 pr-3 font-medium">
                            {violation.rule}
                          </td>
                          <td className="py-2 pr-3 tabular">
                            {violation.criterion || "—"}
                          </td>
                          <td className="py-2 pr-3">
                            <SeverityMark
                              severity={
                                violation.impact === "critical"
                                  ? "critical"
                                  : violation.impact === "serious"
                                    ? "high"
                                    : violation.impact === "moderate"
                                      ? "medium"
                                      : "low"
                              }
                              label={violation.impact ?? "minor"}
                            />
                          </td>
                          <td className="py-2 pr-3 tabular">
                            {violation.nodes}
                          </td>
                          <td className="max-w-[280px] py-2 text-ink-3">
                            {violation.target || "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                ) : (
                  <p className="mt-3 text-[13px] text-ink-2">
                    {t("a11y.axe.none")}
                  </p>
                )
              ) : (
                <p className="mt-3 text-[13px] text-ink-2">
                  {t("a11y.axe.notRun")} ({accessibility.axe.reason})
                </p>
              )}
            </div>
          )}

          {/* Per-page readings. The site score above is the conformance answer;
              this is the page-by-page evidence underneath it, which is what turns
              "this service has accessibility defects" into "this URL does, fix it
              here". Records written before the markers were read across the crawl
              carry no rows, and the block stays hidden rather than showing an
              empty table that reads as "nothing was found". */}
          {a11yPages.length > 1 && (
            <div className="mt-5">
              <p className="label mb-1.5 flex items-center gap-1.5">
                <Layers size={12} aria-hidden />
                {t("accessibility.pageBreakdown")}
              </p>
              <p className="mb-2.5 text-[12px] leading-relaxed text-ink-2">
                {t("accessibility.pageBreakdownNote")}
              </p>
              <div tabIndex={0} className="overflow-x-auto">
                <table className="w-full border-collapse text-[12.5px]">
                  <caption className="sr-only">
                    {t("accessibility.pageBreakdown")}
                  </caption>
                  <thead>
                    <tr>
                      <th
                        scope="col"
                        className="label pb-1.5 pr-3 text-left font-medium"
                      >
                        {t("matrix.page")}
                      </th>
                      <th
                        scope="col"
                        className="label px-1 pb-1.5 text-right font-medium"
                      >
                        {t("matrix.score")}
                      </th>
                      <th
                        scope="col"
                        className="label pb-1.5 pl-3 text-left font-medium"
                      >
                        {t("matrix.failures")}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {a11yPages.map((page) => (
                      <tr
                        key={page.url}
                        className="border-t border-line-soft align-top"
                      >
                        <th
                          scope="row"
                          className="max-w-[220px] py-2 pr-3 text-left font-normal text-ink-2"
                        >
                          {/* Full path on hover and to assistive tech: a truncated
                              URL is a hint, and a hint is not a reference. */}
                          <span className="block truncate" title={page.url}>
                            {page.url}
                          </span>
                        </th>
                        <td className="px-1 py-2 text-right">
                          <span
                            className={
                              page.score >= 80
                                ? "text-pass"
                                : page.score >= 50
                                  ? "text-warn"
                                  : "text-fail"
                            }
                          >
                            {page.score}
                          </span>
                        </td>
                        <td className="py-2 pl-3 text-ink-2">
                          {page.failures.length === 0
                            ? t("common.none")
                            : page.failures.map((failure) => (
                                <span key={failure} className="block">
                                  {failure}
                                </span>
                              ))}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
          {result.darkPatterns.score < 100 && (
            <div className="mt-4">
              <p className="label mb-1.5 flex items-center gap-1.5">
                <Eye size={12} aria-hidden />
                DSA Art. 25 interface signals
              </p>
              <p className="text-[12.5px] text-ink-2">
                Dark-pattern score {result.darkPatterns.score}/100 ·{" "}
                {[
                  result.darkPatterns.confirmshaming.length,
                  result.darkPatterns.preselection.length,
                  result.darkPatterns.misleadingHierarchy.length,
                  result.darkPatterns.hiddenInformation.length,
                ].reduce((a, b) => a + b, 0)}{" "}
                construct(s) flagged
              </p>
            </div>
          )}
          {result.aiAct.aiSurfaces.length > 0 && (
            <div className="mt-4">
              <AiActBadge
                disclosurePresent={result.aiAct.disclosurePresent}
                surfaceCount={result.aiAct.aiSurfaces.length}
                t={t}
              />
              <ul className="mt-2.5 space-y-1">
                {result.aiAct.aiSurfaces.slice(0, 5).map((surface, index) => (
                  <li key={index} className="text-[12.5px] text-ink-2">
                    {surface.kind} {surface.vendor ? `(${surface.vendor})` : ""}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {result.impressum.detected && (
            <div className="mt-4">
              <p className="label mb-1.5 flex items-center gap-1.5">
                <Landmark size={12} aria-hidden />
                DDG § 5 Impressum
              </p>
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[12.5px] text-ink-2">
                {/* Icon and colour both, never colour alone: this is the
                    statutory identity duty, and "did they publish an email"
                    should not be answerable only by hue. */}
                {[
                  ["Name", result.impressum.hasCompanyName],
                  ["Address", result.impressum.hasPostalAddress],
                  ["Phone", result.impressum.hasPhone],
                  ["Email", result.impressum.hasEmail],
                  ["Register", result.impressum.hasRegisterEntry],
                  ["VAT", result.impressum.hasVatId],
                ].map(([label, ok]) => (
                  <StatusChip
                    key={String(label)}
                    ok={Boolean(ok)}
                    yes={String(label)}
                    no={String(label)}
                  />
                ))}
              </div>
            </div>
          )}
        </Section>
      </div>

      <Section
        title={t("section.evidence")}
        description={result.seal.verificationInstructions}
      >
        <Evidence result={result} t={t} shareToken={shareToken} />
      </Section>

      {restoreRefusals.length > 0 && (
        <Section
          title={t("section.recordIntegrity")}
          description={t("recordIntegrity.note")}
        >
          <p className="text-[13px] font-medium text-fail">
            {t(
              restoreRefusals.length === 1
                ? "recordIntegrity.one"
                : "recordIntegrity.many",
            ).replace("{n}", String(restoreRefusals.length))}
          </p>
          <ul className="mt-2.5 space-y-2.5">
            {restoreRefusals.map((refusal) => (
              <li
                key={`${refusal.at}/${refusal.file}`}
                className="flex gap-2.5 text-[12.5px] leading-relaxed"
              >
                <ShieldAlert
                  size={14}
                  className="mt-0.5 shrink-0 text-fail"
                  aria-hidden
                />
                <span className="max-w-[80ch]">
                  <span className="font-mono text-[12px] text-ink-2">
                    {new Date(refusal.at).toLocaleString(locale)}
                  </span>
                  {" · "}
                  <span className="font-medium break-all text-ink">
                    {refusal.file}
                  </span>
                  {" — "}
                  <span className="text-ink-2">{refusal.reason}</span>
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-3 max-w-[80ch] text-[12px] leading-relaxed text-ink-3">
            {t("recordIntegrity.outsideSeal")}
          </p>
        </Section>
      )}

      {priorDeletions.length > 0 && (
        <Section
          title={t("section.deletionHistory")}
          description={t("deletionHistory.note")}
        >
          <p className="text-[13px] font-medium text-ink">
            {t(
              priorDeletions.length === 1
                ? "deletionHistory.one"
                : "deletionHistory.many",
            ).replace("{n}", String(priorDeletions.length))}
          </p>
          <ul className="mt-2.5 space-y-2.5">
            {priorDeletions.map((entry) => (
              <li
                key={`${entry.id}/${entry.deletedAt}`}
                className="flex gap-2.5 text-[12.5px] leading-relaxed"
              >
                <Trash2
                  size={14}
                  className="mt-0.5 shrink-0 text-ink-3"
                  aria-hidden
                />
                <span className="max-w-[80ch]">
                  <span className="text-ink-2">{t("deleted.taken")}: </span>
                  <span className="font-mono text-[12px] text-ink-2">
                    {new Date(entry.finishedAt).toLocaleString(locale)}
                  </span>
                  {" · "}
                  <span className="font-medium text-ink">
                    {t("deleted.score")}: {entry.score}
                  </span>
                  {" · "}
                  <span className="text-ink-2">
                    {t("deleted.when")}:{" "}
                    {new Date(entry.deletedAt).toLocaleString(locale)}
                  </span>
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-3 max-w-[80ch] text-[12px] leading-relaxed text-ink-3">
            {t("deletionHistory.outsideSeal")}
          </p>
        </Section>
      )}

      {!shareToken && (
        <Section title={t("section.remediation")}>
          <Remediation result={result} t={t} />
        </Section>
      )}

      <Section title={t("section.limitations")}>
        {result.scope && (
          <div className="mb-5 rounded-[var(--r-inner)] border border-line-soft p-4">
            <h3 className="text-[13px] font-semibold text-ink">
              {t("section.scope")}
            </h3>
            <p className="mt-1 mb-3 max-w-[78ch] text-[12.5px] leading-relaxed text-ink-2">
              {t("scope.note")}
            </p>
            <p className="mb-3 text-[12px] font-medium text-ink-2">
              {t("scope.assessed").replace(
                "{count}",
                String(result.scope.assessed),
              )}
            </p>
            <ul className="space-y-2.5">
              {result.scope.unassessed.map((regime) => (
                <li key={regime.id} className="text-[12.5px] leading-relaxed">
                  <span className="font-medium text-ink">{regime.name}</span>
                  <span className="text-ink-3">
                    {" · "}
                    {regime.jurisdiction}
                    {" · "}
                    {t(`scope.status.${regime.status}`)}
                  </span>
                  <p className="mt-0.5 max-w-[78ch] text-ink-2">
                    {regime.reason}
                  </p>
                </li>
              ))}
            </ul>
          </div>
        )}
        <ul className="space-y-2.5">
          {result.limitations.map((limitation, index) => (
            <li
              key={index}
              className="flex gap-2.5 text-[13px] leading-relaxed text-ink-2"
            >
              <Radar
                size={14}
                className="mt-0.5 shrink-0 text-ink-3"
                aria-hidden
              />
              <span className="max-w-[78ch]">{limitation}</span>
            </li>
          ))}
        </ul>
      </Section>

      <p className="flex items-start gap-2.5 px-2 pb-2 text-[12.5px] leading-relaxed text-ink-2">
        <ScrollText size={14} className="mt-0.5 shrink-0" aria-hidden />
        <span className="max-w-[78ch]">{t("disclaimer")}</span>
      </p>

      <p className="flex items-center gap-2 px-2 pb-6 text-[12px] text-ink-3">
        <BadgeCheck size={13} aria-hidden />
        <span className="font-mono">{result.seal.root}</span>
        <Lock size={11} aria-hidden />
        <span>{result.seal.signatureAlgorithm}</span>
        <Globe2 size={11} aria-hidden />
        <span>
          {t("territoriality.hosting")} {result.territoriality.hostingRegion}
        </span>
        <SeverityMark severity="info" label="" />
      </p>
    </div>
  );
}
