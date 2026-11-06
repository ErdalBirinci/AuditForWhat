#!/usr/bin/env node
/**
 * The way back from a deploy that shipped but did not check out.
 *
 * `engine-deploy.yml` puts an image on Fly and then asks the host what it is
 * running. When that answer is wrong the machine has already been replaced, so
 * the failure is live rather than pending: the engine is deciding verdicts by a
 * table this commit does not contain, and every dossier it hands out in the
 * meantime was decided by them. A revert and a second deploy is the right
 * repair, but it takes minutes, and those minutes are served by the bad image.
 * Going back to the image that was serving before the job started takes one
 * release instead, and it is the only action that shortens the window.
 *
 * Two decisions live here because neither survives shell quoting:
 *
 * 1. **Which release to go back to.** `flyctl releases --json` lists what
 *    deploys created, including releases that never became complete and entries
 *    with no image ref. Redeploying either is not a rollback, it is another
 *    failure. Only a complete release with an image can be put back, and the
 *    newest of those is the one that was serving.
 *
 * 2. **Whether the rollback took effect.** `flyctl deploy` exiting 0 means a
 *    machine accepted the image, not that `/api/health` answers from it — a
 *    Fly machine is replaced asynchronously and a failed release stays on the
 *    network until the next one passes its checks. So the rule stamp is read
 *    back and compared with the stamp the previous release was serving; the job
 *    only calls it recovered when the host says so.
 *
 *   npm run --silent engine:rollback plan < releases.json
 *   curl -fsS "$ENGINE/api/health" \
 *     | npm run --silent engine:rollback expect --rules 41d720b2e76a
 *
 * `plan` writes `image=` and `version=` lines so a workflow step can append its
 * output straight into `$GITHUB_OUTPUT`. Both commands exit non-zero with a
 * sentence on stderr, because a reason is what the operator reads in the log.
 */
import { pathToFileURL } from "node:url";

/** One entry of `flyctl releases --json`, reduced to what a rollback needs. */
export interface FlyRelease {
  version: number;
  status: string;
  image: string;
  description: string;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object"
    ? (value as Record<string, unknown>)
    : null;
}

/**
 * The releases flyctl listed, newest first, with the unusable ones dropped.
 *
 * flyctl answers with capitalised keys (`Version`, `Status`, `ImageRef`); the
 * lower-case spellings are accepted too because the same document is produced
 * by `flyctl releases --json` across versions and by a hand-written fixture.
 * A release is kept only when it has a positive version number: an entry with
 * no version cannot be compared with another, and sorting on `undefined` would
 * silently put it first.
 */
export function parseReleases(raw: unknown): FlyRelease[] {
  if (!Array.isArray(raw)) return [];

  const releases: FlyRelease[] = [];
  for (const entry of raw) {
    const record = asRecord(entry);
    if (!record) continue;

    const version = Number(record.Version ?? record.version);
    if (!Number.isFinite(version) || version <= 0) continue;

    releases.push({
      version,
      status: String(record.Status ?? record.status ?? "")
        .trim()
        .toLowerCase(),
      image: String(record.ImageRef ?? record.image ?? "").trim(),
      description: String(
        record.Description ?? record.description ?? "",
      ).trim(),
    });
  }

  return releases.sort((left, right) => right.version - left.version);
}

/**
 * The release to put back, or `null` when there is nothing to put back.
 *
 * `excludeVersion` is the release this job just created. It is not needed by
 * the workflow — which resolves the target before deploying, when the bad
 * release does not exist yet — but a person running this by hand after the
 * fact has no such ordering, and "roll back to the release that is broken" is
 * a mistake worth making impossible rather than merely unlikely.
 */
export function rollbackTarget(
  releases: FlyRelease[],
  excludeVersion?: number | null,
): FlyRelease | null {
  const ordered = [...releases].sort(
    (left, right) => right.version - left.version,
  );
  for (const release of ordered) {
    if (release.status !== "complete") continue;
    if (!release.image) continue;
    if (excludeVersion !== null && excludeVersion !== undefined) {
      if (release.version === excludeVersion) continue;
    }
    return release;
  }
  return null;
}

/**
 * What is wrong with the host after a rollback, or `null` when it is back.
 *
 * The rule stamp is the point. A machine that answers `/api/health` with the
 * stamp the previous release shipped is serving that release; one that answers
 * with anything else — including a stamp missing entirely, which is what an
 * older image that predates the field looks like — is not, whatever
 * `flyctl deploy` printed.
 *
 * An empty `expectedRules` skips the comparison rather than failing it: the
 * engine may have been deployed before the stamp existed, and a job that
 * refused to confirm that rollback would leave a bad image in place for the
 * sake of a field the previous release never wrote.
 */
export function healthVerdict(
  health: unknown,
  expectedRules: string,
): string | null {
  const record = asRecord(health);
  if (!record) return "answered something that is not a JSON object";
  if (record.ok !== true) return "does not report ok: true";

  const expected = expectedRules.trim();
  if (!expected) return null;

  const rules =
    typeof record.rules === "string"
      ? record.rules.trim()
      : String(record.rules ?? "").trim();
  if (!rules) {
    return `carries no rules stamp, so it is not release that was serving (${expected})`;
  }
  if (rules !== expected) {
    return `reports rules ${rules} while the release being restored shipped ${expected}`;
  }
  return null;
}

async function readStdin(): Promise<string> {
  let body = "";
  for await (const chunk of process.stdin) body += String(chunk);
  return body;
}

async function main(argv: string[]): Promise<number> {
  const [command, ...rest] = argv;

  if (command === "plan") {
    let releases: FlyRelease[] = [];
    try {
      releases = parseReleases(JSON.parse(await readStdin()));
    } catch {
      releases = [];
    }
    const target = rollbackTarget(releases);
    if (!target) {
      process.stderr.write(
        "no complete release with an image was listed, so there is nothing to roll back to\n",
      );
      return 1;
    }
    process.stdout.write(`image=${target.image}\nversion=${target.version}\n`);
    return 0;
  }

  if (command === "expect") {
    const flag = rest.indexOf("--rules");
    const expected = flag === -1 ? "" : (rest[flag + 1] ?? "");
    let health: unknown = null;
    try {
      health = JSON.parse(await readStdin());
    } catch {
      health = null;
    }
    const problem = healthVerdict(health, expected);
    if (problem) {
      process.stderr.write(`${problem}\n`);
      return 1;
    }
    process.stdout.write(
      `ok    rules ${expected.trim() || "(not recorded)"}\n`,
    );
    return 0;
  }

  process.stderr.write(
    "usage: engine-rollback plan < releases.json | engine-rollback expect --rules <hash> < health.json\n",
  );
  return 2;
}

/* Only when run as a script: the tests import the helpers above, and a main
   that fired on import would hang the suite waiting on stdin. */
const invoked =
  process.argv[1] !== undefined &&
  pathToFileURL(process.argv[1]).href === import.meta.url;
if (invoked) {
  main(process.argv.slice(2))
    .then((code) => process.exit(code))
    .catch((error: unknown) => {
      process.stderr.write(
        `${error instanceof Error ? error.stack : String(error)}\n`,
      );
      process.exit(1);
    });
}
