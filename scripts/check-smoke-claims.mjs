/*
 * Break each of the smoke run's archive claims in turn, and require the run to
 * fail for that claim.
 *
 * This exists because a check that cannot fail is indistinguishable from a check
 * that passes. Every claim the archive walk makes — the ceiling, the surplus, the
 * depth of each strand — was added after a bug that the run had reported as
 * success, and each one is a few lines of arithmetic: an `if` whose condition
 * drifts, a slice that stops being applied, a count taken from the wrong list.
 * A green smoke over that arithmetic says nothing on its own.
 *
 * So the script applies one mutation at a time to a copy of `smoke-site.mjs`,
 * runs it against the stub fixture exactly as CI does, and requires two things:
 * the run must exit non-zero, and its first reported failure must be the claim
 * that was broken. A mutant that fails for some other reason would prove the
 * bundle broken, not the check sharp.
 *
 * The baseline run comes first: if the unmutated smoke does not pass, a mutation
 * that "fails" proves nothing, and the script says so instead of reporting four
 * successes.
 *
 * The fixture is not touched. `SMOKE_STUB_ENGINE`, the passphrase and the mount
 * path come from the environment, the same way `smoke:site` takes them, so this
 * is the same test with the same prerequisites:
 *
 *   SITE_BASE_PATH=/ SMOKE_STUB_ENGINE=1 SMOKE_REQUIRE_UNLOCK=1 \
 *   SMOKE_MPR_PASSPHRASE=… node scripts/check-smoke-claims.mjs dist
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const SCRIPTS = fileURLToPath(new URL(".", import.meta.url));
const SOURCE = join(SCRIPTS, "smoke-site.mjs");
// Beside the real script, because the copy imports `./smoke-engine-stub.mjs`
// and resolves the bundle from its own directory.
const COPY = join(SCRIPTS, ".mutation-smoke.mjs");
const bundle = process.argv[2] ?? "dist";

const base = readFileSync(SOURCE, "utf8");

/**
 * One mutation per claim, each the shape the bug actually had.
 *
 * `expect` is the sentence the run has to print: the claim that caught it. It is
 * a fragment rather than the whole message because the messages carry numbers,
 * and a check that pins the numbers here would fail for the wrong reason when a
 * fixture legitimately changes.
 */
const MUTATIONS = [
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

/** Run one copy of the smoke and return its status and its output. */
function run(file) {
  try {
    const output = execFileSync(process.execPath, [file, bundle], {
      encoding: "utf8",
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

/** The first failure the smoke reported, which is what a claim must name. */
function firstFailure(output) {
  return (
    output.split("\n").find((line) => line.startsWith("  - ")) ??
    "(the run reported no failure)"
  ).trim();
}

if (existsSync(COPY)) rmSync(COPY);

const failures = [];
const baseline = run(SOURCE);
if (baseline.status !== 0) {
  process.stderr.write(
    `the unmutated smoke does not pass, so a mutation proving anything is not on the table.\n  ${firstFailure(baseline.output)}\n`,
  );
  process.exit(1);
}
process.stdout.write("baseline: the unmutated smoke passes\n");

for (const mutation of MUTATIONS) {
  if (!base.includes(mutation.from)) {
    // A claim whose mutation no longer applies is a claim nobody is testing:
    // the code moved, and this harness has to move with it rather than pass.
    failures.push(
      `${mutation.name}: the code this mutation edits is gone, so the claim is untested — update scripts/check-smoke-claims.mjs`,
    );
    continue;
  }

  writeFileSync(COPY, base.split(mutation.from).join(mutation.to));
  let result;
  try {
    result = run(COPY);
  } finally {
    rmSync(COPY, { force: true });
  }

  const note = firstFailure(result.output);
  if (result.status === 0) {
    failures.push(
      `${mutation.name}: the run passed while ${mutation.because}, so the claim does not hold`,
    );
    continue;
  }
  if (!note.includes(mutation.expect)) {
    failures.push(
      `${mutation.name}: the run failed, but for another reason than the claim — expected "${mutation.expect}", got ${note}`,
    );
    continue;
  }
  process.stdout.write(`${mutation.name}: ${mutation.because}\n  ${note}\n`);
}

if (failures.length > 0) {
  process.stderr.write(
    "claims: the smoke's archive claims are not all holding\n",
  );
  for (const failure of failures) process.stderr.write(`  - ${failure}\n`);
  process.exit(1);
}

process.stdout.write(
  `claims OK: ${MUTATIONS.length} mutation(s), each caught by the claim it breaks\n`,
);
