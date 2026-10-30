/**
 * The sequence a trend sparkline draws.
 *
 * The chart used to be built from the audits the store still holds, which made
 * a deletion invisible: a site audited, dropped and audited again drew a line of
 * two points and read as a site audited twice in a row. The removal is known —
 * the trail records when the record was deleted and the score it carried — so it
 * is merged into the axis as a column of its own. The line then steps over that
 * column, which gives the gap a width on the chart instead of closing it up.
 *
 * This lives here rather than inside the component because ordering is the part
 * that can be wrong in a way nobody sees: a removal slotted one place off turns
 * a recovery into a decline, and nothing on screen says so.
 */

export type SlotKind = "audit" | "removed";

export interface SparkPoint {
  /** The date under the point ("30 Oct"), already formatted in the reader's locale. */
  label: string;
  value: number;
  /** Absent means a reading whose record still exists, which is the common case. */
  kind?: SlotKind;
  /** Hover text and text alternative, for a slot the bare date does not explain. */
  title?: string;
}

export interface Reading {
  /** When the reading was taken — ISO 8601, as both stores write it. */
  at: string;
  value: number;
  /** The formatted date, so the caller's locale decides the wording, not this file. */
  label: string;
}

/**
 * Timestamps that will not parse sort last.
 *
 * Not because a broken date means "recent", but because it does not mean
 * "old" either, and the two mistakes do not cost the same. A removal placed too
 * far right at worst overstates how long ago the site was last seen; one placed
 * at the far left claims the record was dropped before the audits that came
 * after it, which rewrites the site's history. A trail entry is also written the
 * moment the operator deletes, so "no later than anything here" is the reading
 * that is right more often than not.
 */
function rank(reading: Reading): number {
  const at = Date.parse(reading.at);
  return Number.isNaN(at) ? Number.POSITIVE_INFINITY : at;
}

/**
 * Merge the surviving readings and the removals into one oldest-first axis.
 *
 * A tie goes to the surviving audit: it is the reading the row's own number is
 * drawn from, and putting the gap after it matches what the row is saying — this
 * is what is left, and this is what was lost at that moment.
 */
export function seriesSlots(
  audits: Reading[],
  removals: Reading[],
  removedWord: string,
): SparkPoint[] {
  const rows: (Reading & { kind: SlotKind })[] = [
    ...audits.map((reading) => ({ ...reading, kind: "audit" as const })),
    ...removals.map((reading) => ({ ...reading, kind: "removed" as const })),
  ];

  rows.sort((a, b) => {
    const at = rank(a);
    const bt = rank(b);
    if (at !== bt) return at < bt ? -1 : 1;
    if (a.kind === b.kind) return 0;
    return a.kind === "audit" ? -1 : 1;
  });

  return rows.map((row) =>
    row.kind === "removed"
      ? {
          label: row.label,
          value: row.value,
          kind: "removed" as const,
          // The chart is a picture of numbers, so the one slot whose number is
          // no longer in the store has to say so in words wherever it is read.
          title: `${row.label} · ${row.value} · ${removedWord}`,
        }
      : { label: row.label, value: row.value },
  );
}
