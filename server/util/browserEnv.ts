/**
 * The environment the audit browser is started with.
 *
 * This is a security boundary, not housekeeping. The browser renders pages
 * chosen by whoever asks for an audit — including anonymous callers through the
 * free precheck — and a child process inherits the parent's environment by
 * default. The engine's environment holds the operator token
 * (`SA_API_TOKEN`), the ledger's sealing key, the Stripe secret and webhook
 * secret, and the mail key. A renderer bug is a memory-corruption bug in code
 * that has spent thirty years being attacked; giving it those values turns one
 * such bug into every dossier, the ability to forge a sealed ledger, and the
 * payment account.
 *
 * So the child gets an allow-list, not a deny-list. A deny-list fails open:
 * every new secret added to the engine is exposed until someone remembers to
 * add its name here, and the failure is silent. An allow-list fails closed —
 * a variable the browser genuinely needed but nobody listed makes a launch
 * fail loudly, which is the direction this should break in.
 *
 * What is kept is what Chromium needs to start and to look like a browser on
 * this host: a search path, a home, a temp directory, a locale and time zone,
 * a display on a machine that has one, font configuration, and on Windows the
 * handful of system variables whose absence makes the process fail before it
 * prints anything at all.
 *
 * Deliberately absent: every `*_PROXY` variable. A proxy URL can carry
 * credentials in its userinfo, and this engine does not use one — the fetch
 * transport does not read them either, so the browser would be the only part of
 * the auditor routed differently. If a host ever needs an egress proxy, that is
 * a decision to make explicitly, with a credential-free URL, rather than
 * something inherited quietly.
 */

/**
 * Names handed to the child, matched case-insensitively.
 *
 * Case matters because Windows spells these `SystemRoot` and `Path`; matching
 * on the upper-cased name keeps one list working on every platform while the
 * key that reaches the child keeps the spelling it had.
 */
const ALLOWED = new Set(
  [
    // Search paths and identity of the process, needed by the loader.
    "PATH",
    "HOME",
    "USER",
    "LOGNAME",
    "SHELL",
    "HOMEDRIVE",
    "HOMEPATH",
    // Locale and clock: a page rendered in the wrong locale is measured wrong.
    "LANG",
    "LANGUAGE",
    "LC_ALL",
    "LC_CTYPE",
    "LC_NUMERIC",
    "LC_TIME",
    "TZ",
    // Scratch space. Chromium's shared-memory workaround writes here.
    "TMPDIR",
    "TMP",
    "TEMP",
    "XDG_RUNTIME_DIR",
    "XDG_CACHE_HOME",
    // A display, where the host has one.
    "DISPLAY",
    "WAYLAND_DISPLAY",
    // Font configuration, without which headless Chrome renders empty glyphs.
    "FONTCONFIG_PATH",
    "FONTCONFIG_FILE",
    "FONTCONFIG_SYSROOT",
    // Windows startup requirements; Chrome exits without these on that platform.
    "SYSTEMROOT",
    "WINDIR",
    "SYSTEMDRIVE",
    "COMSPEC",
    "PATHEXT",
    "USERPROFILE",
    "APPDATA",
    "LOCALAPPDATA",
    "PROGRAMDATA",
    "PROGRAMFILES",
    "PROGRAMFILES(X86)",
    "COMMONPROGRAMFILES",
    "PUBLIC",
    "USERNAME",
    "OS",
    "NUMBER_OF_PROCESSORS",
    "PROCESSOR_ARCHITECTURE",
    "PROCESSOR_IDENTIFIER",
  ].map((name) => name.toUpperCase()),
);

/**
 * The environment for one browser process.
 *
 * `source` is injectable so a test can hand it a fabricated environment
 * containing every secret the engine has, instead of relying on whatever the
 * machine running the tests happens to export.
 */
export function browserEnv(
  source: NodeJS.ProcessEnv = process.env,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [name, value] of Object.entries(source)) {
    if (typeof value !== "string") continue;
    if (value === "") continue;
    if (!ALLOWED.has(name.toUpperCase())) continue;
    out[name] = value;
  }
  return out;
}

/**
 * Names that must never reach a child process, for tests and for the review
 * that adds the next secret to the engine.
 *
 * Not consulted by `browserEnv` — the allow-list already excludes all of them —
 * but a test asserting only "the allow-list works" would pass just as happily
 * with an empty list. This is the list the test asserts against by value, so a
 * future entry that reintroduces one of these names fails loudly.
 */
export const FORBIDDEN_NAMES = [
  "SA_API_TOKEN",
  "OPERATOR_HMAC_KEY",
  "ADMIN_PASSPHRASE",
  "STRIPE_SECRET_KEY",
  "STRIPE_WEBHOOK_SECRET",
  "RESEND_API_KEY",
  "OPENAI_API_KEY",
  "GITHUB_TOKEN",
  "AWS_SECRET_ACCESS_KEY",
  "DATABASE_URL",
] as const;
