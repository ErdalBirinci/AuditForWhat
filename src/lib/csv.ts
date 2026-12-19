import type { AuditResult } from "../types";
import { dossierFilename } from "../shared/dossierName";
import { saveBlob, type SaveOutcome } from "./pdf";

/**
 * The dossier's findings as a table a spreadsheet can open.
 *
 * The console has always exported the dossier as a PDF and the record as JSON.
 * Both are the wrong shape for the question a client's engineer asks next:
 * which controls failed, how severe they are, and what was excluded — sorted,
 * filtered and pasted into a tracker. That work is done in a spreadsheet, and
 * retyping forty rows from a PDF is where transcription errors enter a
 * remediation plan.
 *
 * Two details are not free choices:
 *
 *   - CRLF line endings and quoted fields, per RFC 4180. A title carrying a
 *     comma or a quote is the common case, not the exception, and a writer that
 *     only escapes commas produces a file whose columns shift mid-row.
 *   - a UTF-8 BOM. Without it, a spreadsheet opening the file on a Turkish or
 *     German machine reads "İçerik" as mojibake, and the first thing the reader
 *     sees is that the export is broken rather than that their locale is.
 *
 * Every framework is exported, with a `binding` column saying which ones the
 * audit actually held this target to. Dropping excluded instruments silently
 * would make the file disagree with the report about how many controls exist.
 */

/** The columns, in the order a reader scans them. */
export const FINDINGS_COLUMNS = [
  "framework",
  "article",
  "control",
  "title",
  "verdict",
  "severity",
  "confidence",
  "binding",
] as const;

/**
 * One field, quoted only when it has to be.
 *
 * A local copy rather than the server's `csvField`: that module carries the
 * whole classification tables, and importing it here would put the vendor
 * knowledge base into the public bundle to reuse eight lines.
 */
function field(value: string | null | undefined): string {
  const text = value ?? "";
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** The whole table, header first, with every finding of every instrument. */
export function findingsCsv(result: AuditResult): string {
  const rows: string[][] = [[...FINDINGS_COLUMNS]];
  for (const framework of result.frameworks) {
    for (const finding of framework.findings) {
      rows.push([
        framework.id,
        finding.article,
        finding.id,
        finding.title,
        finding.verdict,
        finding.severity,
        finding.confidence,
        framework.binding ? "binding" : "excluded",
      ]);
    }
  }
  return `\uFEFF${rows.map((row) => row.map(field).join(",")).join("\r\n")}\r\n`;
}

/** The dossier's file name with the product and the format swapped. */
export function findingsFilename(result: AuditResult): string {
  return dossierFilename(result.target, result.finishedAt)
    .replace(/_AuditForWhat_Audit_Result_/, "_AuditForWhat_Findings_")
    .replace(/\.pdf$/, ".csv");
}

/** Hand the table to the browser, and report what became of the file. */
export async function exportFindingsCsv(
  result: AuditResult,
): Promise<SaveOutcome> {
  const blob = new Blob([findingsCsv(result)], {
    type: "text/csv;charset=utf-8",
  });
  return saveBlob(blob, findingsFilename(result));
}
