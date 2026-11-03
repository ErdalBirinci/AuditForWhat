import type { Region } from "../types";

/**
 * The jurisdictions an audit can be asked to report against.
 *
 * The engine already decides which instruments bind from a `Region`, and that
 * decision used to be made from the crawled hosting address alone. Hosting is a
 * fact about infrastructure, not about establishment: a Turkish business behind
 * a Cloudflare edge in Frankfurt was assessed against the German Impressum and
 * the whole EU set, and a German business behind an American CDN against CCPA.
 * The list here is what the operator may declare instead, and it is the same
 * vocabulary the territoriality matrix speaks, so a declaration needs no
 * translation layer between the form and the rule table.
 *
 * `GLOBAL` and `UNKNOWN` are deliberately absent. The first is not a legal
 * establishment and the second is the absence of an answer; neither can be
 * declared by a customer, and both remain reachable as crawl results.
 */
export const DECLARABLE_REGIONS: readonly Region[] = [
  "EU",
  "DE",
  "UK",
  "US",
  "CA",
  "CH",
  "AU",
  "ZA",
  "CN",
  "BR",
  "LATAM",
  "TR",
  "MEA",
  "APAC",
];

export function isDeclarableRegion(value: unknown): value is Region {
  return (
    typeof value === "string" &&
    (DECLARABLE_REGIONS as readonly string[]).includes(value)
  );
}

/**
 * The country code a declared region stands for, where it stands for one.
 *
 * The national statutes in the matrix are keyed on a country, and a regional
 * declaration must not smuggle one in: declaring the EU does not make a site
 * German, so only the single-country regions resolve to a code and everything
 * else resolves to `null` rather than to a convenient member state.
 */
const REGION_COUNTRY: Partial<Record<Region, string>> = {
  US: "US",
  UK: "GB",
  DE: "DE",
  CA: "CA",
  CH: "CH",
  AU: "AU",
  ZA: "ZA",
  CN: "CN",
  BR: "BR",
  TR: "TR",
};

export function countryOfRegion(region: Region): string | null {
  return REGION_COUNTRY[region] ?? null;
}

/**
 * What the territoriality matrix is actually run against.
 *
 * A declaration replaces both halves of the hosting evidence: the region and
 * the country code the national statutes test. Leaving the crawled country in
 * place would let CCPA back into a set the operator declared as European, which
 * is exactly the noise the declaration exists to remove. With no declaration
 * the crawl decides, so an audit that never asks the question behaves as it
 * always did.
 */
export function applyDeclaredRegion(
  declared: Region | null,
  hosting: Region,
  hostingCountry: string | null,
): { region: Region; country: string | null } {
  if (!declared) return { region: hosting, country: hostingCountry };
  return { region: declared, country: countryOfRegion(declared) };
}
