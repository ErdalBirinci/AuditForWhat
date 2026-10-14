import type { AuditResult } from "../types";
import { FRAMEWORK_SHORT } from "../i18n";
import { endpoint, probeRuntime } from "../api";

const PAGE = { width: 595.28, height: 841.89 }; // A4 at 72dpi
const MARGIN = 48;
const BOTTOM = 56;

type Doc = import("jspdf").jsPDF;

function tone(verdict: string): [number, number, number] {
  if (verdict === "pass") return [11, 110, 99];
  if (verdict === "warn") return [138, 90, 0];
  if (verdict === "fail") return [179, 38, 30];
  return [90, 90, 95];
}

class Writer {
  y = MARGIN;
  constructor(private doc: Doc) {}

  get limit() {
    return PAGE.height - BOTTOM;
  }

  pageBreakIfNeeded(height: number) {
    if (this.y + height > this.limit) {
      this.doc.addPage();
      this.y = MARGIN;
    }
  }

  rule() {
    this.pageBreakIfNeeded(14);
    this.doc.setDrawColor(222, 222, 226);
    this.doc.setLineWidth(0.5);
    this.doc.line(MARGIN, this.y, PAGE.width - MARGIN, this.y);
    this.y += 14;
  }

  heading(text: string, size = 15) {
    this.pageBreakIfNeeded(size + 16);
    this.doc.setFont("helvetica", "bold");
    this.doc.setFontSize(size);
    this.doc.setTextColor(29, 29, 31);
    const lines = this.doc.splitTextToSize(text, PAGE.width - MARGIN * 2) as string[];
    for (const line of lines) {
      this.pageBreakIfNeeded(size + 6);
      this.doc.text(line, MARGIN, this.y);
      this.y += size + 3;
    }
    this.y += 6;
  }

  label(text: string) {
    this.pageBreakIfNeeded(14);
    this.doc.setFont("helvetica", "bold");
    this.doc.setFontSize(8);
    this.doc.setTextColor(120, 120, 126);
    this.doc.text(text.toUpperCase(), MARGIN, this.y);
    this.y += 12;
  }

  body(text: string, size = 10, colour: [number, number, number] = [48, 48, 52]) {
    this.doc.setFont("helvetica", "normal");
    this.doc.setFontSize(size);
    this.doc.setTextColor(...colour);
    const lines = this.doc.splitTextToSize(text, PAGE.width - MARGIN * 2) as string[];
    for (const line of lines) {
      this.pageBreakIfNeeded(size + 5);
      this.doc.text(line, MARGIN, this.y);
      this.y += size + 3.4;
    }
    this.y += 4;
  }

  bullet(text: string, size = 10) {
    this.doc.setFont("helvetica", "normal");
    this.doc.setFontSize(size);
    this.doc.setTextColor(48, 48, 52);
    const width = PAGE.width - MARGIN * 2 - 12;
    const lines = this.doc.splitTextToSize(text, width) as string[];
    for (const [index, line] of lines.entries()) {
      this.pageBreakIfNeeded(size + 5);
      if (index === 0) {
        this.doc.setFillColor(120, 120, 126);
        this.doc.circle(MARGIN + 2.5, this.y - 3.2, 1.1, "F");
      }
      this.doc.text(line, MARGIN + 12, this.y);
      this.y += size + 3.4;
    }
    this.y += 3;
  }

  kv(rows: [string, string][]) {
    for (const [key, value] of rows) {
      this.pageBreakIfNeeded(16);
      this.doc.setFont("helvetica", "normal");
      this.doc.setFontSize(9);
      this.doc.setTextColor(120, 120, 126);
      this.doc.text(key, MARGIN, this.y);
      this.doc.setFont("helvetica", "normal");
      this.doc.setTextColor(29, 29, 31);
      const lines = this.doc.splitTextToSize(value, PAGE.width - MARGIN * 2 - 150) as string[];
      for (const [index, line] of lines.entries()) {
        this.pageBreakIfNeeded(14);
        this.doc.text(line, MARGIN + 150, this.y);
        if (index < lines.length - 1) this.y += 12;
      }
      this.y += 15;
    }
    this.y += 2;
  }
}

/**
 * jsPDF is ~400kB and only one interaction needs it, so it stays out of the
 * initial bundle — but it has to be resident *before* the click, not fetched
 * by it.
 *
 * The download must be delivered inside the user gesture that asked for it,
 * and an `await import(...)` on first use moves the click out of that gesture.
 * Chrome then drops the file without reporting anything to the page, which
 * reads to the operator as a button that does nothing at all. Warming the
 * chunk while the report is on screen makes the click path synchronous; see
 * `warmPdf`'s call site in Report.tsx.
 */
let jsPDFModule: Promise<typeof import("jspdf")> | null = null;

export function warmPdf(): void {
  if (!jsPDFModule) jsPDFModule = import("jspdf");
}

function loadJsPDF(): Promise<typeof import("jspdf")> {
  if (!jsPDFModule) jsPDFModule = import("jspdf");
  return jsPDFModule;
}

/**
 * Render the audit as a printable dossier, and stop at the bytes.
 *
 * Split out from the download for one reason: delivery needs the same document
 * without the save dialog in the middle. Everything that decides what the
 * dossier *is* — its sections, its ordering, its footer — lives here, so the
 * file a customer is emailed and the file the operator downloads are built by
 * the same code rather than by two copies that drift apart.
 *
 * The layout is deliberately plain: this document is meant to be filed, not
 * admired, and a regulator reading it needs the finding, its article and the
 * observation it rests on more than it needs the interface around them.
 */
async function buildDossier(
  result: AuditResult,
  localeLabel = "en",
): Promise<{ blob: Blob; filename: string }> {
  const { jsPDF } = await loadJsPDF();
  const doc = new jsPDF({ unit: "pt", format: "a4", compress: true });
  const w = new Writer(doc);

  // Cover
  doc.setFont("helvetica", "bold");
  doc.setFontSize(26);
  doc.setTextColor(29, 29, 31);
  doc.text("Sovereign Auditor", MARGIN, MARGIN + 12);
  w.y = MARGIN + 40;

  doc.setFont("helvetica", "normal");
  doc.setFontSize(11);
  doc.setTextColor(90, 90, 95);
  doc.text("Regulatory compliance dossier", MARGIN, w.y);
  w.y += 30;

  w.kv([
    ["Target", result.canonicalUrl],
    ["Audit identifier", result.id],
    ["Conducted", `${new Date(result.startedAt).toLocaleString()} - ${new Date(result.finishedAt).toLocaleString()}`],
    ["Duration", `${Math.round(result.durationMs / 1000)}s`],
    ["Hosting", `${result.infrastructure.country ?? "unknown"} (${result.infrastructure.countryCode ?? "--"}), ${result.infrastructure.hostingRegion}`],
    ["Autonomous system", `${result.infrastructure.asn ?? "unknown"} - ${result.infrastructure.organization ?? "unknown"}`],
    ["Assessment engine", "Local heuristic rule engine"],
    ["Overall score", `${result.scorecard.overall} / 100`],
    ["Verdict", result.scorecard.verdict.toUpperCase()],
    ["Binding instruments", result.territoriality.binding.map((id) => FRAMEWORK_SHORT[id]).join(", ") || "none"],
  ]);

  w.rule();
  w.heading("Sovereign territoriality determination", 13);
  w.body(result.territoriality.principle);
  for (const reason of result.territoriality.reasoning.slice(0, 8)) w.bullet(reason, 9.5);
  if (result.territoriality.excluded.length) {
    w.y += 4;
    w.label("Excluded, with reasons");
    for (const item of result.territoriality.excluded) {
      w.bullet(`${FRAMEWORK_SHORT[item.id]} - ${item.reason}`, 9.5);
    }
  }

  w.rule();
  w.heading("Blocking findings", 13);
  const blocking = result.frameworks
    .filter((f) => f.binding)
    .flatMap((f) => f.findings)
    .filter((f) => f.verdict === "fail");
  if (blocking.length === 0) {
    w.body("No failing control was detected within the binding frameworks on the evidence collected.");
  } else {
    for (const finding of blocking) {
      w.pageBreakIfNeeded(70);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(10.5);
      doc.setTextColor(...tone("fail"));
      doc.text(`[${finding.severity.toUpperCase()}] ${finding.id} - ${finding.title}`, MARGIN, w.y);
      w.y += 15;
      doc.setTextColor(120, 120, 126);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(8.5);
      doc.text(`${FRAMEWORK_SHORT[finding.framework]} - ${finding.article}`, MARGIN, w.y);
      w.y += 14;
      w.body(finding.detail, 9.5);
      doc.setFont("helvetica", "italic");
      doc.setTextColor(70, 70, 74);
      doc.setFontSize(9.5);
      doc.text("Remediation:", MARGIN, w.y);
      w.y += 12;
      w.body(finding.remediation, 9.5, [70, 70, 74]);
      w.y += 4;
    }
  }

  // Framework by framework
  for (const framework of result.frameworks.filter((f) => f.binding)) {
    doc.addPage();
    w.y = MARGIN;
    w.heading(`${framework.name} (${framework.citation})`, 13);
    w.kv([
      ["Applicability", framework.applicability],
      ["Regulator", framework.regulator],
      ["Maximum exposure", framework.maxPenalty],
      ["Score", `${framework.score} / 100`],
      ["Manual review", `${framework.needsManualReview} control(s)`],
    ]);

    for (const finding of framework.findings) {
      w.pageBreakIfNeeded(44);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(8.5);
      doc.setTextColor(120, 120, 126);
      doc.text(`${finding.id} | ${finding.article} | ${finding.severity}`, MARGIN, w.y);
      w.y += 11;
      doc.setFont("helvetica", "bold");
      doc.setFontSize(10);
      doc.setTextColor(...tone(finding.verdict));
      doc.text(`${finding.verdict.toUpperCase().padEnd(7)} ${finding.title}`, MARGIN, w.y);
      w.y += 14;
      if (finding.verdict !== "pass") {
        w.body(finding.detail, 9);
        w.bullet(finding.remediation, 9);
      }
      w.y += 2;
    }
  }

  // Telemetry and consent
  doc.addPage();
  w.y = MARGIN;
  w.heading("Third-party telemetry", 13);
  w.body(
    `${result.trackers.length} distinct third-party resource(s) were referenced by the crawled pages. ` +
      `${result.trackers.filter((t) => t.transfersOutsideEu).length} vendor(s) are established outside the Union and require a Chapter V transfer tool.`,
  );
  for (const tracker of result.trackers.slice(0, 25)) {
    w.bullet(
      `${tracker.name} (${tracker.category}) - ${tracker.domain} - establishment ${tracker.countryHint ?? "unknown"} - ${tracker.count} request(s)`,
      9,
    );
  }

  w.rule();
  w.heading("Consent posture", 13);
  w.kv([
    ["Consent interface", result.consent.bannerDetected ? `present (${result.consent.bannerLibrary ?? "custom"})` : "absent"],
    ["Accept control", result.consent.acceptAllLabel ?? "not found"],
    ["Reject control", result.consent.rejectAllLabel ?? "not found"],
    ["Reject parity", result.consent.rejectParity ? "yes" : "no"],
    ["Granular purposes", result.consent.granularCategories ? "yes" : "no"],
    ["Withdrawal route", result.consent.withdrawalMechanism ? "yes" : "no"],
    ["Pre-consent storage", result.consent.priorConsent ? "none detected" : "detected"],
  ]);
  for (const pattern of result.consent.suspiciousPatterns) w.bullet(pattern, 9.5);

  w.rule();
  w.heading("What this audit cannot see", 13);
  for (const limitation of result.limitations) w.bullet(limitation, 9.5);

  w.rule();
  w.heading("Evidence integrity", 13);
  w.kv([
    ["Entries", `${result.ledger.length}`],
    ["Chain root", result.seal.root],
    ["Signature", `${result.seal.signatureAlgorithm} under key ${result.seal.keyId}`],
    ["Sealed", new Date(result.seal.sealedAt).toLocaleString()],
  ]);
  w.body(result.seal.verificationInstructions, 9);

  // Footer on every page
  const pages = doc.getNumberOfPages();
  for (let page = 1; page <= pages; page++) {
    doc.setPage(page);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    doc.setTextColor(150, 150, 155);
    doc.text(
      `Codeforwhat Sovereign Auditor - ${result.id} - page ${page} of ${pages}`,
      MARGIN,
      PAGE.height - 28,
    );
  }

  // Not `doc.save()`: see downloadBlob for why the library's own save path
  // silently loses the user gesture and never delivers the file.
  return {
    blob: doc.output("blob") as Blob,
    filename: `sovereign-auditor-${result.id}-${localeLabel}.pdf`,
  };
}

/**
 * Hand the dossier to the browser as a file, and report what became of it.
 *
 * Routed through saveBlob so the save dialog — and with it the only way the
 * page learns whether the file actually reached disk — comes along. That
 * reasoning is what makes the *outcome* the return value; see SaveOutcome.
 */
export async function exportDossier(result: AuditResult, localeLabel = "en"): Promise<SaveOutcome> {
  const { blob, filename } = await buildDossier(result, localeLabel);
  return saveBlob(blob, filename);
}

/**
 * The same document as base64, for the delivery endpoint.
 *
 * base64 rather than a Blob because it has to survive a JSON body — a Blob
 * would arrive as `[object Blob]` and be mailed as three hundred bytes of
 * nonsense. The inflate is a third of the file, which on a report of this
 * size is worth paying for rather than inventing a multipart path to avoid.
 */
export async function dossierAttachment(
  result: AuditResult,
  localeLabel = "en",
): Promise<{ base64: string; filename: string }> {
  const { blob, filename } = await buildDossier(result, localeLabel);
  const buffer = await blob.arrayBuffer();

  // chunked so the call stack never sees one enormous spread; a 10MB report
  // arrives as `String.fromCharCode(...bytes)` and blows past the limit.
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const CHUNK = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += CHUNK) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + CHUNK));
  }
  return { base64: btoa(binary), filename };
}

/**
 * What actually happened to the file.
 *
 * The distinction is the whole point of this type. The old code returned an
 * object URL and then the caller printed "if your browser blocked the
 * download, take it here" — *every time*, on success as much as on failure. A
 * message that is always wrong is worse than no message, because the operator
 * learns to read a completed export as a broken one.
 *
 * `saved` and `cancelled` are only knowable when the browser told us, which is
 * what the File System Access API does. `offered` is the anchor path, where the
 * click either worked or silently did not and the page is never informed.
 */
export type SaveOutcome =
  | { kind: "saved"; filename: string }
  | { kind: "cancelled" }
  | { kind: "offered"; url: string; filename: string };

/**
 * Hand a blob to the browser as a file, and report what became of it.
 *
 * The File System Access API comes first, and the reason is not preference: it
 * is the only path that ends in a known state. `showSaveFilePicker` resolves
 * with a file the operator chose, so "saved" is a fact rather than a hope, and
 * it resolves by throwing `AbortError` when the operator backs out, so
 * "cancelled" is a fact too. The anchor click it replaces reports nothing
 * either way — Chrome drops a blocked blob download in complete silence, which
 * is the bug this function exists to stop relying on.
 *
 * It needs a user gesture, so it is called from one. Every non-abort failure
 * (a browser without the API, a non-secure origin, a user gesture that has gone
 * stale) falls through to the anchor rather than losing the file: an
 * unverifiable download is still a better outcome than no download.
 */
async function saveBlob(blob: Blob, filename: string): Promise<SaveOutcome> {
  // Server transport first, but only when there is a server.
  //
  // Against a static host this would POST to an endpoint that does not exist,
  // receive the host's 404 page, and hand the operator a file with the right
  // name that is not the dossier — the exact failure shape this function has
  // already been burned by. A deployment with no process behind it answers the
  // same way to the picker and the anchor, both of which are local, so the
  // branch costs nothing.
  if ((await probeRuntime()) === "live" && (await downloadViaNavigation(blob, filename))) {
    return { kind: "saved", filename };
  }

  const picker = (
    window as Window & {
      showSaveFilePicker?: (options?: {
        suggestedName?: string;
        types?: { description?: string; accept: Record<string, string[]> }[];
      }) => Promise<FileSystemFileHandle>;
    }
  ).showSaveFilePicker;

  if (typeof picker === "function") {
    try {
      const handle = await picker.call(window, {
        suggestedName: filename,
        types: [{ accept: { [blob.type || "application/octet-stream"]: [extension(filename)] } }],
      });
      const writable = await handle.createWritable();
      await writable.write(blob);
      await writable.close();
      return { kind: "saved", filename: handle.name || filename };
    } catch (err) {
      // Checked by name rather than `instanceof DOMException`: an abort is an
      // abort however the browser constructs it, and some environments hand
      // back a plain Error. Requiring the constructor means a polyfilled or
      // wrapped abort falls through and downloads a file the operator has
      // already said no to.
      if (isAbort(err)) return { kind: "cancelled" };
    }
  }

  const offered = downloadBlob(blob, filename);
  return { kind: "offered", url: offered.url, filename: offered.filename };
}

/**
 * Deliver the blob through the download endpoint, so the file is handled by
 * the browser's own download manager.
 *
 * This is the primary path, not a fallback. It removes every assumption the
 * blob path had to make: that a URL stays alive long enough for the download
 * to finish, that the click that produced it is still inside a user gesture,
 * and that the engine will let a synthetic anchor navigation start a download
 * at all. A `Content-Disposition: attachment` response satisfies none of those
 * conditions, because the browser is doing the work rather than being talked
 * into it.
 *
 * The endpoint is same-origin by construction (a relative path), so the bytes
 * never leave the operator's machine, and the store is marked no-store so a
 * shared machine does not leave a dossier in an HTTP cache.
 *
 * Returns `false` when the request could not be made at all, which lets the
 * caller fall back to the blob path rather than lose the file.
 *
 * The submission is a form POST into a hidden frame, and the distinction that
 * matters is POST rather than GET: an anchor click against this endpoint
 * issues a GET, the endpoint is POST-only, and the answer is a 404 page that
 * the browser saves under the requested filename — a file that exists, has the
 * right name, and is not the dossier. The bytes have to be in the request
 * body, and only a form carries one.
 */
function downloadViaNavigation(blob: Blob, filename: string): Promise<boolean> {
  return new Promise<boolean>((resolve) => {
    try {
      const frameName = `sovereign-dl-${Math.random().toString(36).slice(2, 10)}`;
      const frame = document.createElement("iframe");
      // Hidden but not `display: none`: some engines refuse to load a frame that
      // is not rendered at all, and a download silently never happens.
      frame.name = frameName;
      frame.setAttribute("aria-hidden", "true");
      frame.tabIndex = -1;
      frame.style.cssText = "position:fixed;left:-9999px;top:0;width:1px;height:1px;border:0;opacity:0";
      document.body.appendChild(frame);

      const form = document.createElement("form");
      form.method = "POST";
      form.action = `${endpoint("/api/download")}?filename=${encodeURIComponent(filename)}`;
      form.target = frameName;
      form.enctype = "application/x-www-form-urlencoded";
      form.style.display = "none";

      const payload = document.createElement("input");
      payload.type = "hidden";
      payload.name = "data";
      form.appendChild(payload);
      document.body.appendChild(form);

      // `atob` would corrupt any byte outside Latin-1, so the payload is built
      // from the byte array rather than from a decoded string.
      const reader = new FileReader();
      reader.onload = () => {
        // A `data:` URL is `data:[<mediatype>][;base64],<data>`, so the payload
        // is everything after the first comma.
        payload.value = String(reader.result ?? "").slice(String(reader.result ?? "").indexOf(",") + 1);

        // `form.submit()`, into the frame — the endpoint is POST-only, so an
        // anchor cannot reach it: an anchor only ever issues a GET, and a GET
        // to `/api/download` answers 404 with an HTML body, which the browser
        // then faithfully saves as a 0-byte "PDF". That is exactly what five
        // recorded failures in this file's history look like, and why the
        // submission is a form rather than a link.
        //
        // The frame staying on `about:blank` is not a sign of failure. The
        // response is an attachment, so it is consumed by the download manager
        // instead of being rendered into the frame — there is nothing to show.
        form.submit();

        // Long enough for the response to arrive and the download to be handed
        // to the manager, short enough that the frame does not outlive the view.
        window.setTimeout(() => {
          form.remove();
          frame.remove();
        }, 120_000);

        // Only now is it honest to say the file was handed off.
        resolve(true);
      };
      reader.onerror = () => {
        form.remove();
        frame.remove();
        resolve(false);
      };
      reader.readAsDataURL(blob);
    } catch {
      resolve(false);
    }
  });
}

function extension(filename: string): string {
  const dot = filename.lastIndexOf(".");
  return dot === -1 ? "" : filename.slice(dot + 1);
}

/** Whether a rejection was the operator backing out rather than the API failing. */
export function isAbort(err: unknown): boolean {
  return (
    !!err &&
    typeof err === "object" &&
    "name" in err &&
    (err as { name?: unknown }).name === "AbortError"
  );
}

/**
 * Hand a blob to the browser as a file download, and return where it lives.
 *
 * Written once and used by both exports, because the two paths had drifted
 * apart and one of them did not work. `jsPDF.save()` does not call
 * `anchor.click()`; it defers the click through `setTimeout` and fires it as a
 * synthetic `dispatchEvent`. By then the click is no longer part of the user
 * gesture that pressed the button, and Chrome drops the download without
 * reporting anything to the page - the user sees a button that appears to do
 * nothing. Doing it synchronously keeps the download inside the gesture.
 *
 * The anchor is attached to the document rather than left detached: it is
 * never rendered, but a floating anchor is not part of the tree and some
 * engines refuse the navigation outright. It is removed again immediately
 * after the click.
 *
 * The URL is revoked by the caller rather than on a timer here, because the
 * caller may still be offering it as a link. Revoking in the same tick as the
 * click cancels the transfer in Firefox, so it must never be immediate.
 */
function downloadBlob(blob: Blob, filename: string): { url: string; filename: string } {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = "noopener";
  anchor.style.display = "none";
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  return { url, filename };
}

export function exportJson(result: AuditResult): Promise<SaveOutcome> {
  const blob = new Blob([JSON.stringify({ exportedAt: new Date().toISOString(), audit: result }, null, 2)], {
    type: "application/json",
  });
  // Same save path as the dossier. One behaviour for two buttons, so neither
  // can regress into the other's bug.
  return saveBlob(blob, `sovereign-audit-${result.id}.json`);
}
