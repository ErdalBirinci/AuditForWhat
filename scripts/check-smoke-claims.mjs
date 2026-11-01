/*
 * Break each claim the smoke run makes, in turn, and require the run to fail for
 * that claim.
 *
 * This exists because a check that cannot fail is indistinguishable from a check
 * that passes. Every claim here was added after a bug the run had reported as
 * success, and each one is a handful of arithmetic or a selector: an `if` whose
 * condition drifts, a slice that stops being applied, a cell matched against the
 * wrong thing. A green smoke over that says nothing on its own.
 *
 * Two kinds of mutation, because the claims are of two kinds.
 *
 * The archive walk's claims — the ceiling, the surplus, the depth of each strand
 * — are about the run's own arithmetic, so the mutation is in the run: a copy of
 * `smoke-site.mjs` reads one run of each target, or stops clamping at eighty,
 * and the check that watches that arithmetic has to catch it.
 *
 * The page's claims are about what the report and the landing page draw, so the
 * mutation is in the page: each entry below names the defect it plants, rather
 * than this header keeping a second list of them that would go stale. Only a
 * rebuild can put that in front of the run, which is why this script builds a
 * second bundle.
 *
 * In both cases the run has to fail, and the first failure it reports has to be
 * the claim the mutation was aimed at: a mutant caught by some other assertion
 * proves the bundle broken, not the check sharp. The unmutated run goes first,
 * because failures over a baseline that never passed prove nothing, and a
 * mutation whose anchor has moved fails the harness instead of being skipped —
 * a claim nobody can mutate is a claim nobody is testing.
 *
 * A run that is killed does not reach its `finally`, so each page is backed up
 * beside itself before it is edited, and a backup found at startup is put back
 * before anything else runs: a killed run must not leave a mutated report on
 * disk for the next build to publish.
 *
 * Prerequisites are the smoke's own, from the environment the way `smoke:site`
 * takes them:
 *
 *   SITE_BASE_PATH=/ SMOKE_STUB_ENGINE=1 SMOKE_REQUIRE_UNLOCK=1 \
 *   SMOKE_MPR_PASSPHRASE=… node scripts/check-smoke-claims.mjs dist
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const SCRIPTS = join(ROOT, "scripts");
const SOURCE = join(SCRIPTS, "smoke-site.mjs");
// Beside the real script, because the copy imports `./smoke-engine-stub.mjs`
// and resolves the bundle from its own directory.
const COPY = join(SCRIPTS, ".mutation-smoke.mjs");
const MUTANT_BUNDLE = "dist-mutation";
const bundle = process.argv[2] ?? "dist";

const base = readFileSync(SOURCE, "utf8");

/**
 * Mutations in the run, for the claims the run makes about its own arithmetic.
 *
 * `expect` is the sentence the run has to print: the claim that caught it. It is
 * a fragment rather than the whole message, because the messages carry numbers
 * and a check that pinned those here would fail for the wrong reason the first
 * time a fixture legitimately changed.
 */
const RULE_MUTATIONS = [
  {
    name: "ceiling",
    from: "walk.order.slice(0, MAX_HISTORY_PROBES)",
    to: "walk.order",
    because: "the slice that stops the walk at eighty records is removed",
    expect: "ceiling allows",
  },
  {
    name: "depth",
    from: "return Math.min(count, MAX_PROBES_PER_TARGET);",
    to: "return 1;",
    because: "a target's strand is read to its newest run only",
    expect: "fit each target's depth",
  },
  {
    name: "surplus",
    from: "Math.max(0, eligible - candidates.length)",
    to: "Math.max(0, walk.order.length - candidates.length)",
    because: "the surplus is counted against the walk instead of the store",
    expect: "does not add up",
  },
];

/**
 * Mutations in the page, for the claims the run makes about what the report
 * draws. Each one is a defect a reader would notice: a count that does not match
 * the record, a finding the record names and the table does not print, a number
 * under the letterhead that is no longer this record's. An edit replaces every
 * occurrence of its anchor unless it names `at`: the record's id is both
 * declared on the letterhead and printed in it, and only the printed copy is
 * the defect.
 */ const PAGE_MUTATIONS = [
  {
    name: "identity-gauge",
    file: "src/components/charts.tsx",
    // A gauge's label carries both the value and the scale it is out of. The
    // mutant keeps every value and changes the scale, which is the drift the
    // letterhead check exists for: the report names this record correctly while
    // the figure printed under that name is no longer on the record's scale.
    edits: [
      {
        from: "aria-label={`${label}: ${valueText} / ${max}`}",
        to: "aria-label={`${label}: ${valueText} / 99`}",
      },
    ],
    because:
      "every gauge labels itself out of ninety-nine instead of a hundred",
    expect: "no gauge on the report reads",
  },
  {
    name: "cookie-count",
    file: "src/components/Report.tsx",
    edits: [
      {
        from: '{inspection.cookieTable.declaredCount}{" "}',
        to: '{inspection.cookieTable.declaredCount - 1}{" "}',
      },
    ],
    because:
      "the report prints one fewer declared cookie than the record holds",
    expect: "cookie(s) and the report draws no such summary",
  },
  {
    name: "category-row",
    file: "src/components/Report.tsx",
    edits: [
      {
        from: "{inspection.cookieTable.categories.issues.map(",
        to: "{inspection.cookieTable.categories.issues.slice(0, 1).map(",
      },
    ],
    because: "the report prints only the first category conflict row",
    expect: "reports a category conflict for",
  },
  {
    name: "cookie-row-name",
    file: "src/components/Report.tsx",
    // Rows are matched on the name cell, so the mutant makes that cell print the
    // name in another case: the row is still there, the count of rows is still
    // right, and only the name the record wrote is gone — the failure a
    // count-based check would wave through.
    edits: [{ from: "{issue.name}", to: "{issue.name.toUpperCase()}" }],
    because: "the cookie rows print their names in a different case",
    expect: "and the table has no row for it",
  },
  {
    name: "category-count",
    file: "src/components/Report.tsx",
    edits: [
      {
        from: '{inspection.cookieTable.categories.declared.length}{" "}',
        to: '{inspection.cookieTable.categories.declared.length - 1}{" "}',
      },
    ],
    because: "the category summary prints one fewer declared category",
    expect: "banner key(s) and the report draws no such summary",
  },
  {
    name: "letterhead-id",
    file: "src/components/Masthead.tsx",
    // The letterhead declares this record and then prints a cut-down id, which
    // is how a report ends up being read as another record's: the page still
    // carries the full id in the share panel and the seal, so only a check that
    // reads the letterhead itself can see it.
    // The second occurrence: the first is the `data-record` attribute the run
    // waits on, so mutating that one would fail the open instead of the claim.
    edits: [{ from: "{result.id}", to: "{result.id.slice(0, 8)}", at: 1 }],
    because: "the letterhead prints a truncated id over the record it declares",
    expect: "the letterhead declares record",
  },
  {
    name: "letterhead-host",
    file: "src/components/Masthead.tsx",
    // The face line is the host, not the URL: a letterhead that prints the full
    // target under the monogram is introducing a document whose subject is a
    // path rather than a service.
    edits: [{ from: "{hostname}", to: "{result.target}" }],
    because:
      "the letterhead names the audited URL where it should name the host",
    expect: "and the letterhead names",
  },
  {
    name: "letterhead-url",
    file: "src/components/Masthead.tsx",
    // The address line is the page the audit ran on. Printing the site root
    // instead leaves the letterhead introducing an address nobody audited,
    // while the host line above it stays correct — so only the address claim
    // can see this one.
    edits: [
      {
        from: "{result.canonicalUrl}",
        to: '{result.canonicalUrl.split("/").slice(0, 3).join("/")}',
      },
    ],
    because:
      "the letterhead prints the site's root where it should print the audited page",
    expect: "the letterhead prints",
  },
  {
    name: "letterhead-clip",
    file: "src/components/Masthead.tsx",
    // An address that ends in an ellipsis names the page only up to where it was
    // cut. A 140px line makes the cut certain at every width the run uses, so
    // the failure is the claim's rather than the viewport's.
    edits: [
      {
        from: 'className="mt-1 break-all text-[12.5px] text-ink-2"',
        to: 'className="mt-1 max-w-[140px] overflow-hidden whitespace-nowrap text-[12.5px] text-ink-2"',
      },
    ],
    because: "the address line clips a long address to a 140px line",
    expect: "cuts the address it prints",
  },
  {
    name: "tile-score",
    file: "src/components/Report.tsx",
    edits: [{ from: "{framework.score}", to: "{framework.score - 1}" }],
    because: "a framework tile reads one point below the record's score",
    expect: "and its tile reads",
  },
  {
    name: "tabs",
    file: "src/Landing.tsx",
    // The second tab draws the first tab's panel by rendering the first panel's
    // block instead of its own. `aria-labelledby` still names the right tab, so
    // the accessible wiring stays intact and the only thing wrong is what the
    // reader sees: the strip stops switching copy.
    edits: [
      {
        from: "{moment === 0 && (",
        to: "{(moment === 0 || moment === 1) && (",
      },
      { from: "{moment === 1 && (", to: "{moment === 99 && (" },
    ],
    because: "the second tab draws the first tab's panel",
    expect: "shows the same panel as tab",
  },
  {
    name: "contrast-rows",
    file: "src/Landing.tsx",
    edits: [
      {
        from: "{[0, 1, 2, 3].map((index) => (",
        to: "{[0, 1, 2].map((index) => (",
      },
    ],
    because: "a contrast card carries three rows where it claims four",
    expect: "row(s), not the four it claims",
  },
  {
    name: "zoom-clip",
    file: "src/index.css",
    // Only the 200%-of-320px screen: the layout is unchanged at every other
    // width, so the failure can only be the zoom pass's own claim.
    edits: [
      {
        from: "@media (prefers-reduced-motion: reduce) {",
        to: "@media (max-width: 200px) {\n  html {\n    overflow-x: hidden;\n  }\n  h2 {\n    min-width: 900px;\n  }\n}\n@media (prefers-reduced-motion: reduce) {",
      },
    ],
    because: "a heading wider than the zoomed screen is clipped by the root",
    expect: "cannot be reached",
  },
  {
    name: "film-chapters",
    file: "src/components/SystemFilm.tsx",
    // A tenth scene appended to the script that the rail's own count never
    // learns about: the film still plays, every figure is still the record's,
    // and the step counter still says it is on one of its chapters.
    edits: [
      {
        from: "{ ms: 5800 }, // the seal",
        to: "{ ms: 5800 }, // the seal\n  { ms: 5800 }, // a tenth",
      },
    ],
    because: "the film plays a tenth scene its rail never counted",
    expect: "rail holds 10 chapter(s)",
  },
  {
    name: "film-clock",
    file: "src/components/SystemFilm.tsx",
    // The clock's length becomes a literal: the rail still adds up to fifty-one
    // seconds and every chapter still plays its own dwell time, so only the
    // timecode is lying about how long the film is.
    edits: [{ from: "{clock(TOTAL_MS)}", to: "{clock(0)}" }],
    because: "the film's clock reports a length of zero",
    expect: "while its chapters add up to",
  },
  {
    name: "film-jump",
    file: "src/components/SystemFilm.tsx",
    // A chapter that cannot be pressed: the rail draws nine segments, names
    // them all, and redraws nothing, so every count above stays right while the
    // table of contents stops working.
    edits: [
      { from: "onClick={() => jump(at)}", to: "onClick={() => undefined}" },
    ],
    because: "pressing a chapter leaves the film where it was",
    expect: "left the film on chapter",
  },
  {
    name: "film-rail-hidden",
    file: "src/landing-premium.css",
    // Below 700px the counter and the timecode are hidden and the rail is the
    // whole of the chapter list. Hiding it under 340px leaves the film playing,
    // the caption still naming the scene and no way to jump — and every desktop
    // claim stays green, because the desktop never lays out this narrow.
    edits: [
      {
        // After the rail's own rule, or the `display: flex` in it would win over
        // the hide and the mutant would prove nothing.
        from: ".pl-film-seg {",
        to: "@media (max-width: 340px) {\n  .pl-film-track {\n    display: none;\n  }\n}\n.pl-film-seg {",
      },
    ],
    because: "the chapter rail is hidden on a 320px screen",
    expect: "chapter(s) at this screen, so",
  },
  {
    name: "film-clock-clip",
    file: "src/landing-premium.css",
    // Above the 700px rule that hides the clock, so the defect only exists on a
    // screen that shows it — 844px held sideways here. The reading is still the
    // rail's sum; it is the box around it that stopped being wide enough to read
    // in, which is why the claims that read the text cannot see this one and the
    // claim that measures its geometry can.
    edits: [
      {
        // Anchored on the rule that hides the clock, so the mutant sits on the
        // other side of the same breakpoint the claim turns on.
        from: "@media (max-width: 700px) {",
        to: "@media (min-width: 701px) {\n  .pl-film-time {\n    max-width: 30px;\n    overflow: hidden;\n    white-space: nowrap;\n  }\n}\n@media (max-width: 700px) {",
      },
    ],
    because: "the clock is clipped to thirty pixels wherever it is shown",
    expect: "clock is cut off at this screen",
  },
];

/* Every file a page mutation edits, each backed up beside itself while edited. */
const PAGE_FILES = [
  ...new Set(PAGE_MUTATIONS.map((mutation) => mutation.file)),
];
const backupOf = (file) => join(ROOT, `${file}.smoke-original`);

/**
 * Put back anything a killed run left mutated.
 *
 * `tryPageMutation` restores the page in a `finally`, but a `SIGKILL`, a runner
 * timeout or an out-of-memory kill never reaches it. A backup found at startup
 * belongs to a run that did not finish, so the original goes back first; leaving
 * a mutated report on disk is how a broken page gets built, and published, by
 * something that never meant to touch it.
 */
function restoreKilledRun() {
  const restored = PAGE_FILES.filter((file) => existsSync(backupOf(file)));
  for (const file of restored) {
    writeFileSync(join(ROOT, file), readFileSync(backupOf(file), "utf8"));
    rmSync(backupOf(file), { force: true });
  }
  if (restored.length > 0) {
    process.stdout.write(
      `restored ${restored.join(", ")} from a run that did not finish\n`,
    );
  }
}

/** Run one bundle with one copy of the smoke; return its status and output. */
function run(file, target) {
  try {
    const output = execFileSync(process.execPath, [file, target], {
      encoding: "utf8",
      cwd: ROOT,
      env: process.env,
      stdio: ["ignore", "pipe", "pipe"],
    });
    return { status: 0, output };
  } catch (error) {
    return {
      status: error.status ?? 1,
      output: `${error.stdout ?? ""}${error.stderr ?? ""}`,
    };
  }
}

/** Build the page into `outDir`; the smoke reads the files, not the dev server. */
function build(outDir) {
  try {
    const output = execFileSync(
      process.execPath,
      [
        join(ROOT, "node_modules/vite/bin/vite.js"),
        "build",
        "--outDir",
        outDir,
        "--emptyOutDir",
      ],
      {
        encoding: "utf8",
        cwd: ROOT,
        // The bundle the smoke reads has to be mounted where the run looks for
        // it, so the build's base is the run's own.
        env: { ...process.env, VITE_BASE: process.env.SITE_BASE_PATH ?? "/" },
        stdio: ["ignore", "pipe", "pipe"],
      },
    );
    return { status: 0, output };
  } catch (error) {
    return {
      status: error.status ?? 1,
      output: `${error.stdout ?? ""}${error.stderr ?? ""}`,
    };
  }
}

/** The first failure the smoke reported, which is what a claim must name. */
function firstFailure(output) {
  return (
    output.split("\n").find((line) => line.startsWith("  - ")) ??
    "(the run reported no failure)"
  ).trim();
}

/** Replace one occurrence of an anchor, counted from zero, or null if absent. */
function replaceOnce(text, from, to, at) {
  let index = -1;
  for (let seen = 0; seen <= at; seen += 1) {
    index = text.indexOf(from, index + 1);
    if (index === -1) return null;
  }
  return text.slice(0, index) + to + text.slice(index + from.length);
}

/**
 * Apply one page mutation, rebuild, run, and put the page back.
 *
 * The source is restored from what was read before the build, in a `finally`, so
 * a build that throws cannot leave a mutated report in the working tree. The
 * mutant bundle is deleted for the same reason: a directory full of a report
 * that lies is not something to leave behind for the next resolver.
 */
function tryPageMutation(mutation) {
  const path = join(ROOT, mutation.file);
  const page = readFileSync(path, "utf8");
  const result = { status: null, output: "", note: "" };

  try {
    let mutated = page;
    for (const edit of mutation.edits) {
      /* Every occurrence, unless the mutation names one: an id that is both
         declared on the letterhead and printed in it needs only the printed
         copy changed, and replacing both would fail the open instead. */
      if ("at" in edit) {
        const once = replaceOnce(mutated, edit.from, edit.to, edit.at);
        if (once === null) {
          return {
            missing: `${mutation.name}: occurrence ${edit.at + 1} of the code this mutation edits is gone, so the claim is untested — update scripts/check-smoke-claims.mjs`,
          };
        }
        mutated = once;
      } else if (!mutated.includes(edit.from)) {
        return {
          missing: `${mutation.name}: the code this mutation edits is gone, so the claim is untested — update scripts/check-smoke-claims.mjs`,
        };
      } else {
        mutated = mutated.split(edit.from).join(edit.to);
      }
    }
    writeFileSync(backupOf(mutation.file), page);
    writeFileSync(path, mutated);

    const built = build(MUTANT_BUNDLE);
    if (built.status !== 0) {
      return {
        missing: `${mutation.name}: the mutated page did not build, so nothing was put in front of the run\n    ${built.output.split("\n").slice(-3).join("\n    ")}`,
      };
    }

    const ran = run(SOURCE, MUTANT_BUNDLE);
    result.status = ran.status;
    result.output = ran.output;
    result.note = firstFailure(ran.output);
    return result;
  } finally {
    writeFileSync(path, page);
    rmSync(backupOf(mutation.file), { force: true });
    rmSync(join(ROOT, MUTANT_BUNDLE), { recursive: true, force: true });
  }
}

if (existsSync(COPY)) rmSync(COPY);

/* A backup on disk means the previous run never reached its `finally`. */
restoreKilledRun();

const failures = [];
const baseline = run(SOURCE, bundle);
if (baseline.status !== 0) {
  process.stderr.write(
    `the unmutated smoke does not pass, so a mutation proving anything is not on the table.\n  ${firstFailure(baseline.output)}\n`,
  );
  process.exit(1);
}
process.stdout.write("baseline: the unmutated smoke passes\n");

/** Shared verdict for a mutant: it failed, and it failed naming its claim. */
function judge(mutation, status, note) {
  if (status === 0) {
    failures.push(
      `${mutation.name}: the run passed while ${mutation.because}, so the claim does not hold`,
    );
    return;
  }
  if (!note.includes(mutation.expect)) {
    failures.push(
      `${mutation.name}: the run failed, but for another reason than the claim — expected "${mutation.expect}", got ${note}`,
    );
    return;
  }
  process.stdout.write(`${mutation.name}: ${mutation.because}\n  ${note}\n`);
}

for (const mutation of RULE_MUTATIONS) {
  if (!base.includes(mutation.from)) {
    failures.push(
      `${mutation.name}: the code this mutation edits is gone, so the claim is untested — update scripts/check-smoke-claims.mjs`,
    );
    continue;
  }

  writeFileSync(COPY, base.split(mutation.from).join(mutation.to));
  let result;
  try {
    result = run(COPY, bundle);
  } finally {
    rmSync(COPY, { force: true });
  }
  judge(mutation, result.status, firstFailure(result.output));
}

for (const mutation of PAGE_MUTATIONS) {
  const result = tryPageMutation(mutation);
  if (result.missing) {
    failures.push(result.missing);
    continue;
  }
  judge(mutation, result.status, result.note);
}

if (failures.length > 0) {
  process.stderr.write("claims: the smoke's claims are not all holding\n");
  for (const failure of failures) process.stderr.write(`  - ${failure}\n`);
  process.exit(1);
}

const total = RULE_MUTATIONS.length + PAGE_MUTATIONS.length;
process.stdout.write(
  `claims OK: ${total} mutation(s), each caught by the claim it breaks\n`,
);
