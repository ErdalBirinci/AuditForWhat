/**
 * Display guards for the unparsable-line flood older records carry.
 *
 * Before the engine capped separator-less lines at the source
 * (see `analyseSecurityTxt` in server/engine/headers.ts), an endpoint that
 * answered with markup produced one issue per line: the stored example holds
 * 1,444 of them, and every surface inherited the flood as one string — the
 * security.txt row of the report, the assessment prose of the NIS 2 finding,
 * its evidence list. Records are evidence and are never rewritten, so the
 * flood stays in them; these functions drop it at render time and return the
 * exact count, so a stored record reads like one made after the fix.
 *
 * `MARKER` is the engine's historical per-line wording. Records made after
 * the fix collapse the flood at the source ("400 lines carry no …"), which
 * does not match this marker and passes through untouched.
 */

const MARKER = "Unparsable line:";

export function isUnparsableSpam(issue: string): boolean {
  return issue.startsWith(MARKER);
}

export function splitUnparsable(issues: readonly string[]): {
  real: string[];
  dropped: number;
} {
  const real = issues.filter((issue) => !isUnparsableSpam(issue));
  return { real, dropped: issues.length - real.length };
}

export function dropUnparsableSpam(text: string): {
  text: string;
  dropped: number;
} {
  const first = text.indexOf(MARKER);
  if (first === -1) return { text, dropped: 0 };
  return {
    text: text.slice(0, first).trimEnd(),
    dropped: text.split(MARKER).length - 1,
  };
}
