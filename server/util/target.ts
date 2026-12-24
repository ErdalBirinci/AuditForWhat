import { lookup } from "node:dns/promises";
import net from "node:net";
import { expandIpv6, isPrivateIp } from "./http.js";

/**
 * Which addresses an audit is allowed to reach.
 *
 * The audit service crawls whatever address it is given, and it does so from
 * the operator's own network — which is the whole point of it, and also the
 * whole problem: an unauthenticated request naming `127.0.0.1`, a router's
 * admin page or a cloud metadata endpoint turns the auditor into a proxy that
 * reads the operator's internal network back out through the report and the
 * captured screenshots. That was reachable: a request for
 * `http://127.0.0.1:<port>/api/health` produced a complete audit and a PNG of
 * the page.
 *
 * So the target is resolved before it is crawled, and a target that lands on a
 * non-public address is refused. The check runs at three levels — the route
 * that accepts the address, the orchestrator that every path funnels through,
 * and the transport that makes each individual request — because a redirect
 * issued by a public page is a target too, and only the transport sees it.
 *
 * There is one legitimate reason to audit an internal host: the operator owns
 * it, or the site owner asked for it. `SA_ALLOW_PRIVATE_TARGETS=1` is that
 * decision, made explicitly and once, and it is off by default.
 *
 * ## Rebinding
 *
 * A name is asked about more than once: here, and again by whatever opens the
 * socket. A host that answers with a public address for the question and a
 * private one for the connection is the classic DNS-rebinding attack, and it
 * defeats a check that runs once and then trusts its own answer. Two things
 * close most of it, and the rest is stated rather than hidden:
 *
 *   - No answer is reused. This used to keep the verdict for a host for a
 *     minute, so one public answer bought sixty seconds of requests that were
 *     never re-resolved — the socket then went wherever DNS pointed at that
 *     moment. Every request resolves again now, and only a refusal is
 *     remembered, which is the safe direction to be forgetful in.
 *   - A name may not change sides. What a host has answered with is remembered
 *     for the life of the process, and an answer that introduces a private
 *     address after a public one is refused as rebinding, not as a private
 *     target, because the report should say what actually happened. A CDN may
 *     rotate between public addresses freely; that is not a change of side.
 *
 * What is left is the gap between our resolution and the socket's, one round
 * trip wide. The browser transport closes even that: it reads the address it
 * actually connected to off the protocol and refuses a peer that is not
 * public, whatever DNS said. The fetch transport has no such handle, so a fast
 * enough attacker on the same hostname can still win that race; the audit is
 * the only thing it reads, and it is logged as the address that answered.
 */

export const ALLOW_PRIVATE_ENV = "SA_ALLOW_PRIVATE_TARGETS";

/**
 * Names that never resolve to a public site, whatever DNS says.
 *
 * `localhost` is covered by resolution too, but the metadata service on every
 * major cloud is reached by a name that resolves to a link-local address only
 * from inside the network — and the point is to refuse it before the request
 * leaves this process.
 */
const BLOCKED_NAMES = new Set([
  "localhost",
  "localhost.localdomain",
  "ip6-localhost",
  "ip6-loopback",
  "metadata",
  "metadata.google.internal",
  "metadata.goog",
  "instance-data",
  "kubernetes.default",
  "kubernetes.default.svc",
]);

const BLOCKED_SUFFIXES = [
  ".localhost",
  ".local",
  ".localdomain",
  ".internal",
  ".intranet",
  ".lan",
  ".home.arpa",
  ".svc",
  ".cluster.local",
];

export interface TargetVerdict {
  allowed: boolean;
  /** Why it was refused, in terms the person who typed the address can act on. */
  reason: string | null;
  /** What the host resolved to, when resolution was attempted. */
  addresses: string[];
  /**
   * A name that answered with a public address and later with a private one.
   *
   * Separate from "this is a private target" because it is a different thing
   * to find: a misconfigured address is a typo, while an answer that changes
   * sides under a crawl is somebody trying to make the auditor read their own
   * network. The dossier says which one it was.
   */
  rebinding?: boolean;
}

export class BlockedTargetError extends Error {
  readonly code = "private-target";

  constructor(reason: string) {
    super(
      `${reason}. An audit reads public pages only; a target inside this host or its network is not a site it can describe. Set ${ALLOW_PRIVATE_ENV}=1 to audit an internal host deliberately.`,
    );
    this.name = "BlockedTargetError";
  }
}

/** Read at call time, so a test can set it before the first request. */
export function privateTargetsAllowed(): boolean {
  const raw = (process.env[ALLOW_PRIVATE_ENV] ?? "").trim().toLowerCase();
  if (!raw) return false;
  return !["0", "false", "no", "off"].includes(raw);
}

/**
 * Addresses a public site cannot live at.
 *
 * `isPrivateIp` covers RFC 1918, loopback, link-local, CGNAT and the IPv6
 * local ranges. What it deliberately does not cover is the rest of the
 * special-purpose blocks — multicast, benchmarking, documentation, the IETF
 * protocol assignments — because those are ranges a *destination* can be in
 * while still saying nothing about a target's jurisdiction. Here the question
 * is only "could this be reached from outside", so they belong on the deny
 * side.
 */
export function isPublicAddress(ip: string): boolean {
  if (isPrivateIp(ip)) return false;
  if (net.isIPv4(ip)) {
    const [a = 0, b = 0] = ip.split(".").map(Number);
    if (a >= 224) return false; // multicast, reserved, broadcast
    if (a === 198 && (b === 18 || b === 19)) return false; // benchmarking
    if (a === 192 && b === 0) return false; // IETF protocol assignments
    if (a === 198 && b === 51) return false; // TEST-NET-2
    if (a === 203 && b === 0) return false; // TEST-NET-3
    return true;
  }
  if (net.isIPv6(ip)) {
    const groups = expandIpv6(ip.toLowerCase());
    // An IPv6 literal this cannot write out in full is one whose ranges cannot
    // be tested, so it is not called public.
    if (!groups) return false;
    const high = Number.parseInt(groups[0] ?? "0", 16);
    const second = Number.parseInt(groups[1] ?? "0", 16);
    if (high >= 0xff00) return false; // ff00::/8 multicast
    // fec0::/10 was the original site-local range and is deprecated, but a
    // host that still has an address in it is exactly as internal as one in
    // fe80::/10, which is handled as private before this point.
    if ((high & 0xffc0) === 0xfec0) return false;
    if (
      high === 0x0100 &&
      second === 0 &&
      groups[2] === "0000" &&
      groups[3] === "0000"
    )
      return false; // 100::/64 discard-only
    // 2001::/23 is the IETF protocol-assignment block: Teredo, benchmarking,
    // ORCHID. Nothing in it is a website, and 2001:4860:: (the first address
    // people check against) sits outside it.
    if (high === 0x2001 && second <= 0x01ff) return false;
    if (high === 0x2001 && second === 0x0db8) return false; // documentation
    if (high === 0x3fff && second <= 0x0fff) return false; // 3fff::/20 documentation
    if (high === 0x5f00) return false; // 5f00::/16 SRv6 SIDs
    return true;
  }
  // Not an address at all. Callers only ever pass one, so this is the shape a
  // bug takes rather than a normal answer — and an untested string is not a
  // public destination.
  return false;
}

/**
 * What a connection actually reached, judged the way a target is judged.
 *
 * Resolution is not a promise about the next socket. A name that answers with
 * a public address when it is asked and a private one when the connection is
 * made is the classic DNS-rebinding attack, and it defeats every check that
 * happens before the request. A transport that can see the address it
 * connected to — the browser reads one off the protocol — asks this instead of
 * asking a resolver what it thinks the answer is.
 *
 * `unknown` is its own answer because it is not a pass: a document served from
 * cache, or a build without the devtools protocol, reports no peer at all, and
 * calling that "public" would be a claim nothing supports. Callers refuse on
 * `private` and say nothing about `unknown` beyond leaving it unverified.
 */
export function peerVerdict(
  peers: readonly string[],
): "public" | "private" | "unknown" {
  if (peers.length === 0) return "unknown";
  return peers.some((peer) => !isPublicAddress(peer)) ? "private" : "public";
}

/**
 * What each name has answered with before, for the life of this process.
 *
 * The point is not speed — it is that "this name was public a moment ago and is
 * private now" is worth saying out loud. Bounded, because a long-lived service
 * sees an unbounded number of names and this is a diagnostic, not a cache of
 * answers: an evicted entry only means the first answer after eviction cannot
 * be called a change of sides, which is the direction a guard should fail in.
 */
const answered = new Map<string, Set<string>>();
const ANSWERED_LIMIT = 5_000;

function remember(hostname: string, addresses: string[]): Set<string> {
  const before = answered.get(hostname) ?? new Set<string>();
  const merged = new Set([...before, ...addresses]);
  answered.delete(hostname);
  answered.set(hostname, merged);
  if (answered.size > ANSWERED_LIMIT) {
    const oldest = answered.keys().next().value;
    if (oldest !== undefined) answered.delete(oldest);
  }
  return before;
}

function deny(reason: string, addresses: string[] = []): TargetVerdict {
  return { allowed: false, reason, addresses };
}

function allow(addresses: string[] = []): TargetVerdict {
  return { allowed: true, reason: null, addresses };
}

/** How a name becomes addresses. Injectable so a test can stage a rebind. */
export type TargetResolver = (hostname: string) => Promise<string[]>;

/**
 * Ceiling on one target-address lookup.
 *
 * `dns.lookup` runs getaddrinfo on the libuv threadpool and has no timeout of
 * its own: on a container whose resolver stalls on AAAA queries it can hold a
 * request for tens of seconds before the request's own timeout even starts.
 * Three seconds is several times a healthy lookup and keeps a stalled resolver
 * from turning every page into a hidden wait.
 */
export const TARGET_DNS_TIMEOUT_MS = 3_000;

/** In-flight lookups, so parallel pages of one host share a single query. */
const inFlightLookups = new Map<string, Promise<string[]>>();

async function systemResolver(hostname: string): Promise<string[]> {
  const pending = inFlightLookups.get(hostname);
  if (pending) return pending;
  const run = lookup(hostname, { all: true, verbatim: true }).then((records) =>
    records.map((record) => record.address),
  );
  inFlightLookups.set(hostname, run);
  try {
    return await run;
  } finally {
    if (inFlightLookups.get(hostname) === run) inFlightLookups.delete(hostname);
  }
}

function withLookupTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error(`DNS lookup timed out after ${ms}ms`)),
      ms,
    );
    work.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error instanceof Error ? error : new Error(String(error)));
      },
    );
  });
}

export interface TargetOptions {
  /** Test seam: answer DNS without a resolver. */
  resolve?: TargetResolver;
  /** Test seam: shorten the lookup ceiling. */
  timeoutMs?: number;
}

/**
 * Decide whether `raw` is a target this service may crawl.
 *
 * Resolution failures are allowed through on purpose: a host that does not
 * resolve is not an SSRF vector, and the crawl already reports it as
 * unreachable with the DNS error that caused it. Treating it as blocked here
 * would replace a precise diagnosis with a policy message.
 */
export async function inspectTarget(
  raw: string | URL,
  opts: TargetOptions = {},
): Promise<TargetVerdict> {
  if (privateTargetsAllowed()) return allow();

  let url: URL;
  try {
    url = raw instanceof URL ? raw : new URL(raw);
  } catch {
    return deny("the address could not be parsed as a URL");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    return deny(
      `${url.protocol.replace(":", "")} is not a protocol an audit reads`,
    );
  }

  const hostname = url.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (!hostname) return deny("the address has no host");

  if (BLOCKED_NAMES.has(hostname)) {
    return deny(
      `${hostname} is a name that only resolves inside a private network`,
    );
  }
  if (BLOCKED_SUFFIXES.some((suffix) => hostname.endsWith(suffix))) {
    return deny(`${hostname} is a local or internal name`);
  }

  // An address written literally needs no DNS record to be dangerous.
  if (net.isIP(hostname)) {
    return isPublicAddress(hostname)
      ? allow([hostname])
      : deny(`${hostname} is not a public address`, [hostname]);
  }

  let addresses: string[] = [];
  try {
    addresses = await withLookupTimeout(
      (opts.resolve ?? systemResolver)(hostname),
      opts.timeoutMs ?? TARGET_DNS_TIMEOUT_MS,
    );
  } catch {
    // Unresolvable: the crawl says so, with the resolver's own message.
    return allow();
  }
  if (addresses.length === 0) return allow();

  const previously = remember(hostname, addresses);
  const blocked = addresses.find((address) => !isPublicAddress(address));
  if (!blocked) return allow(addresses);

  const wasPublic = [...previously].some((address) => isPublicAddress(address));
  if (wasPublic) {
    return {
      allowed: false,
      rebinding: true,
      addresses,
      reason: `${hostname} answered with a public address and now resolves to ${blocked}; a name that changes sides under a crawl is DNS rebinding`,
    };
  }
  return deny(
    `${hostname} resolves to ${blocked}, which is not a public address`,
    addresses,
  );
}

/** Throwing form, for the paths that must stop rather than degrade. */
export async function assertPublicTarget(raw: string | URL): Promise<void> {
  const verdict = await inspectTarget(raw);
  if (!verdict.allowed) {
    throw new BlockedTargetError(verdict.reason ?? "the target is not public");
  }
}

/** Test seam: forget what has been answered, so a case can assert afresh. */
export function clearTargetCache(): void {
  answered.clear();
}
