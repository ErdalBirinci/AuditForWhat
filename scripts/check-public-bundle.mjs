import { readdirSync, readFileSync, statSync } from "node:fs";
import { extname, join, relative } from "node:path";

/**
 * What may leave this repository, and what may not.
 *
 * The public site is published from a *different* repository that receives only
 * the contents of `dist/`. That separation is worth exactly as much as the
 * guarantee that `dist/` never contains anything but a static bundle — one
 * stray import, one source map, one copied `.env` and the "private engine,
 * public page" arrangement is a private engine with a public copy of it.
 *
 * So the publish step runs this first, and it fails the build rather than
 * warning:
 *
 *   - no source maps, no TypeScript, no editor leftovers;
 *   - nothing from `server/`, `data/` or the order functions;
 *   - no `.env` of any kind;
 *   - no secret-shaped string anywhere in the shipped text;
 *   - the two shells GitHub Pages needs are actually there;
 *   - the whole bundle stays under a size a static page can justify.
 *
 * Usage: node scripts/check-public-bundle.mjs [dir]   (default: dist)
 */

const root = process.argv[2] ?? "dist";
const SIZE_BUDGET_BYTES = 8 * 1024 * 1024;
/** The landing page ships a 120-second launch film. Video is held to its own
 *  budget so the code and asset budget above still catches a bundle that grew;
 *  the film is fetched only after a reader presses play. */
const MEDIA_EXTENSIONS = new Set([".mp4", ".webm"]);
const MEDIA_BUDGET_BYTES = 48 * 1024 * 1024;

const FORBIDDEN_EXTENSIONS = new Set([
  ".map",
  ".ts",
  ".tsx",
  ".mts",
  ".cts",
  ".tsbuildinfo",
  ".log",
  ".pem",
  ".key",
]);

const FORBIDDEN_PATH_PARTS = ["server/", "data/", "api/", "node_modules/"];

/** Text we can scan for secrets without decoding a font or a PNG. */
const SCANNABLE = new Set([
  ".js",
  ".mjs",
  ".css",
  ".html",
  ".json",
  ".webmanifest",
  ".svg",
  ".txt",
  ".xml",
]);

/**
 * A shape that has no business in a public bundle. These are deliberately
 * specific: a generic "long random string" check would fire on every hash in
 * the bundle and teach everyone to ignore it.
 */
const SECRET_SHAPES = [
  [/\bsk_live_[A-Za-z0-9]{10,}/, "a Stripe live secret key"],
  [/\bsk_test_[A-Za-z0-9]{10,}/, "a Stripe test secret key"],
  [/\bwhsec_[A-Za-z0-9]{10,}/, "a Stripe webhook signing secret"],
  [/\bre_[A-Za-z0-9]{20,}/, "a Resend API key"],
  [/SA_API_TOKEN\s*=\s*["']?[^\s"']{8,}/, "an operator token"],
  [/OPERATOR_HMAC_KEY\s*=\s*["']?[^\s"']{8,}/, "an HMAC key"],
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, "a private key"],
];

function walk(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory()
      ? walk(join(dir, entry.name))
      : [join(dir, entry.name)],
  );
}

const problems = [];

let files;
try {
  if (!statSync(root).isDirectory()) throw new Error("not a directory");
  files = walk(root);
} catch {
  console.error(`check-public-bundle: ${root} does not exist. Build first.`);
  process.exit(1);
}

let bytes = 0;
let mediaBytes = 0;

for (const file of files) {
  const rel = relative(root, file).split("\\").join("/");
  const ext = extname(file).toLowerCase();
  const size = statSync(file).size;
  if (MEDIA_EXTENSIONS.has(ext)) mediaBytes += size;
  else bytes += size;

  if (FORBIDDEN_EXTENSIONS.has(ext)) {
    problems.push(`${rel}: a ${ext} file must not be published`);
    continue;
  }
  if (/(^|\/)\.env/.test(rel)) {
    problems.push(`${rel}: environment files never ship`);
    continue;
  }
  if (FORBIDDEN_PATH_PARTS.some((part) => `/${rel}`.includes(`/${part}`))) {
    problems.push(`${rel}: that path belongs to the private surface`);
    continue;
  }

  if (!SCANNABLE.has(ext)) continue;
  let text;
  try {
    text = readFileSync(file, "utf8");
  } catch {
    continue;
  }
  for (const [pattern, label] of SECRET_SHAPES) {
    if (pattern.test(text)) problems.push(`${rel}: looks like it contains ${label}`);
  }
}

// GitHub Pages serves no rewrite rules, so the shells are the routing. Each
// one is a real file at the path a visitor types; a missing entry here is a 404
// on a page this site is supposed to have, which is why it stops the publish.
for (const required of [
  "index.html",
  "demo/index.html",
  "MPR/index.html",
  "404.html",
]) {
  if (!files.some((file) => relative(root, file).split("\\").join("/") === required)) {
    problems.push(`missing ${required}: the deployed site would 404 on a real route`);
  }
}

if (bytes > SIZE_BUDGET_BYTES) {
  problems.push(
    `the bundle is ${(bytes / 1024 / 1024).toFixed(1)} MB, over the ${SIZE_BUDGET_BYTES / 1024 / 1024} MB budget`,
  );
}
if (mediaBytes > MEDIA_BUDGET_BYTES) {
  problems.push(
    `the video is ${(mediaBytes / 1024 / 1024).toFixed(1)} MB, over the ${MEDIA_BUDGET_BYTES / 1024 / 1024} MB media budget`,
  );
}

if (problems.length > 0) {
  console.error("Refusing to publish this bundle:\n");
  for (const problem of problems) console.error(`  - ${problem}`);
  console.error(
    "\nThe public repository receives build output and nothing else. Fix the build, do not publish around it.",
  );
  process.exit(1);
}

console.log(
  `Public bundle OK: ${files.length} files, ${(bytes / 1024).toFixed(0)} KB + ${(mediaBytes / 1024 / 1024).toFixed(1)} MB video, no source, no maps, no secrets.`,
);
