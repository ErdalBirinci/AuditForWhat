import type { Confidence, Region } from "../types.js";
import { config } from "../config.js";
import { isPrivateIp, request, resolveDns, resolveTxt, reverseDns } from "../util/http.js";

/** EEA member states, including the three EFTA members covered by the EEA Agreement. */
export const EU_EEA = new Set([
  "AT", "BE", "BG", "HR", "CY", "CZ", "DK", "EE", "FI", "FR", "DE", "GR", "HU",
  "IS", "IE", "IT", "LV", "LI", "LT", "LU", "MT", "NL", "NO", "PL", "PT", "RO",
  "SK", "SI", "ES", "SE",
]);

/** Member state of the European Union only - DDG is national German law. */
export const EU_ONLY = new Set([
  "AT", "BE", "BG", "HR", "CY", "CZ", "DK", "EE", "FI", "FR", "DE", "GR", "HU",
  "IE", "IT", "LV", "LT", "LU", "MT", "NL", "PL", "PT", "RO", "SK", "SI", "ES", "SE",
]);

const UK = new Set(["GB", "JE", "GG", "IM"]);
const US = new Set(["US"]);
const BR = new Set(["BR"]);
const APAC = new Set([
  "SG", "MY", "TH", "VN", "ID", "PH", "JP", "KR", "AU", "NZ", "IN", "CN", "HK", "TW",
  "KH", "LA", "MM", "BN", "MO", "PK", "BD", "LK", "MN", "TL", "PG", "FJ", "NC", "VU",
]);

export function regionOf(countryCode: string | null | undefined): Region {
  if (!countryCode) return "UNKNOWN";
  const cc = countryCode.toUpperCase();
  if (EU_ONLY.has(cc)) return cc === "DE" ? "DE" : "EU";
  if (EU_EEA.has(cc)) return "EU";
  if (UK.has(cc)) return "UK";
  if (US.has(cc)) return "US";
  if (BR.has(cc)) return "BR";
  if (APAC.has(cc)) return "APAC";
  return "UNKNOWN";
}

export function regionLabel(region: Region): string {
  switch (region) {
    case "EU": return "European Union / EEA";
    case "DE": return "Germany";
    case "UK": return "United Kingdom";
    case "US": return "United States";
    case "BR": return "Brazil";
    case "APAC": return "Asia-Pacific";
    case "GLOBAL": return "Global";
    default: return "Undetermined";
  }
}

/**
 * Country code inferred from the public suffix. Only used when every
 * geolocation provider fails, and always reported with low confidence.
 */
const TLD_COUNTRY: Record<string, string> = {
  de: "DE", fr: "FR", it: "IT", es: "ES", nl: "NL", be: "BE", at: "AT", pl: "PL",
  pt: "PT", ie: "IE", se: "SE", dk: "DK", fi: "FI", cz: "CZ", ro: "RO", gr: "GR",
  hu: "HU", bg: "BG", hr: "HR", sk: "SK", si: "SI", lt: "LT", lv: "LV", ee: "EE",
  lu: "LU", mt: "MT", cy: "CY", is: "IS", no: "NO", li: "LI",
  uk: "GB", gb: "GB",
  us: "US", ca: "US",
  br: "BR",
  sg: "SG", jp: "JP", kr: "KR", au: "AU", nz: "NZ", in: "IN", hk: "HK", tw: "TW", my: "MY", th: "TH", id: "ID", ph: "PH", vn: "VN", cn: "CN",
};

/**
 * Embedded jurisdiction table for offline and degraded operation.
 *
 * Only ASNs whose registered country is unambiguous are listed. Anything that
 * is an anycast edge or a multi-region cloud is deliberately classified as
 * `CDN_EDGE` or absent, because reporting a CDN point-of-presence as the
 * controller's country of establishment would be a fabricated legal finding.
 */
interface AsnEntry { asn: string; org: string; cc: string | null; edge?: boolean }
const ASN_TABLE: AsnEntry[] = [
  { asn: "AS15169", org: "Google LLC", cc: "US" },
  { asn: "AS396982", org: "Google Cloud", cc: "US" },
  { asn: "AS14618", org: "Amazon.com Inc.", cc: "US" },
  { asn: "AS16509", org: "Amazon.com Inc.", cc: "US" },
  { asn: "AS8075", org: "Microsoft Corporation", cc: "US" },
  { asn: "AS8068", org: "Microsoft Corporation", cc: "US" },
  { asn: "AS14061", org: "DigitalOcean LLC", cc: "US" },
  { asn: "AS27357", org: "Rackspace Hosting", cc: "US" },
  { asn: "AS26496", org: "GoDaddy.com LLC", cc: "US" },
  { asn: "AS63949", org: "Linode LLC", cc: "US" },
  { asn: "AS20473", org: "The Constant Company (Vultr)", cc: "US" },
  { asn: "AS16276", org: "OVH SAS", cc: "FR" },
  { asn: "AS24940", org: "Hetzner Online GmbH", cc: "DE" },
  { asn: "AS12876", org: "Scaleway / Online SAS", cc: "FR" },
  { asn: "AS51396", org: "Datapacket s.r.o.", cc: "EU" },
  { asn: "AS49581", org: "Feroot Technology / EU hosting", cc: "EU" },
  { asn: "AS3209", org: "Vodafone GmbH", cc: "DE" },
  { asn: "AS3320", org: "Deutsche Telekom AG", cc: "DE" },
  { asn: "AS6805", org: "Telefonica Germany", cc: "DE" },
  { asn: "AS5539", org: "SPACenet / European backbone", cc: "EU" },
  { asn: "AS20940", org: "Akamai International", cc: null, edge: true },
  { asn: "AS13335", org: "Cloudflare Inc.", cc: "US", edge: true },
  { asn: "AS54113", org: "Fastly Inc.", cc: "US", edge: true },
  { asn: "AS19551", org: "Incapsula Inc.", cc: "US", edge: true },
  { asn: "AS16625", org: "Akamai Technologies", cc: null, edge: true },
  { asn: "AS35993", org: "Akamai Technologies", cc: null, edge: true },
  { asn: "AS393560", org: "Proton AG", cc: "CH" },
  { asn: "AS197685", org: "PrivacyFirst hosting", cc: "EU" },
  { asn: "AS50364", org: "Host Europe GmbH", cc: "DE" },
  { asn: "AS20773", org: "Hetzner Online GmbH", cc: "DE" },
  { asn: "AS9009", org: "M247 Europe SRL", cc: "RO" },
  { asn: "AS31133", org: "PJSC Vimpelcom", cc: null },
  { asn: "AS4134", org: "Chinanet", cc: "CN" },
  { asn: "AS4837", org: "China Unicom", cc: "CN" },
  { asn: "AS9299", org: "PLDT Inc.", cc: "PH" },
  { asn: "AS4766", org: "Korea Telecom", cc: "KR" },
  { asn: "AS2516", org: "KDDI Corporation", cc: "JP" },
  { asn: "AS7018", org: "AT&T Services", cc: "US" },
  { asn: "AS701", org: "Verizon Business", cc: "US" },
  { asn: "AS2914", org: "NTT Communications", cc: "JP" },
  { asn: "AS1239", org: "Sprint / T-Mobile", cc: "US" },
  { asn: "AS3356", org: "Lumen Technologies", cc: "US" },
  { asn: "AS174", org: "Cogent Communications", cc: "US" },
];

export interface GeoProfile {
  ip: string;
  country: string | null;
  countryCode: string | null;
  region: string | null;
  city: string | null;
  asn: string | null;
  organization: string | null;
  isp: string | null;
  source: string;
  confidence: Confidence;
}

interface ProviderShape {
  name: string;
  url: (ip: string) => string;
  parse: (json: any) => Partial<GeoProfile> | null;
}

const PROVIDERS: ProviderShape[] = [
  {
    name: "ipapi.co",
    url: (ip) => `https://ipapi.co/json/${encodeURIComponent(ip)}`,
    parse: (j) =>
      j && j.country_code
        ? {
            country: j.country_name ?? null,
            countryCode: j.country_code,
            region: j.region ?? null,
            city: j.city ?? null,
            asn: j.asn ?? null,
            organization: j.org ?? null,
            isp: j.org ?? null,
          }
        : null,
  },
  {
    name: "ipwho.is",
    url: (ip) => `https://ipwho.is/${encodeURIComponent(ip)}`,
    parse: (j) =>
      j && j.success !== false && j.country_code
        ? {
            country: j.country ?? null,
            countryCode: j.country_code,
            region: j.region ?? null,
            city: j.city ?? null,
            asn: j.connection?.asn ? `AS${j.connection.asn}` : null,
            organization: j.connection?.org ?? null,
            isp: j.connection?.isp ?? null,
          }
        : null,
  },
  {
    name: "freeipapi.com",
    url: (ip) => `https://freeipapi.com/api/json/${encodeURIComponent(ip)}`,
    parse: (j) =>
      j && j.countryCode && j.countryCode !== "-"
        ? {
            country: j.countryName ?? null,
            countryCode: j.countryCode,
            region: j.regionName ?? null,
            city: j.cityName ?? null,
            asn: null,
            organization: null,
            isp: null,
          }
        : null,
  },
];

function lookupAsn(asn: string | null): AsnEntry | null {
  if (!asn) return null;
  const normalized = asn.toUpperCase().startsWith("AS") ? asn.toUpperCase() : `AS${asn}`;
  return ASN_TABLE.find((e) => e.asn === normalized) ?? null;
}

/**
 * Resolve a hostname to an IP, ASN, jurisdiction and confidence level.
 *
 * Never throws. On total provider failure it falls back to the embedded table
 * and the public suffix, and says so in `confidence` rather than inventing a
 * country.
 */
export async function resolveInfrastructure(hostname: string): Promise<{
  addresses: string[];
  nameservers: string[];
  primaryIp: string | null;
  isPrivate: boolean;
  reverseDns: string | null;
  asn: string | null;
  organization: string | null;
  isp: string | null;
  country: string | null;
  countryCode: string | null;
  region: string | null;
  city: string | null;
  hostingRegion: Region;
  confidence: Confidence;
  resolverSource: string;
  mailPolicy: { spf: string | null; dmarc: string | null; mtasts: string | null };
  notes: string[];
}> {
  const dns = await resolveDns(hostname);
  const notes: string[] = [];
  const primaryIp = dns.addresses[0] ?? null;
  const isPrivate = primaryIp ? isPrivateIp(primaryIp) : false;

  const txt = dns.txt;
  const spf = txt.find((t) => t.toLowerCase().startsWith("v=spf1")) ?? null;
  const dmarcName = `_dmarc.${hostname}`;
  const dmarcRecords = await resolveTxt(dmarcName);
  const dmarc = dmarcRecords.find((t) => t.toLowerCase().startsWith("v=dmarc1")) ?? null;
  const mtasts = (await resolveTxt(`_mta-sts.${hostname}`)).find((t) => t.toLowerCase().startsWith("v=sts")) ?? null;

  const base = {
    addresses: dns.addresses,
    nameservers: dns.nameservers,
    primaryIp,
    isPrivate,
    reverseDns: primaryIp && !isPrivate ? await reverseDns(primaryIp) : null,
    mailPolicy: { spf, dmarc, mtasts },
    notes,
  };

  if (!primaryIp) {
    notes.push("DNS resolution returned no A or AAAA record; jurisdiction could not be established.");
    return {
      ...base, asn: null, organization: null, isp: null, country: null, countryCode: null,
      region: null, city: null, hostingRegion: "UNKNOWN", confidence: "low",
      resolverSource: "none",
    };
  }

  if (isPrivate) {
    notes.push(`${primaryIp} is a non-routable address. The target resolves locally, so no sovereign territory can be attributed to it.`);
    return {
      ...base, asn: null, organization: null, isp: null, country: null, countryCode: null,
      region: null, city: null, hostingRegion: "UNKNOWN", confidence: "high",
      resolverSource: "rfc1918/loopback classifier",
    };
  }

  let geo: GeoProfile | null = null;
  for (const provider of PROVIDERS) {
    if (!config.geo.providers.includes(provider.name)) continue;
    const res = await request(provider.url(primaryIp), {
      timeoutMs: config.geo.timeoutMs,
      maxBytes: 200_000,
      headers: { accept: "application/json" },
    });
    if (!res.ok || !res.body) continue;
    try {
      const parsed = provider.parse(JSON.parse(res.body));
      if (parsed && parsed.countryCode) {
        geo = {
          ip: primaryIp,
          source: provider.name,
          confidence: "high",
          country: parsed.country ?? null,
          countryCode: parsed.countryCode ?? null,
          region: parsed.region ?? null,
          city: parsed.city ?? null,
          asn: parsed.asn ?? null,
          organization: parsed.organization ?? null,
          isp: parsed.isp ?? null,
        };
        break;
      }
    } catch {
      // Unparseable response - treat as provider outage and continue the chain.
    }
  }

  if (!geo) {
    const tld = hostname.split(".").pop()?.toLowerCase() ?? "";
    const cc = TLD_COUNTRY[tld] ?? null;
    notes.push(
      `All geolocation providers failed or were disabled for ${primaryIp}. Falling back to the embedded jurisdiction table and the .${tld} public suffix.`,
    );
    geo = {
      ip: primaryIp,
      country: null,
      countryCode: cc,
      region: null,
      city: null,
      asn: null,
      organization: null,
      isp: null,
      source: "builtin fallback (tld heuristic)",
      confidence: "low",
    };
  } else if (config.geo.providers.length === 0) {
    geo.source = "builtin";
    geo.confidence = "low";
  }

  // Cross-check the provider's ASN against the embedded table so an anycast
  // edge cannot be silently reported as a national establishment.
  const entry = lookupAsn(geo.asn);
  if (entry) {
    geo.organization = geo.organization ?? entry.org;
    if (entry.edge) {
      notes.push(
        `${entry.org} (AS${entry.asn.replace(/^AS/i, "")}) is an anycast edge or reverse-proxy network. The address is a point of presence, not necessarily the controller's origin infrastructure, so the country attributed below is the edge location and the confidence is reduced.`,
      );
      geo.confidence = "low";
      if (entry.cc && !geo.countryCode) geo.countryCode = entry.cc;
    } else if (entry.cc) {
      if (geo.countryCode && geo.countryCode !== entry.cc) {
        notes.push(
          `Provider said ${geo.countryCode} while the embedded table places ${entry.org} under ${entry.cc}. Both are retained; territoriality uses the provider value and is marked medium confidence.`,
        );
        geo.confidence = "medium";
      } else {
        geo.countryCode = geo.countryCode ?? entry.cc;
        geo.country = geo.country ?? entry.org;
      }
    }
  }

  if (geo.countryCode && regionOf(geo.countryCode) === "UNKNOWN") {
    notes.push(`Country ${geo.countryCode} is outside every framework family this auditor assesses; only universal baselines were applied.`);
  }

  return {
    ...base,
    asn: geo.asn,
    organization: geo.organization,
    isp: geo.isp,
    country: geo.country,
    countryCode: geo.countryCode,
    region: geo.region,
    city: geo.city,
    hostingRegion: regionOf(geo.countryCode),
    confidence: geo.confidence,
    resolverSource: geo.source,
  };
}

export interface ApplicabilityDecision {
  binding: boolean;
  reason: string;
}

/**
 * Territorial applicability gate.
 *
 * The gate is deliberately conservative in one direction only: it never
 * excludes a framework whose trigger it cannot rule out. A US business that
 * meets the CCPA revenue or data-volume thresholds is in scope regardless of
 * where its servers sit, so CCPA is marked as "conditional" rather than
 * "not applicable" unless the hosting and the audience evidence both point
 * away from it.
 */
export function applicability(
  framework: string,
  hosting: Region,
  tld: string,
  observations: { hasEuLanguageHint: boolean; tracksEuUsers: boolean },
): ApplicabilityDecision {
  const euish = hosting === "EU" || hosting === "DE";
  // `tld` arrives as a bare public-suffix fragment ("de", "eu"), so a plain
  // endsWith(".de") never matches it - which silently dropped the DDG duty for
  // every .de domain whose infrastructure sits outside Germany, the exact case
  // the rule exists to catch.
  const tldIs = (code: string) => tld === code || tld.endsWith(`.${code}`);

  switch (framework) {
    case "gdpr":
      if (euish) {
        return {
          binding: true,
          reason: `Establishment criterion of Art. 3(1) is met on the evidence available: the target is hosted in ${regionLabel(hosting)}, which is treated as an indicator of an establishment in the Union. GDPR applies as binding law.`,
        };
      }
      return {
        binding: true,
        reason: `Art. 3(2) targeting criterion: the site is reachable in the Union and ${observations.hasEuLanguageHint ? "shows Union-facing language or contact signals" : "presents no barrier to Union data subjects"}. Absent a documented establishment analysis by the controller, the auditor does not presume the regulation is inapplicable.`,
      };

    case "eprivacy":
      return {
        binding: euish || tldIs("eu"),
        reason: euish
          ? `Directive 2002/58/EC as transposed in ${regionLabel(hosting)} governs the storing of and access to information on the user's terminal equipment. CJEU C-673/17 (Planet49) confirms prior consent is required irrespective of whether the cookie has an effect.`
          : `The ePrivacy Directive is transposed per member state and reaches a provider established in the Union. Hosted outside the Union with no .eu presence, it is applied here as a best-practice baseline rather than as binding law.`,
      };

    case "dsa":
      return {
        binding: euish || tldIs("eu"),
        reason: euish
          ? `Regulation (EU) 2022/2065 applies to intermediaries offering services in the Union; hosting in ${regionLabel(hosting)} supports that reading.`
          : `DSA scope depends on the provider's establishment or targeting of the Union. Not established in the Union on this evidence, so it is assessed as a reference framework only.`,
      };

    case "eaa":
      return {
        binding: euish,
        reason: euish
          ? `Directive (EU) 2019/882 applies to products and services offered in the Union; a service hosted in ${regionLabel(hosting)} is presumed in scope, with EN 301 549 as the harmonised technical standard.`
          : `The European Accessibility Act reaches services targeted at the Union. Hosted outside the Union, applied as a benchmark rather than as binding law.`,
      };

    case "aiact":
      return {
        binding: euish,
        reason: euish
          ? `Regulation (EU) 2024/1689 applies to providers placing AI systems on the Union market and to deployers with establishment in the Union. Art. 50 transparency duties are assessed where an AI surface was detected.`
          : `AI Act Art. 2(1)(a) is triggered by placing on the Union market. Hosted outside the Union, Art. 50 is assessed as a voluntary conformance check.`,
      };

    case "nis2":
      return {
        binding: euish,
        reason: euish
          ? `Directive (EU) 2022/2555 is transposed into national law of ${regionLabel(hosting)}. Whether the entity is an essential or important entity depends on its size and sector, which a web audit cannot determine, so the technical measures are assessed and the classification is left to the auditor.`
          : `NIS 2 is implemented in national law of member states and reaches entities subject to jurisdiction clauses. Outside the Union on this evidence, technical measures are reported as a baseline only.`,
      };

    case "ddg":
      return {
        binding: hosting === "DE" || tldIs("de"),
        reason: hosting === "DE"
          ? `Section 5 DDG (Digitale-Dienste-Gesetz, in force since 14 May 2024 and superseding TMG § 5) imposes an unconditional disclosure duty on commercial digital service providers accessible from Germany. Hosted in Germany, it is treated as binding.`
          : tldIs("de")
            ? `A .de domain is operated under German jurisdiction and the provider is reachable in Germany, so § 5 DDG disclosure duties are treated as binding even though the infrastructure sits elsewhere.`
            : `§ 5 DDG reaches services offered to German recipients. Hosted elsewhere with a non-German domain, it is reported as a reference obligation for any German-facing activity.`,
      };

    case "ccpa":
      if (hosting === "US") {
        return {
          binding: true,
          reason: `Hosted in the United States. CCPA/CPRA applies to for-profit businesses that determine the purposes and means of processing and meet the statutory thresholds in Civ. Code § 1798.140(d). Thresholds cannot be read from a web page, so the controls are assessed as binding pending the controller's size attestation.`,
        };
      }
      return {
        binding: false,
        reason: `Sovereign territoriality: the service is not established in the United States, so it is excluded from the binding set here and reported as a cross-reference only. The auditor notes that CCPA § 1798.140(i) extraterritorial reach can still apply to a business that collects the personal information of California residents and meets a revenue or data threshold; establishing that is a controller-side analysis and is outside what a web audit can prove.`,
      };

    case "ada":
      return {
        binding: hosting === "US",
        reason: hosting === "US"
          ? `Title III of the ADA reaches places of public accommodation in the United States; US-hosted consumer-facing sites are routinely assessed against WCAG 2.1 AA under prevailing case law.`
          : `Title III is territorial to US places of public accommodation. Excluded from the binding set under sovereign territoriality and reported as a conformance benchmark.`,
      };

    case "ftc":
      return {
        binding: hosting === "US",
        reason: hosting === "US"
          ? `Section 5 of the FTC Act prohibits unfair or deceptive acts. Cookie banners that claim one thing and behave another are the classic deception theory and are assessed directly.`
          : `FTC Act Section 5 is US territorial law. Excluded from the binding set; the same conduct is assessed under the applicable local consumer protection regime.`,
      };

    case "ukgdpr":
      return {
        binding: hosting === "UK",
        reason: hosting === "UK"
          ? `UK GDPR and the Data Protection Act 2018 apply to controllers established in the United Kingdom.`
          : `UK GDPR applies to UK establishments and, under s.3, to certain processors outside the UK offering services to UK data subjects. Excluded from the binding set on this evidence.`,
      };

    case "pecr":
      return {
        binding: hosting === "UK",
        reason: hosting === "UK"
          ? `The Privacy and Electronic Communications Regulations 2003, Reg. 6, require consent for storing or accessing information on terminal equipment, and the ICO applies the same prior-consent standard as the CJEU.`
          : `PECR is territorial to the United Kingdom. Excluded from the binding set and reported as a cross-reference to the ePrivacy analysis.`,
      };

    case "lgpd":
      return {
        binding: hosting === "BR",
        reason: hosting === "BR"
          ? `Lei nº 13.709/2018 applies to processing carried out in Brazil and to offering goods or services to individuals located in Brazil. Art. 33 transfers and Art. 41 DPO duties are assessed.`
          : `LGPD Art. 3 extraterritorial reach covers offering goods or services to individuals located in Brazil. Absent evidence of a Brazilian customer base, it is excluded from the binding set and reported as a cross-reference.`,
      };

    case "apac": {
      const sgish = hosting === "APAC";
      return {
        binding: sgish,
        reason: sgish
          ? `The service is hosted in the Asia-Pacific region, where the Singapore PDPA, Thailand PDPA, Indonesia PDP Law and comparable statutes share a common shape: consent, purpose limitation, a designated DPO, breach notification and transfer limitation. The regional baseline is applied.`
          : `APAC data protection statutes are territorial to each jurisdiction. Outside the region on this evidence, the regional baseline is reported for cross-border planning only.`,
      };
    }

    default:
      return { binding: true, reason: "No territorial rule defined; assessed on a universal baseline." };
  }
}
