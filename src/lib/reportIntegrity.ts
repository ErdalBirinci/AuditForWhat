/**
 * Which integrity check a report may make.
 *
 * The operator's evidence route replays the record and compares its seal;
 * the public verify route answers the same question from the open index. A
 * shared report is opened by somebody with no operator token, so asking the
 * operator route would answer 401 — and on a host that still mounted the
 * token gate, that 401 would replace the dossier with a login prompt.
 *
 * The rule lives here rather than inside a component so it can be exercised
 * without a browser: a shared report calls only the public route, while the
 * console keeps its richer operator check and falls back to the public one.
 */
export interface IntegrityCheckResult {
  ok: boolean;
  recordCovered: boolean;
}

export interface IntegrityCheckSources {
  verifyEvidence: (id: string) => Promise<{
    chain: { ok: boolean };
    rootMatches: boolean;
    recordMatches?: boolean | null;
  }>;
  verifyAudit: (id: string) => Promise<{ chain: { ok: boolean } }>;
}

export async function checkReportIntegrity(
  id: string,
  shared: boolean,
  sources: IntegrityCheckSources,
): Promise<IntegrityCheckResult> {
  if (!shared) {
    try {
      const response = await sources.verifyEvidence(id);
      return {
        ok:
          response.chain.ok &&
          response.rootMatches &&
          response.recordMatches !== false,
        recordCovered: response.recordMatches === true,
      };
    } catch {
      /* The open endpoint below still answers when the operator check does not. */
    }
  }
  const response = await sources.verifyAudit(id);
  return { ok: response.chain.ok, recordCovered: false };
}
