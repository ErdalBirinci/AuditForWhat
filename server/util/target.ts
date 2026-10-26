import { lookup } from "node:dns/promises";
import net from "node:net";
import { isPrivateIp } from "./http.js";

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
 */

export const ALLOW_PRIVATE_ENV = "SA_ALLOW_PRIVATE_TARGETS";

/** Long enough that one crawl resolves a host once, short enough to notice a
 *  DNS record that changed under it. */
const CACHE_MS = 60_000;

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
    const lower = ip.toLowerCase();
    if (lower.startsWith("ff")) return false; // multicast
    if (lower.startsWith("2001:db8")) return false; // documentation
    return true;
  }
  return true;
}

const cache = new Map<string, { at: number; verdict: TargetVerdict }>();

function deny(reason: string, addresses: string[] = []): TargetVerdict {
  return { allowed: false, reason, addresses };
}

function allow(addresses: string[] = []): TargetVerdict {
  return { allowed: true, reason: null, addresses };
}

/**
 * Decide whether `raw` is a target this service may crawl.
 *
 * Resolution failures are allowed through on purpose: a host that does not
 * resolve is not an SSRF vector, and the crawl already reports it as
 * unreachable with the DNS error that caused it. Treating it as blocked here
 * would replace a precise diagnosis with a policy message.
 */
export async function inspectTarget(raw: string | URL): Promise<TargetVerdict> {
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

  const remembered = cache.get(hostname);
  if (remembered && Date.now() - remembered.at < CACHE_MS) {
    return remembered.verdict;
  }

  let addresses: string[] = [];
  try {
    const records = await lookup(hostname, { all: true, verbatim: true });
    addresses = records.map((record) => record.address);
  } catch {
    // Unresolvable: the crawl says so, with the resolver's own message.
    return allow();
  }

  const blocked = addresses.find((address) => !isPublicAddress(address));
  const verdict = blocked
    ? deny(
        `${hostname} resolves to ${blocked}, which is not a public address`,
        addresses,
      )
    : allow(addresses);
  cache.set(hostname, { at: Date.now(), verdict });
  return verdict;
}

/** Throwing form, for the paths that must stop rather than degrade. */
export async function assertPublicTarget(raw: string | URL): Promise<void> {
  const verdict = await inspectTarget(raw);
  if (!verdict.allowed) {
    throw new BlockedTargetError(verdict.reason ?? "the target is not public");
  }
}

/** Test seam: forget what has been resolved, so a case can assert afresh. */
export function clearTargetCache(): void {
  cache.clear();
}
