/**
 * The manual annex, read for a dossier that is about to be printed or mailed.
 *
 * This read used to gate the export. `api.listAttestations` throws on a 404,
 * the rejection travelled up the export chain, and the operator got a banner
 * reading "The PDF could not be exported: HTTP 404" with no PDF behind it: the
 * client's document was lost because an optional enrichment could not be
 * fetched. A record the engine can no longer name, a restarted process, a
 * console that still has the report open from its own history — each of them
 * produced a report page with no export, which is the worst of both outcomes.
 *
 * So the failure is caught here and turned into a fact the dossier can state.
 * `unreadable` is deliberately not the same value as "no annex": an engine that
 * answers with an empty annex has said there is nothing to print, while an
 * engine that could not be asked has said nothing at all. A dossier that
 * printed neither would read as "no manual checks were filed", which is a claim
 * about the client's own paperwork that this page has no basis to make.
 */
export interface AnnexForExport<T> {
  /** The annex as the engine holds it, or null when there is none to print. */
  annex: T | null;
  /** Whether the read failed, so the copy being printed must say so. */
  unreadable: boolean;
}

export async function readAnnexForExport<T>(
  live: boolean,
  read: () => Promise<T>,
): Promise<AnnexForExport<T>> {
  // A static build has no engine to ask, and that is not a failure: the bundled
  // sample exports without an annex exactly as it always has.
  if (!live) return { annex: null, unreadable: false };
  try {
    return { annex: await read(), unreadable: false };
  } catch {
    return { annex: null, unreadable: true };
  }
}
