import { createHash } from "node:crypto";
import type { ControlDef } from "../types.js";
import { CONTROLS } from "./frameworks.js";

/*
 * The stamp lives in its own module, not in `frameworks.ts` beside the table it
 * describes, and the reason is a browser.
 *
 * `frameworks.ts` is also read by the sales page: the binding preview asks the
 * register which instruments a hosting country and a set of served regions put
 * inside the binding circle. The moment a `node:crypto` call is evaluated while
 * that module loads, it is evaluated in a browser too — where `createHash` does
 * not exist — and the page dies before it renders. It did exactly that once, and
 * the build, the type-check and the bundle check all stayed green: nothing in
 * them loads the shipped JavaScript as JavaScript.
 *
 * Keeping the hash here means the table module stays what the browser needs it
 * to be — data and pure functions — and the one node-only line is reachable
 * only from the server's own graph.
 */

/**
 * The identity of the control table an audit was decided by.
 *
 * A verdict is a function of two things: what the site did, and what the table
 * says about it. Re-run the same target after the table changes and the diff
 * shows movement that belongs to the engine rather than to the client — and
 * the comparison screen exists to answer "did my fixes work", so it would
 * credit a rule change to a fix or blame it as a regression. Stamping the
 * table is what makes the two causes separable, for the reader and for the
 * code that compares two audits.
 *
 * The hash covers the fields that decide a verdict, never the evaluator
 * bodies: hashing those would make every refactor look like a rule change to
 * everyone holding a dossier. Twelve hex characters, because a collision here
 * would be a labelling error rather than a security failure, and a stamp a
 * person can compare between two printed reports is worth more than a long one.
 */
export function controlTableVersion(controls: ControlDef[]): string {
  const canonical = controls
    .map((control) =>
      [
        control.id,
        control.framework,
        control.article,
        control.title,
        control.severity,
        control.manualOnly ? "manual" : "auto",
      ].join("\u0000"),
    )
    .sort()
    .join("\u001f");
  return createHash("sha256").update(canonical).digest("hex").slice(0, 12);
}

/** The shipping table's own version, stamped on every audit it decides. */
export const RULES_VERSION = controlTableVersion(CONTROLS);
