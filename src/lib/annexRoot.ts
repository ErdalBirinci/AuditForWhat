/**
 * Whether the annex root printed on a dossier is the one the engine holds.
 *
 * A reader holding paper has the first sixteen characters of a SHA-256 and a
 * screen showing the full root. Comparing forty hex characters by eye is the
 * kind of check people get wrong in the forgiving direction, so the page does
 * the comparison: the printed value is a prefix of the stored root, and that is
 * the whole test.
 *
 * Null means the comparison could not be made — nothing printed, no annex held,
 * or a paste that is not a root at all. Null is not false: a page that answered
 * "does not match" because somebody pasted the audit id into the wrong field
 * would accuse a dossier of tampering over a mis-click.
 */
export function printedRootMatches(
  printed: string | null | undefined,
  actual: string | null | undefined,
): boolean | null {
  /* The dossier prints the root followed by "…", and copying it off a page
     brings spaces, a line break and sometimes the dot separator with it. Those
     are decoration; anything else that is not hex is not a root, and comparing
     it would produce a mismatch about the reader rather than the record. */
  const value = (printed ?? "").toLowerCase().replace(/[\s…·.]+/g, "");
  if (!/^[0-9a-f]{8,64}$/.test(value)) return null;
  const root = (actual ?? "").toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(root)) return null;
  /* A fragment longer than the root is a paste of something else, not a longer
     prefix: `startsWith` would simply return false and the page would blame the
     record for the reader's clipboard. */
  if (value.length > root.length) return null;
  return root.startsWith(value);
}
