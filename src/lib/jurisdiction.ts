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
    return {
      name: (match[1] ?? "").trim(),
      text: rest.slice(from + match[0].length, to).trim(),
    };
  });

  return {
    presumption,
    trigger,
    reasons,
    paragraphs: (presumption ? 1 : 0) + (trigger ? 1 : 0) + reasons.length,
  };
}
