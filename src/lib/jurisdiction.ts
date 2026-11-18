/**
 * The engine writes jurisdiction reasoning as one long paragraph.
 *
 * It is built in three parts, in a fixed order: the presumption the hosting
 * location produced, the note that the presumption is only a starting point,
 * and then one block per instrument saying what its own trigger is. That order
 * is the engine's contract with the reader, so it is worth reading as parts
 * rather than as a wall of prose — the section sets the presumption as a lead
 * and each instrument's reason beside the instrument it belongs to.
 *
 * Parsing is best-effort by design: whatever cannot be read as a block is kept
 * in `overflow` and printed unchanged. A record whose prose drifted must lose
 * its formatting, never its content.
 */

export interface JurisdictionReason {
  /** The instrument, spelled the way the engine spells it. */
  name: string;
  /** Why it is, or is not, binding on this service. */
  text: string;
  /** The same reason, cut down to the sentences that say something new. */
  gist: string;
}

export interface JurisdictionReading {
  /** What the hosting location presumed, before any instrument was weighed. */
  presumption: string;
  /** The engine's warning that the presumption is not the conclusion. */
  trigger: string;
  reasons: JurisdictionReason[];
  /** How many prose paragraphs the reading accounts for, for the summary. */
  paragraphs: number;
}

const TRIGGER_MARKER =
  "That presumption is a starting point, not a conclusion:";

/**
 * A block starts at the beginning of a sentence with a short name and a colon:
 * `ePrivacy:`, `UK GDPR:`, `Ley 25.326:`, `DDG § 5:`. The name may carry
 * digits, section marks, parentheses and periods inside a version number, so
 * it is bounded by length and by punctuation that ends prose rather than by a
 * word character class alone. The first letter may be lower case: the engine
 * spells ePrivacy and eIDAS the way their own instruments do.
 */
const BLOCK = /(?:^|(?<=[.!?])\s)([A-Za-z][A-Za-z0-9§().'’&/\- ]{0,40}?):\s+/g;

/**
 * Sentences that only restate the conclusion the panel already draws.
 *
 * The engine closes most blocks the same way — "reported as a cross-reference,
 * not as binding law", "reported as a reference obligation", "the regional
 * baseline is reported for cross-border planning only" — because it is
 * writing a record, not a screen. Twenty of those in a row bury the one
 * sentence that differs between them: the trigger. The panel leads with the
 * trigger and keeps every word of the reason in `text`.
 *
 * Only sentences after the first are tested, so a block whose *opening*
 * sentence is the restatement is never emptied.
 */
const RESTATEMENT =
  /cross-reference|reported (?:as|for)|excluded from the binding set|reference (?:framework|obligation)|best-practice baseline|baseline (?:only|is reported)|voluntary conformance|benchmark rather than|not as binding law|applied as a|readiness/i;

/**
 * A full stop that does not end the sentence.
 *
 * A sentence boundary is a full stop followed by a capital, which is safe for
 * citations — "Art. 3(2)", "§ 1798.140(d)" and "Ley 25.326" all continue with
 * a digit, not a capital. The exception is a short token that ends in a full
 * stop of its own: "Art. New York…" or "e.g. The…" would otherwise be cut in
 * half. All-caps sentence ends ("…used in the UK. Without…") are real ends and
 * are deliberately not listed here.
 */
const ABBREVIATION =
  /\b(?:Art|Arts|No|Nos|Sec|ss|s|para|paras|ch|pp|Vol|Inc|Ltd|Co|Corp|cf|e\.g|i\.e|vs|U\.S|U\.K|[A-Z])\.$/;

/** Candidate boundaries: the whitespace after a final mark and before a capital. */
const BOUNDARY = /(?<=[.!?])\s+(?=[A-Z])/g;

function sentences(text: string): string[] {
  const parts: string[] = [];
  let start = 0;
  for (const match of text.matchAll(BOUNDARY)) {
    const at = match.index ?? 0;
    const before = text.slice(start, at);
    if (ABBREVIATION.test(before)) continue;
    parts.push(before);
    start = at + match[0].length;
  }
  parts.push(text.slice(start));
  return parts.map((part) => part.trim()).filter(Boolean);
}

/**
 * The first two sentences of a reason that are not restatements.
 *
 * Two, not one: a block sometimes spends its second sentence naming the
 * threshold that would change the answer ("PIPEDA's reach is conduct-based…
 * The auditor notes that…") and that is worth keeping. Two, not three: past
 * that the block is describing how the finding will be reported.
 */
export function gistOf(text: string): string {
  const kept: string[] = [];
  for (const sentence of sentences(text)) {
    if (kept.length === 0) {
      kept.push(sentence);
      continue;
    }
    if (kept.length >= 2 || RESTATEMENT.test(sentence)) break;
    kept.push(sentence);
  }
  return kept.join(" ").trim();
}

export function readJurisdiction(text: string): JurisdictionReading {
  const whole = text.trim();
  if (!whole) {
    return {
      presumption: "",
      trigger: "",
      reasons: [],
      paragraphs: 0,
    };
  }

  // The presumption is everything the hosting location said, up to the point
  // where the engine starts qualifying it.
  const markerAt = whole.indexOf(TRIGGER_MARKER);
  const presumption = (markerAt >= 0 ? whole.slice(0, markerAt) : whole)
    .trim()
    .replace(/\s+$/, "");
  const rest =
    markerAt >= 0 ? whole.slice(markerAt + TRIGGER_MARKER.length) : "";

  const blocks = [...rest.matchAll(BLOCK)];
  if (blocks.length === 0) {
    return {
      presumption,
      trigger: rest.trim(),
      reasons: [],
      paragraphs: presumption ? 2 : 1,
    };
  }

  const [firstBlock, ...later] = blocks;
  if (!firstBlock) throw new Error("unreachable: blocks is not empty");
  const firstAt = firstBlock.index ?? 0;
  // The connector that introduces the triggers is part of the sentence: keep
  // it rather than starting the paragraph mid-clause.
  const head = rest
    .slice(0, firstAt)
    .trim()
    .replace(/^[\s-]+/, "");
  const trigger = head.charAt(0).toUpperCase() + head.slice(1);
  const reasons = blocks.map((match, index) => {
    const from = match.index ?? 0;
    const to = later[index]?.index ?? rest.length;
    const reason = rest.slice(from + match[0].length, to).trim();
    return {
      name: (match[1] ?? "").trim(),
      text: reason,
      gist: gistOf(reason),
    };
  });

  return {
    presumption,
    trigger,
    reasons,
    paragraphs: (presumption ? 1 : 0) + (trigger ? 1 : 0) + reasons.length,
  };
}
