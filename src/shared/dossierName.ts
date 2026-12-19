/**
 * The file name the dossier ships under: the audited domain, the product's
 * name, the day the audit ran — `selfhack.ai_AuditForWhat_Audit_Result_2026-10-16.pdf`.
 *
 * The domain rather than the audit id because that is what the file is
 * filed under weeks later ("the selfhack report") — the id is one string of
 * hex the operator never searches for. The day is sliced from the record's
 * own UTC timestamp, so the name is as immutable as the record is:
 * regenerating the PDF never changes it. The language is left out on
 * purpose; the page it was exported from says that, and two exports of the
 * same domain on the same day are disambiguated by the browser the way any
 * duplicate download always has been.
 *
 * Both the export the operator downloads and the attachment the customer
 * is mailed go through this one function, so the two copies of the same
 * dossier cannot drift apart.
 */
export function dossierFilename(
  target: string,
  finishedAt: string | null | undefined,
): string {
  let host = "";
  try {
    host = new URL(target).hostname;
  } catch {
    // A record stored without a parseable URL still deserves a name; the
    // sanitiser below reduces whatever it holds to filename-safe pieces.
    host = target;
  }
  const domain =
    host
      .replace(/^www\./i, "")
      .replace(/[^a-z0-9.-]/gi, "-")
      .replace(/^[-.]+/, "")
      .replace(/[-.]+$/, "") || "site";
  const day =
    /^\d{4}-\d{2}-\d{2}/.exec(String(finishedAt ?? ""))?.[0] ?? "undated";
  return `${domain}_AuditForWhat_Audit_Result_${day}.pdf`;
}
