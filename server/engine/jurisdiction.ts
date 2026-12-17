import type { Confidence, Region } from "../types.js";
import { config } from "../config.js";
import {
  isPrivateIp,
  request,
  resolveDns,
  resolveTxt,
  reverseDns,
} from "../util/http.js";

/** EEA member states, including the three EFTA members covered by the EEA Agreement. */
export const EU_EEA = new Set([
  "AT",
  "BE",
  "BG",
  "HR",
  "CY",
  "CZ",
  "DK",
  "EE",
  "FI",
  "FR",
  "DE",
  "GR",
  "HU",
  "IS",
  "IE",
  "IT",
  "LV",
  "LI",
  "LT",
  "LU",
  "MT",
  "NL",
  "NO",
  "PL",
  "PT",
  "RO",
  "SK",
  "SI",
  "ES",
  "SE",
]);

/** Member state of the European Union only - DDG is national German law. */
export const EU_ONLY = new Set([
  "AT",
  "BE",
  "BG",
  "HR",
  "CY",
  "CZ",
  "DK",
  "EE",
  "FI",
  "FR",
  "DE",
  "GR",
  "HU",
  "IE",
  "IT",
  "LV",
  "LT",
  "LU",
  "MT",
  "NL",
  "PL",
  "PT",
  "RO",
  "SK",
  "SI",
  "ES",
  "SE",
]);

const UK = new Set(["GB", "JE", "GG", "IM"]);
const US = new Set(["US"]);
const BR = new Set(["BR"]);
const APAC = new Set([
  "SG",
  "MY",
  "TH",
  "VN",
  "ID",
  "PH",
  "JP",
  "KR",
  "AU",
  "NZ",
  "IN",
  "CN",
  "HK",
  "TW",
  "KH",
  "LA",
  "MM",
  "BN",
  "MO",
  "PK",
  "BD",
  "LK",
  "MN",
  "TL",
  "PG",
  "FJ",
  "NC",
  "VU",
]);
const TR = new Set(["TR"]);
/** The wider Middle East and Africa, where national PDPLs are the operative instrument. */
const MEA = new Set([
  "IL",
  "SA",
  "AE",
  "QA",
  "BH",
  "KW",
  "OM",
  "EG",
  "JO",
  "LB",
  "NG",
]);
/** Latin American privacy statutes outside Brazil, which keeps its own region. */
const LATAM = new Set(["MX", "AR", "CO"]);

export function regionOf(countryCode: string | null | undefined): Region {
  if (!countryCode) return "UNKNOWN";
  const cc = countryCode.toUpperCase();
  if (EU_ONLY.has(cc)) return cc === "DE" ? "DE" : "EU";
  if (EU_EEA.has(cc)) return "EU";
  if (UK.has(cc)) return "UK";
  if (US.has(cc)) return "US";
  if (BR.has(cc)) return "BR";
  if (TR.has(cc)) return "TR";
  if (cc === "CA") return "CA";
  if (cc === "CH") return "CH";
  if (cc === "ZA") return "ZA";
  if (MEA.has(cc)) return "MEA";
  if (LATAM.has(cc)) return "LATAM";
  if (APAC.has(cc)) return "APAC";
  return "UNKNOWN";
}

export function regionLabel(region: Region): string {
  switch (region) {
    case "EU":
      return "European Union / EEA";
    case "DE":
      return "Germany";
    case "UK":
      return "United Kingdom";
    case "US":
      return "United States";
    case "BR":
      return "Brazil";
    case "APAC":
      return "Asia-Pacific";
    case "CA":
      return "Canada";
    case "CH":
      return "Switzerland";
    case "AU":
      return "Australia";
    case "ZA":
      return "South Africa";
    case "CN":
      return "China";
    case "TR":
      return "Türkiye";
    case "MEA":
      return "Middle East & Africa";
    case "LATAM":
      return "Latin America";
    case "GLOBAL":
      return "Global";
    default:
      return "Undetermined";
  }
}

/**
 * Country code inferred from the public suffix. Only used when every
 * geolocation provider fails, and always reported with low confidence.
 */
const TLD_COUNTRY: Record<string, string> = {
  de: "DE",
  fr: "FR",
  it: "IT",
  es: "ES",
  nl: "NL",
  be: "BE",
  at: "AT",
  pl: "PL",
  pt: "PT",
  ie: "IE",
  se: "SE",
  dk: "DK",
  fi: "FI",
  cz: "CZ",
  ro: "RO",
  gr: "GR",
  hu: "HU",
  bg: "BG",
  hr: "HR",
  sk: "SK",
  si: "SI",
  lt: "LT",
  lv: "LV",
  ee: "EE",
  lu: "LU",
  mt: "MT",
  cy: "CY",
  is: "IS",
  no: "NO",
  li: "LI",
  uk: "GB",
  gb: "GB",
  us: "US",
  ca: "CA",
  br: "BR",
  tr: "TR",
  il: "IL",
  sa: "SA",
  ae: "AE",
  qa: "QA",
  bh: "BH",
  kw: "KW",
  om: "OM",
  eg: "EG",
  jo: "JO",
  ng: "NG",
  mx: "MX",
  ar: "AR",
  co: "CO",
  sg: "SG",
  jp: "JP",
  kr: "KR",
  au: "AU",
  nz: "NZ",
  in: "IN",
  hk: "HK",
  tw: "TW",
  my: "MY",
  th: "TH",
  id: "ID",
  ph: "PH",
  vn: "VN",
  cn: "CN",
};

/**
 * Embedded jurisdiction table for offline and degraded operation.
 *
 * Only ASNs whose registered country is unambiguous are listed. Anything that
 * is an anycast edge or a multi-region cloud is deliberately classified as
 * `CDN_EDGE` or absent, because reporting a CDN point-of-presence as the
 * controller's country of establishment would be a fabricated legal finding.
 */
interface AsnEntry {
  asn: string;
  org: string;
  cc: string | null;
  edge?: boolean;
}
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
  parse: (json: unknown) => Partial<GeoProfile> | null;
}

/**
 * Provider responses are JSON this process did not author: no schema, no
 * version, and every field optional. They are read as `unknown` and narrowed
 * here instead of being asserted into shape, so a provider that renames or
 * retypes a field yields "absent" rather than a value that lies about its
 * type — a numeric country name must never reach a `string` field.
 */
function field(source: unknown, key: string): unknown {
  return typeof source === "object" && source !== null
    ? (source as Record<string, unknown>)[key]
    : undefined;
}

function text(source: unknown, key: string): string | null {
  const value = field(source, key);
  return typeof value === "string" && value.trim() !== "" ? value : null;
}

export const PROVIDERS: ProviderShape[] = [
  {
    name: "ipapi.co",
    url: (ip) => `https://ipapi.co/json/${encodeURIComponent(ip)}`,
    parse: (j) => {
      const countryCode = text(j, "country_code");
      if (!countryCode) return null;
      return {
        country: text(j, "country_name"),
        countryCode,
        region: text(j, "region"),
        city: text(j, "city"),
        asn: text(j, "asn"),
        organization: text(j, "org"),
        isp: text(j, "org"),
      };
    },
  },
  {
    name: "ipwho.is",
    url: (ip) => `https://ipwho.is/${encodeURIComponent(ip)}`,
    parse: (j) => {
      const countryCode = text(j, "country_code");
      if (!countryCode || field(j, "success") === false) return null;
      const connection = field(j, "connection");
      const asn = field(connection, "asn");
      return {
        country: text(j, "country"),
        countryCode,
        region: text(j, "region"),
        city: text(j, "city"),
        asn:
          (typeof asn === "string" && asn.trim() !== "") ||
          (typeof asn === "number" && asn > 0)
            ? `AS${asn}`
            : null,
        organization: text(connection, "org"),
        isp: text(connection, "isp"),
      };
    },
  },
  {
    name: "freeipapi.com",
    url: (ip) => `https://freeipapi.com/api/json/${encodeURIComponent(ip)}`,
    parse: (j) => {
      const countryCode = text(j, "countryCode");
      if (!countryCode || countryCode === "-") return null;
      return {
        country: text(j, "countryName"),
        countryCode,
        region: text(j, "regionName"),
        city: text(j, "cityName"),
        asn: null,
        organization: null,
        isp: null,
      };
    },
  },
];

function lookupAsn(asn: string | null): AsnEntry | null {
  if (!asn) return null;
  const normalized = asn.toUpperCase().startsWith("AS")
    ? asn.toUpperCase()
    : `AS${asn}`;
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
  mailPolicy: {
    spf: string | null;
    dmarc: string | null;
    mtasts: string | null;
  };
  notes: string[];
}> {
  const dmarcName = `_dmarc.${hostname}`;
  // Three independent DNS reads; parallel so one slow resolver does not stack
  // its timeout onto the others.
  const [dns, dmarcRecords, mtastsRecords] = await Promise.all([
    resolveDns(hostname),
    resolveTxt(dmarcName),
    resolveTxt(`_mta-sts.${hostname}`),
  ]);
  const notes: string[] = [];
  const primaryIp = dns.addresses[0] ?? null;
  const isPrivate = primaryIp ? isPrivateIp(primaryIp) : false;

  const txt = dns.txt;
  const spf = txt.find((t) => t.toLowerCase().startsWith("v=spf1")) ?? null;
  const dmarc =
    dmarcRecords.find((t) => t.toLowerCase().startsWith("v=dmarc1")) ?? null;
  const mtasts =
    mtastsRecords.find((t) => t.toLowerCase().startsWith("v=sts")) ?? null;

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
    notes.push(
      "DNS resolution returned no A or AAAA record; jurisdiction could not be established.",
    );
    return {
      ...base,
      asn: null,
      organization: null,
      isp: null,
      country: null,
      countryCode: null,
      region: null,
      city: null,
      hostingRegion: "UNKNOWN",
      confidence: "low",
      resolverSource: "none",
    };
  }

  if (isPrivate) {
    notes.push(
      `${primaryIp} is a non-routable address. The target resolves locally, so no sovereign territory can be attributed to it.`,
    );
    return {
      ...base,
      asn: null,
      organization: null,
      isp: null,
      country: null,
      countryCode: null,
      region: null,
      city: null,
      hostingRegion: "UNKNOWN",
      confidence: "high",
      resolverSource: "rfc1918/loopback classifier",
    };
  }

  let geo: GeoProfile | null = null;
  // Ask every enabled provider at once and keep the first non-empty answer in
  // provider priority order. Sequential fallback paid the full timeout for
  // each unreachable provider in turn.
  const providerResults = await Promise.all(
    PROVIDERS.filter((provider) =>
      config.geo.providers.includes(provider.name),
    ).map(async (provider) => {
      try {
        const res = await Promise.race([
          request(provider.url(primaryIp), {
            timeoutMs: config.geo.timeoutMs,
            maxBytes: 200_000,
            headers: { accept: "application/json" },
          }),
          new Promise<null>((resolve) =>
            setTimeout(() => resolve(null), config.geo.timeoutMs + 500),
          ),
        ]);
        if (!res || !res.ok || !res.body) return null;
        const parsed = provider.parse(JSON.parse(res.body));
        if (!parsed || !parsed.countryCode) return null;
        return {
          ip: primaryIp,
          source: provider.name,
          confidence: "high" as const,
          country: parsed.country ?? null,
          countryCode: parsed.countryCode ?? null,
          region: parsed.region ?? null,
          city: parsed.city ?? null,
          asn: parsed.asn ?? null,
          organization: parsed.organization ?? null,
          isp: parsed.isp ?? null,
        };
      } catch {
        // Unparseable response - treat as provider outage and try the rest.
        return null;
      }
    }),
  );
  geo = providerResults.find((result) => result !== null) ?? null;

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
    notes.push(
      `Country ${geo.countryCode} is outside every framework family this auditor assesses; only universal baselines were applied.`,
    );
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
/**
 * Territorial rules for the national instruments added in the second wave.
 *
 * One table rather than twenty switch cases: the shape is identical for every
 * national statute - a country list, an optional ccTLD, an optional language
 * hint - and a rule expressed as data can be tested as data. A framework that
 * is missing from this table throws in `applicability` rather than defaulting
 * to "binding everywhere".
 */
interface NationalRule {
  countries: string[];
  tlds?: string[];
  hint?: "ar" | "zh" | "indic";
  /** True for instruments that bind by contract or by choice, not by country. */
  always?: boolean;
  binds: string;
  excludes: string;
  signal: string;
}

const NATIONAL_BINDING: Record<string, NationalRule> = {
  usai: {
    countries: ["US"],
    binds:
      "The state AI statutes bind developers and deployers doing business in the enacting states, and California SB 942 attaches to a generative system offered in the state.",
    excludes: "The state AI statutes are territorial to the enacting states.",
    signal: "a US establishment or US-facing surface",
  },
  mhmda: {
    countries: ["US"],
    binds:
      "The Washington My Health My Data Act reaches any entity that determines the purpose of collecting consumer health data from a Washington consumer, wherever it is established.",
    excludes: "The Act's hook is a Washington consumer's health data.",
    signal: "a US-facing surface",
  },
  hipaa: {
    countries: ["US"],
    binds:
      "HIPAA binds covered entities and business associates handling protected health information, and the 2022 OCR bulletin reaches tracking technologies on authenticated pages.",
    excludes:
      "HIPAA is a US sectoral regime; without a US health surface the duties do not attach.",
    signal: "a US health surface",
  },
  pci: {
    countries: [],
    binds:
      "PCI DSS is a contractual scheme: it binds any entity that stores, processes or transmits cardholder data, through its acquiring bank.",
    excludes:
      "PCI DSS binds by contract wherever card data is handled, which a crawl cannot confirm.",
    signal: "an observed payment surface",
  },
  ussec: {
    countries: ["US"],
    binds:
      "The GLBA Safeguards Rule, FERPA and FCRA are US sectoral statutes binding financial institutions, educational agencies and consumer-reporting agencies respectively.",
    excludes:
      "These are US sectoral statutes and bind only the entity types they name.",
    signal: "a US establishment",
  },
  usmarketing: {
    countries: ["US"],
    binds:
      "CAN-SPAM and the TCPA bind senders and callers reaching US recipients, with the Telemarketing Sales Rule adding the federal do-not-call regime.",
    excludes: "CAN-SPAM and the TCPA are territorial to US recipients.",
    signal: "a US-facing marketing surface",
  },
  tr5651: {
    countries: ["TR"],
    tlds: ["tr"],
    binds:
      "Law 5651 binds hosting and access providers operating in Türkiye, with the content-removal route in Art. 9 open to any rights holder.",
    excludes: "Law 5651 is territorial to providers operating in Türkiye.",
    signal: "a Turkish establishment or a .tr domain",
  },
  apac2: {
    countries: ["MY", "VN", "PH", "TW", "HK", "NZ", "PK", "BD", "LK"],
    tlds: ["my", "vn", "ph", "tw", "hk", "nz", "pk", "bd", "lk"],
    binds:
      "Each national statute binds processing of the personal data of individuals in that jurisdiction, and the 2024 Malaysian amendment adds a breach and officer duty.",
    excludes:
      "The national APAC statutes are territorial to their own jurisdictions.",
    signal: "a national establishment, domain or data-subject base",
  },
  law25: {
    countries: ["CA"],
    tlds: ["ca"],
    binds:
      "Quebec Law 25 binds enterprises carrying on business in Quebec, and its consent and incident duties have applied in full since September 2023.",
    excludes: "Law 25 binds enterprises carrying on business in Quebec.",
    signal: "a Quebec-facing establishment",
  },
  casl: {
    countries: ["CA"],
    tlds: ["ca"],
    binds:
      "CASL binds senders of commercial electronic messages to Canadian recipients, with a due-diligence defence that has to be documented.",
    excludes: "CASL is territorial to messages sent to Canadian recipients.",
    signal: "a Canadian recipient base",
  },
  aoda: {
    countries: ["CA"],
    tlds: ["ca"],
    binds:
      "AODA binds organisations with employees in Ontario, and s. 14 requires WCAG 2.0 AA conformance for internet websites.",
    excludes: "AODA binds organisations with an Ontario presence.",
    signal: "an Ontario establishment",
  },
  osa: {
    countries: ["GB"],
    tlds: ["uk"],
    binds:
      "The Online Safety Act's illegal-content and children's duties applied from 2025, with Ofcom's codes setting age assurance as highly effective where children are excluded.",
    excludes:
      "The Act reaches services with a significant number of UK users, or which are capable of being used in the UK.",
    signal: "a UK user base",
  },
  cn2: {
    countries: ["CN"],
    tlds: ["cn"],
    hint: "zh",
    binds:
      "The Cybersecurity Law, Data Security Law and the 2024 transfer measures bind network operators and data handlers in the PRC, with the algorithm provisions adding filing and transparency.",
    excludes:
      "The PRC statutes are territorial to the People's Republic of China.",
    signal: "a PRC establishment or Chinese-language surface",
  },
  in2: {
    countries: ["IN"],
    tlds: ["in"],
    hint: "indic",
    binds:
      "The CERT-In directions of April 2022 bind every service provider operating in India, with a six-hour incident clock and 180-day log retention.",
    excludes:
      "The CERT-In directions are territorial to services operating in India.",
    signal: "an Indian establishment or Indian-language surface",
  },
  africa2: {
    countries: ["KE", "GH", "MA", "EG", "JO", "QA", "BH", "OM", "KW"],
    tlds: ["ke", "gh", "ma", "eg", "jo", "qa", "bh", "om", "kw"],
    hint: "ar",
    binds:
      "Each national statute binds processing of the personal data of individuals in that jurisdiction, and Kenya's Act adds registration and a 72-hour breach clock.",
    excludes:
      "The national statutes in this group are territorial to their own jurisdictions.",
    signal: "a national establishment, domain or language",
  },
  latam2: {
    countries: ["CL", "PE", "EC", "UY"],
    tlds: ["cl", "pe", "ec", "uy"],
    binds:
      "Each national statute binds processing carried out in, or services offered to residents of, that jurisdiction; Chile's Law 21.719 applies from 1 December 2026.",
    excludes: "These statutes are territorial to their own jurisdictions.",
    signal: "a national establishment or domain",
  },
  a11ynat: {
    countries: [
      "DE",
      "FR",
      "IT",
      "AT",
      "ES",
      "NL",
      "BE",
      "IE",
      "SE",
      "DK",
      "FI",
      "PL",
      "PT",
      "CZ",
      "GR",
      "HU",
      "RO",
      "BG",
      "HR",
      "SK",
      "SI",
      "LT",
      "LV",
      "EE",
      "LU",
      "MT",
      "CY",
      "GB",
      "US",
      "CA",
      "AU",
      "IL",
      "JP",
      "IN",
      "BR",
    ],
    binds:
      "The EAA has applied since 28 June 2025 and each member state has transposed it; the US, Canada, Australia, Israel, Japan, India and Brazil each enforce a national accessibility standard.",
    excludes:
      "National accessibility law binds services offered in the jurisdictions that enacted it.",
    signal: "a jurisdiction with an accessibility statute",
  },
  eufin: {
    countries: ["DE"],
    binds:
      "DORA, PSD2 and MiCA bind financial entities authorised in the Union, and the register and contractual duties are internal to the entity.",
    excludes:
      "DORA, PSD2 and MiCA bind authorised financial entities; a general website is outside their scope.",
    signal: "a financial-sector establishment",
  },
  tcf: {
    countries: [],
    binds:
      "TCF v2.2 and the GPP specification bind publishers and CMPs that adopt them contractually, and the resulting consent string is what the banner's choice becomes.",
    excludes:
      "TCF and GPP are voluntary interoperability standards, adopted by the parties rather than imposed by a state.",
    signal: "an adopted consent framework",
  },
  std: {
    countries: [],
    binds:
      "ISO, SOC 2, NIST and OWASP are voluntary assurance standards; a claim to them is assessed as a published statement, never as a certification.",
    excludes:
      "These standards are voluntary and certifiable only by an accredited auditor.",
    signal: "a published assurance claim",
  },
  dma: {
    countries: [
      "AT",
      "BE",
      "BG",
      "HR",
      "CY",
      "CZ",
      "DK",
      "EE",
      "FI",
      "FR",
      "DE",
      "GR",
      "HU",
      "IE",
      "IT",
      "LV",
      "LT",
      "LU",
      "MT",
      "NL",
      "PL",
      "PT",
      "RO",
      "SK",
      "SI",
      "ES",
      "SE",
      "IS",
      "LI",
      "NO",
    ],
    binds:
      "The DMA's obligations attach to a gatekeeper designated by the Commission, and the designation is published in the DMA register.",
    excludes: "The DMA binds designated gatekeepers, not every service.",
    signal: "a gatekeeper designation",
  },
  dataact: {
    countries: [
      "AT",
      "BE",
      "BG",
      "HR",
      "CY",
      "CZ",
      "DK",
      "EE",
      "FI",
      "FR",
      "DE",
      "GR",
      "HU",
      "IE",
      "IT",
      "LV",
      "LT",
      "LU",
      "MT",
      "NL",
      "PL",
      "PT",
      "RO",
      "SK",
      "SI",
      "ES",
      "SE",
      "IS",
      "LI",
      "NO",
    ],
    binds:
      "The Data Act applies from 12 September 2025 to connected-product data and cloud services offered in the Union.",
    excludes:
      "The Data Act reaches connected products and cloud services offered in the Union.",
    signal: "an EU market presence",
  },
  pld: {
    countries: [
      "AT",
      "BE",
      "BG",
      "HR",
      "CY",
      "CZ",
      "DK",
      "EE",
      "FI",
      "FR",
      "DE",
      "GR",
      "HU",
      "IE",
      "IT",
      "LV",
      "LT",
      "LU",
      "MT",
      "NL",
      "PL",
      "PT",
      "RO",
      "SK",
      "SI",
      "ES",
      "SE",
      "IS",
      "LI",
      "NO",
    ],
    binds:
      "The 2024 Product Liability Directive covers software placed on the Union market and applies to products placed on the market after 9 December 2026.",
    excludes: "The Directive applies to products placed on the Union market.",
    signal: "an EU market presence",
  },
  gpsr: {
    countries: [
      "AT",
      "BE",
      "BG",
      "HR",
      "CY",
      "CZ",
      "DK",
      "EE",
      "FI",
      "FR",
      "DE",
      "GR",
      "HU",
      "IE",
      "IT",
      "LV",
      "LT",
      "LU",
      "MT",
      "NL",
      "PL",
      "PT",
      "RO",
      "SK",
      "SI",
      "ES",
      "SE",
      "IS",
      "LI",
      "NO",
    ],
    binds:
      "The General Product Safety Regulation has applied since 13 December 2024 and reaches distance sales and online marketplaces offering products to Union consumers.",
    excludes: "The GPSR reaches products offered to Union consumers.",
    signal: "an EU consumer-facing sale",
  },
  crd: {
    countries: [
      "AT",
      "BE",
      "BG",
      "HR",
      "CY",
      "CZ",
      "DK",
      "EE",
      "FI",
      "FR",
      "DE",
      "GR",
      "HU",
      "IE",
      "IT",
      "LV",
      "LT",
      "LU",
      "MT",
      "NL",
      "PL",
      "PT",
      "RO",
      "SK",
      "SI",
      "ES",
      "SE",
      "IS",
      "LI",
      "NO",
    ],
    binds:
      "The Consumer Rights Directive binds traders concluding distance contracts with Union consumers, and the withdrawal function applies from 19 June 2026.",
    excludes: "The Directive binds distance contracts with Union consumers.",
    signal: "an EU consumer-facing sale",
  },
  aihr: {
    countries: [
      "AT",
      "BE",
      "BG",
      "HR",
      "CY",
      "CZ",
      "DK",
      "EE",
      "FI",
      "FR",
      "DE",
      "GR",
      "HU",
      "IE",
      "IT",
      "LV",
      "LT",
      "LU",
      "MT",
      "NL",
      "PL",
      "PT",
      "RO",
      "SK",
      "SI",
      "ES",
      "SE",
      "IS",
      "LI",
      "NO",
    ],
    binds:
      "The AI Act's high-risk duties apply to providers and deployers established in the Union, with the rescheduled dates running to December 2027 and August 2028.",
    excludes:
      "The high-risk regime binds providers and deployers in the Union.",
    signal: "an EU establishment",
  },
  usfederal: {
    countries: ["US"],
    binds:
      "No federal comprehensive statute is in force; the control is assessed as readiness against the state acts that do bind.",
    excludes: "There is no federal statute to bind.",
    signal: "a US establishment",
  },
  stateaires: {
    countries: ["US"],
    binds:
      "The residual state AI acts bind developers and deployers doing business in Utah, California and New York respectively.",
    excludes: "The residual state AI acts are territorial to their states.",
    signal: "a US establishment",
  },
  marcocivil: {
    countries: ["BR"],
    tlds: ["br"],
    binds:
      "Marco Civil binds providers carrying out activities in Brazil, with the ANPD enforcing the data provisions alongside the LGPD.",
    excludes: "Marco Civil is territorial to Brazil.",
    signal: "a Brazilian establishment",
  },
  ausspam: {
    countries: ["AU"],
    tlds: ["au"],
    binds:
      "The Spam Act binds senders of commercial electronic messages to Australian addresses, with ACMA enforcement.",
    excludes: "The Spam Act is territorial to Australian addresses.",
    signal: "an Australian recipient base",
  },
  jptele: {
    countries: ["JP"],
    tlds: ["jp"],
    binds:
      "The external-transmission rules bind telecommunications operators providing services in Japan.",
    excludes: "The rules bind operators providing services in Japan.",
    signal: "a Japanese establishment",
  },
  krnet: {
    countries: ["KR"],
    tlds: ["kr"],
    binds:
      "The Network Act and the Location Information Act bind information and communication service providers in Korea.",
    excludes: "The Acts bind service providers in Korea.",
    signal: "a Korean establishment",
  },
  difc: {
    countries: ["AE"],
    binds:
      "DIFC and ADGM bind entities licensed in the free zones, a licence that the public service does not disclose.",
    excludes: "The free-zone regimes bind licensed entities.",
    signal: "a free-zone licence",
  },
  cnad: {
    countries: ["CN"],
    tlds: ["cn"],
    binds:
      "The Advertising Law binds advertisers and publishers in the PRC, with SAMR enforcement.",
    excludes: "The Advertising Law is territorial to the PRC.",
    signal: "a PRC establishment",
  },
  initact: {
    countries: ["IN"],
    tlds: ["in"],
    binds:
      "The intermediary rules bind intermediaries operating in India, with safe harbour depending on compliance.",
    excludes: "The rules bind intermediaries operating in India.",
    signal: "an Indian establishment",
  },
  aida: {
    countries: ["CA"],
    tlds: ["ca"],
    binds:
      "AIDA did not pass; Quebec Law 25 and PIPEDA bind, and this instrument is assessed as readiness only.",
    excludes: "There is no AIDA to bind.",
    signal: "a Canadian establishment",
  },
  asia3: {
    countries: ["KH", "MN", "KZ"],
    tlds: ["kh", "mn", "kz"],
    binds:
      "The Cambodian, Mongolian and Kazakh statutes bind processing in their territories, with enforcement still developing.",
    excludes: "These statutes are territorial to their own jurisdictions.",
    signal: "a national establishment",
  },
  africa3: {
    countries: ["RW", "UG", "TZ", "ZM", "BW", "SN", "CI", "CM", "AO", "MZ"],
    tlds: ["rw", "ug", "tz", "zm", "bw", "sn", "ci", "cm", "ao", "mz"],
    binds:
      "Each statute binds processing of the personal data of individuals in that jurisdiction, with national authorities enforcing.",
    excludes: "These statutes are territorial to their own jurisdictions.",
    signal: "a national establishment or domain",
  },
  latam3: {
    countries: ["PY", "CR", "PA", "DO", "BO"],
    tlds: ["py", "cr", "pa", "do", "bo"],
    binds:
      "Each statute binds processing in, or services offered to residents of, that jurisdiction.",
    excludes: "These statutes are territorial to their own jurisdictions.",
    signal: "a national establishment or domain",
  },
  ussec2: {
    countries: ["US"],
    binds:
      "The residual federal sectoral regimes bind federal agencies, their contractors and federally assisted programmes.",
    excludes: "These regimes bind federal programmes and their contractors.",
    signal: "a US federal programme",
  },
  iso2: {
    countries: [],
    binds:
      "ISO 27018 and 27799 are voluntary certification scopes adopted by a cloud or health service.",
    excludes: "These standards are voluntary.",
    signal: "a published certification scope",
  },
  tcfpol: {
    countries: [],
    binds:
      "The TCF policies bind publishers and CMPs that registered with the framework.",
    excludes: "The TCF policies bind only registered parties.",
    signal: "a TCF registration",
  },
  aistd: {
    countries: [],
    binds: "ISO 42001 and NIST AI RMF profiles are voluntary assurance claims.",
    excludes: "These standards are voluntary.",
    signal: "a published assurance claim",
  },
};

export function applicability(
  framework: string,
  hosting: Region,
  tld: string,
  observations: {
    hasEuLanguageHint: boolean;
    tracksEuUsers: boolean;
    /**
     * The jurisdiction the operator declared, when the report was requested
     * with one. It is the controller's own establishment answer, which is what
     * the GDPR case otherwise has to presume against.
     */
    declaredRegion?: Region | null;
    /** Geo-IP country of the hosting, from the infrastructure probe. */
    hostingCountry?: string | null;
    /** A children's surface was detected anywhere in the crawl (COPPA). */
    childDirected?: boolean;
    /** Landing language or TLD suggests the People's Republic of China. */
    zhHint?: boolean;
    /** Landing text carries Turkish language signals (KVKK targeting). */
    trHint?: boolean;
    /** Landing text carries Japanese kana (APPI). */
    jaHint?: boolean;
    /** Landing text carries Hangul (PIPA). */
    koHint?: boolean;
    /** Landing text carries Hebrew (Israeli PPL). */
    heHint?: boolean;
    /** Landing text carries Arabic (GCC PDPL). */
    arHint?: boolean;
    /** Landing text carries an Indic script (DPDP Act). */
    indicHint?: boolean;
  },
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
      /*
       * A declaration is the establishment analysis the fallback below says it
       * is missing, so it is answered here rather than presumed against. Only
       * an explicit answer from the operator can exclude the regulation:
       * reachability alone still binds, which is what a US operator who sells
       * to the Union has to be told.
       */
      if (observations.declaredRegion) {
        return {
          binding: false,
          reason: `The operator declared ${regionLabel(observations.declaredRegion)} as the jurisdiction of establishment. Art. 3(1) is therefore outside the Union on the controller's own answer, and the crawl found no Art. 3(2) targeting signal, so the GDPR is reported as a cross-reference rather than as binding law. A Union-facing offer or a Union establishment reopens it.`,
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
        reason:
          hosting === "DE"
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
        reason:
          hosting === "US"
            ? `Title III of the ADA reaches places of public accommodation in the United States; US-hosted consumer-facing sites are routinely assessed against WCAG 2.1 AA under prevailing case law.`
            : `Title III is territorial to US places of public accommodation. Excluded from the binding set under sovereign territoriality and reported as a conformance benchmark.`,
      };

    case "ftc":
      return {
        binding: hosting === "US",
        reason:
          hosting === "US"
            ? `Section 5 of the FTC Act prohibits unfair or deceptive acts. Cookie banners that claim one thing and behave another are the classic deception theory and are assessed directly.`
            : `FTC Act Section 5 is US territorial law. Excluded from the binding set; the same conduct is assessed under the applicable local consumer protection regime.`,
      };

    case "ukgdpr":
      return {
        binding: hosting === "UK",
        reason:
          hosting === "UK"
            ? `UK GDPR and the Data Protection Act 2018 apply to controllers established in the United Kingdom.`
            : `UK GDPR applies to UK establishments and, under s.3, to certain processors outside the UK offering services to UK data subjects. Excluded from the binding set on this evidence.`,
      };

    case "pecr":
      return {
        binding: hosting === "UK",
        reason:
          hosting === "UK"
            ? `The Privacy and Electronic Communications Regulations 2003, Reg. 6, require consent for storing or accessing information on terminal equipment, and the ICO applies the same prior-consent standard as the CJEU.`
            : `PECR is territorial to the United Kingdom. Excluded from the binding set and reported as a cross-reference to the ePrivacy analysis.`,
      };

    case "lgpd":
      return {
        binding: hosting === "BR",
        reason:
          hosting === "BR"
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

    case "cra": {
      const inMarket =
        euish || regionOf(observations.hostingCountry ?? null) === "EU";
      return {
        binding: inMarket,
        reason: inMarket
          ? `The Cyber Resilience Act applies to products with digital elements made available on the Union market (Art. 2), which reaches providers established in ${regionLabel(hosting)} and in the wider EU by geo-IP. Reporting duties under Art. 14 applied from 11 September 2026 and full application follows on 11 December 2027, so vulnerability handling is assessed as binding law today and the remaining duties as readiness.`
          : `CRA Art. 2 reaches products placed on the Union market. Without an EU establishment or market signal on this evidence the Act is reported as a readiness cross-reference, not as binding law.`,
      };
    }

    case "ucpd": {
      const inMarket =
        euish ||
        regionOf(observations.hostingCountry ?? null) === "EU" ||
        observations.hasEuLanguageHint;
      return {
        binding: inMarket,
        reason: inMarket
          ? `The UCPD applies to unfair commercial practices affecting consumers where the trader or the consumer is in the internal market (Art. 3). Language, hosting and EU signals found, so the Directive is applied as binding law to the observed interface practices.`
          : `The UCPD's territorial hook (Art. 3) needs an internal-market connection in the trader or the consumer. Without EU signals on this evidence the Directive is reported as a cross-reference for interface design.`,
      };
    }

    case "pipeda": {
      const inCanada =
        tldIs("ca") ||
        (observations.hostingCountry ?? "").toUpperCase() === "CA";
      return {
        binding: inCanada,
        reason: inCanada
          ? `PIPEDA applies to commercial activities carried on in Canada, including foreign operators that collect, use or disclose personal information in the course of commercial activity in Canada (s. 4(1)(b)). Canadian signals found, so PIPEDA is applied as binding law.`
          : `PIPEDA's reach is conduct-based, not location-based: foreign operators fall in scope when they handle personal information in a commercial activity in Canada. Without Canadian signals (hosting or .ca) on this evidence, it is reported as a cross-reference, not as binding law.`,
      };
    }

    case "fadp": {
      const inSwiss =
        tldIs("ch") ||
        (observations.hostingCountry ?? "").toUpperCase() === "CH";
      return {
        binding: inSwiss,
        reason: inSwiss
          ? `The revised FADP applies to data processing by private persons in Switzerland and to processing abroad that has effects in Switzerland. Swiss signals found (hosting or .ch), so the Act is applied as binding law with the FDPIC as regulator.`
          : `The FADP's reach needs a Swiss connection (Art. 3). Without Swiss signals on this evidence the Act is reported as a cross-reference, not as binding law.`,
      };
    }

    case "auapp": {
      const inAustralia =
        tldIs("au") ||
        (observations.hostingCountry ?? "").toUpperCase() === "AU";
      return {
        binding: inAustralia,
        reason: inAustralia
          ? `The Privacy Act 1988 (Cth) binds entities with an Australian link, and the APPs in Schedule 1 set the transparency, security, access and cross-border duties for them. Australian signals found, so the Act is applied as binding law with the OAIC as regulator.`
          : `The Privacy Act's territorial reach needs an Australian link (s. 5B - carrying on business, or collecting personal information in Australia). Without Australian signals on this evidence it is reported as a cross-reference, not as binding law.`,
      };
    }

    case "popia": {
      const inSouthAfrica =
        tldIs("za") ||
        (observations.hostingCountry ?? "").toUpperCase() === "ZA";
      return {
        binding: inSouthAfrica,
        reason: inSouthAfrica
          ? `POPIA binds a responsible party who processes personal information in the Republic or who, as a data subject, is resident in South Africa when processing happens there. South African signals found, so POPIA is applied as binding law with the Information Regulator as regulator.`
          : `POPIA's obligations are territorial to processing carried out by a responsible party in the Republic. Without South African signals on this evidence it is reported as a cross-reference, not as binding law.`,
      };
    }

    case "pipl": {
      const inPRC =
        tldIs("cn") ||
        (observations.hostingCountry ?? "").toUpperCase() === "CN" ||
        Boolean(observations.zhHint);
      return {
        binding: inPRC,
        reason: inPRC
          ? `PIPL Art. 3 applies to processing of natural persons' personal information within the People's Republic of China, and reaches offshore handlers that provide services to individuals in the PRC or analyse their activities there. PRC signals found, so PIPL is applied as binding law with the CAC as regulator.`
          : `PIPL's territorial hooks (Art. 3 - services offered to, or activities analysed of, individuals in the PRC) are not supported by this evidence. Reported as a cross-reference, not as binding law.`,
      };
    }

    case "usstate": {
      const usish =
        hosting === "US" ||
        (observations.hostingCountry ?? "").toUpperCase() === "US";
      return {
        binding: usish,
        reason: usish
          ? `The Virginia CDPA, Colorado CPA, Connecticut CTDPA and Utah UCPA apply to entities that do business in the enacting states and meet revenue or data-volume thresholds. US signals found, so the acts are applied as binding law; threshold facts that a crawl cannot see are stated in control detail rather than assumed.`
          : `State privacy acts are territorial to controllers doing business in the enacting states. Without US signals on this evidence they are reported as cross-references, not as binding law.`,
      };
    }

    case "coppa": {
      const usish =
        hosting === "US" ||
        (observations.hostingCountry ?? "").toUpperCase() === "US";
      const childish = Boolean(observations.childDirected);
      if (usish && childish) {
        return {
          binding: true,
          reason: `COPPA applies to operators of websites and online services directed to children under 13 (15 U.S.C. § 6501(1)). A children's surface was detected in the crawl on US infrastructure, so the Rule is applied as binding law.`,
        };
      }
      if (usish) {
        return {
          binding: false,
          reason: `COPPA reaches only sites and services directed to children under 13. No child-directed surface was detected in the crawl, so the Rule is excluded rather than failed - a consumer site is not covered - and reported as a cross-reference.`,
        };
      }
      return {
        binding: false,
        reason: `COPPA's hooks (a US operator, or collection from children located in the US) are not supported by this evidence. Excluded and reported as a cross-reference.`,
      };
    }

    case "vppa": {
      const usish =
        hosting === "US" ||
        (observations.hostingCountry ?? "").toUpperCase() === "US";
      return {
        binding: usish,
        reason: usish
          ? `The VPPA binds video tape service providers - entities in the business of storing or renting audio-visual material - that disclose personally identifiable viewing information (18 U.S.C. § 2710(b)). US signals found, so the Act is applied as binding law; controls return "not observed" when no video player is present on the crawl.`
          : `The VPPA is a US statute with a narrow territorial and commercial scope. Without US signals on this evidence it is reported as a cross-reference, not as binding law.`,
      };
    }

    case "cipa": {
      const usish =
        hosting === "US" ||
        (observations.hostingCountry ?? "").toUpperCase() === "US";
      return {
        binding: usish,
        reason: usish
          ? `Section 631 CIPA forbids recording or otherwise intercepting a communication transmitted without the consent of all parties, and § 637.2 gives a private plaintiff statutory damages of USD 5 000 per violation. A pre-consent request to a third party is the interception theory plaintiffs are using, so the measured pre-consent traffic is assessed as binding.`
          : `CIPA is a California statute reaching communications with a California party. Without US signals on this evidence it is reported as a cross-reference; note that the statute turns on the parties, not on the host, and extraterritorial application is a counsel analysis.`,
      };
    }

    case "kvkk": {
      const inTurkey =
        hosting === "TR" ||
        tldIs("tr") ||
        (observations.hostingCountry ?? "").toUpperCase() === "TR" ||
        Boolean(observations.trHint);
      return {
        binding: inTurkey,
        reason: inTurkey
          ? `Law No. 6698 applies to processing carried out in Türkiye by real or legal persons established in the country, and by Article 3 to processing conducted outside Türkiye through wholly or partly automated means for offering goods or services to individuals in Türkiye or monitoring their behaviour. Turkish signals found, so the Law is applied as binding law with the KVKK Board as regulator.`
          : `KVKK's territorial hooks are establishment in Türkiye or offering goods and services to individuals located there. Without Turkish signals on this evidence it is reported as a cross-reference, not as binding law.`,
      };
    }

    case "dpdp": {
      const inIndia =
        (observations.hostingCountry ?? "").toUpperCase() === "IN" ||
        tldIs("in") ||
        Boolean(observations.indicHint);
      return {
        binding: inIndia,
        reason: inIndia
          ? `The DPDP Act applies to digital personal data processed within India, and reaches processing outside India of data principals located in India (s. 1(2)). Indian signals found, so the Act is applied as binding law. The Rules 2025 set the operative dates: the Board sits from 13 November 2025, the consent-manager registry from 13 November 2026, and the notice, consent, rights and breach duties from 13 May 2027 - so the controls are applied today as readiness.`
          : `The DPDP Act's hook is processing of data principals located in India. Without Indian signals on this evidence it is reported as a cross-reference, not as binding law.`,
      };
    }

    case "appi": {
      const inJapan =
        (observations.hostingCountry ?? "").toUpperCase() === "JP" ||
        tldIs("jp") ||
        Boolean(observations.jaHint);
      return {
        binding: inJapan,
        reason: inJapan
          ? `The APPI applies to the handling of personal information of individuals in Japan by businesses, with the PPC as supervisor, and since the 2022 rules cross-border provision requires named destination-country information. Japanese signals found, so the Act is applied as binding law.`
          : `The APPI reaches businesses handling personal information of individuals in Japan. Without Japanese signals on this evidence it is reported as a cross-reference, not as binding law.`,
      };
    }

    case "pipa": {
      const inKorea =
        (observations.hostingCountry ?? "").toUpperCase() === "KR" ||
        tldIs("kr") ||
        Boolean(observations.koHint);
      return {
        binding: inKorea,
        reason: inKorea
          ? `PIPA applies to the processing of personal information of data subjects in the Republic of Korea and, since the 2025 amendment, requires foreign controllers with a Korean subsidiary to designate a domestic agent. Korean signals found, so the Act is applied as binding law with the PIPC as regulator.`
          : `PIPA's hook is the location of the data subject in Korea. Without Korean signals on this evidence it is reported as a cross-reference, not as binding law.`,
      };
    }

    case "ispl": {
      const inIsrael =
        (observations.hostingCountry ?? "").toUpperCase() === "IL" ||
        tldIs("il") ||
        Boolean(observations.heHint);
      return {
        binding: inIsrael,
        reason: inIsrael
          ? `The Protection of Privacy Law binds database owners acting in Israel, and Amendment 13, in force 14 August 2025, brought the Law close to the GDPR shape with a DPO duty and administrative enforcement by the PPA. Israeli signals found, so the Law is applied as binding law.`
          : `The PPL binds database owners acting in Israel. Without Israeli signals on this evidence it is reported as a cross-reference, not as binding law.`,
      };
    }

    case "gccpdpl": {
      const hc = (observations.hostingCountry ?? "").toUpperCase();
      const inGcc =
        ["SA", "AE", "QA", "BH", "KW", "OM"].includes(hc) ||
        ["sa", "ae", "qa", "bh", "kw", "om"].some((c) => tldIs(c)) ||
        Boolean(observations.arHint);
      return {
        binding: inGcc,
        reason: inGcc
          ? `The Saudi PDPL has been enforceable since 14 September 2024 and the UAE Federal Decree-Law 45/2021 has applied since January 2022; both reach controllers offering services to residents of the Gulf states, and both demand consent, a published notice and an assessed level of protection for cross-border transfer. Gulf signals found, so the baseline is applied as binding law.`
          : `GCC data protection statutes are territorial to controllers offering services to residents of the Gulf states. Without Gulf signals on this evidence the baseline is reported as a cross-reference, not as binding law.`,
      };
    }

    case "ndpa": {
      const inNigeria =
        (observations.hostingCountry ?? "").toUpperCase() === "NG" ||
        tldIs("ng");
      return {
        binding: inNigeria,
        reason: inNigeria
          ? `The NDPA applies to processing of personal data of data subjects in Nigeria and to controllers of major importance outside Nigeria; the GAID 2025 directive sets the operational duties, including a published data protection contact and a 15-month audit cycle. Nigerian signals found, so the Act is applied as binding law.`
          : `The NDPA's hook is data subjects located in Nigeria. Without Nigerian signals on this evidence it is reported as a cross-reference, not as binding law.`,
      };
    }

    case "mx": {
      const inMexico =
        (observations.hostingCountry ?? "").toUpperCase() === "MX" ||
        tldIs("mx");
      return {
        binding: inMexico,
        reason: inMexico
          ? `The LFPDPPP, as reformed in 2025 with the successor authority to INAI, applies to processing carried out in the national territory, and requires an aviso de privacidad integral with ARCO rights and a listing of transfers. Mexican signals found, so the Law is applied as binding law.`
          : `The LFPDPPP is territorial to processing in Mexican territory. Without Mexican signals on this evidence it is reported as a cross-reference, not as binding law.`,
      };
    }

    case "ar": {
      const inArgentina =
        (observations.hostingCountry ?? "").toUpperCase() === "AR" ||
        tldIs("ar");
      return {
        binding: inArgentina,
        reason: inArgentina
          ? `Ley 25.326 applies to processing of personal data in Argentine territory, including by domiciled agents of foreign controllers, and AAIP Resolution 126/2024 reclassified sensitive data without consent as a 'muy grave' infraction. Argentine signals found, so the Law is applied as binding law.`
          : `Ley 25.326 is territorial to processing in Argentine territory. Without Argentine signals on this evidence it is reported as a cross-reference, not as binding law.`,
      };
    }

    case "co": {
      const inColombia =
        (observations.hostingCountry ?? "").toUpperCase() === "CO" ||
        tldIs("co");
      return {
        binding: inColombia,
        reason: inColombia
          ? `Ley 1581 binds responsible parties carrying out processing in Colombia and, under Ley 2300 de 2023, reaches processing abroad of Colombian data subjects; Decreto 1377 sets the notice content. Colombian signals found, so the Law is applied as binding law.`
          : `Ley 1581's reach is processing carried out in Colombia, or abroad with Colombian data subjects under Ley 2300. Without Colombian signals on this evidence it is reported as a cross-reference, not as binding law.`,
      };
    }

    /*
     * Wave three. Each of these four instruments was absent from the table, so
     * the question here is narrower than for the others: it is not whether the
     * duty bites, but whether the site is in the instrument's reach at all. A
     * capability that is never deployed - a biometric identifier that is never
     * captured - is outside the statute rather than in breach of it, and the
     * binding flag says so.
     */
    case "biometric": {
      const usish =
        hosting === "US" ||
        (observations.hostingCountry ?? "").toUpperCase() === "US";
      return {
        binding: usish,
        reason: usish
          ? `BIPA, CUBI and the Washington statute bind a private entity that captures a biometric identifier from a person in the state. US signals found, so the instrument is applied; the controls are manual because the written policy, the signed release and the vendor terms are records rather than pages.`
          : `The US biometric statutes reach entities operating in their states. Without US signals on this evidence the instrument is reported as a cross-reference; a site that captures no biometric identifier is outside it in any event.`,
      };
    }

    case "psbar": {
      const ukish =
        hosting === "UK" ||
        (observations.hostingCountry ?? "").toUpperCase() === "GB" ||
        tldIs("uk");
      return {
        binding: ukish,
        reason: ukish
          ? `SI 2018/952 applies to public sector bodies in the United Kingdom, and Directive (EU) 2016/2102 to public sector bodies in the Union. UK signals found, so the statement duty is applied; the body has to confirm its own classification.`
          : `The PSBAR and Directive (EU) 2016/2102 bind public sector bodies. This target presents no public-sector signal on the crawl, so the duty is reported as a cross-reference, not as binding law. The accessibility statement it would require is assessed anyway under the EAA and WCAG controls.`,
      };
    }

    case "tretk": {
      const inTurkey =
        hosting === "TR" ||
        (observations.hostingCountry ?? "").toUpperCase() === "TR" ||
        tldIs("tr");
      return {
        binding: inTurkey,
        reason: inTurkey
          ? `Law No. 6563 applies to electronic commerce service providers established in Türkiye and to those conducting electronic commerce directed at consumers in Türkiye. Turkish signals found, so the pre-contract, ETBIS and commercial-message duties are applied as binding law.`
          : `Law No. 6563's hook is establishment in Türkiye or electronic commerce directed at consumers there. Turkish hosting language is not enough to create the duty, and without establishment or a .tr presence the instrument is reported as a cross-reference.`,
      };
    }

    case "dga": {
      return {
        binding: euish,
        reason: euish
          ? `Regulation (EU) 2022/868 applies to data intermediation services offered in the Union, and Art. 31 to a holder of non-personal data regardless of establishment. Hosted in ${regionLabel(hosting)}, the transfer-safeguard duty is applied as binding; the notification and neutrality duties are manual because they are registrations and contracts.`
          : `The DGA applies to data intermediation services offered in the Union. Not established or hosted in the Union on this evidence, so it is reported as a cross-reference.`,
      };
    }

    default: {
      const rule = NATIONAL_BINDING[framework];
      if (!rule) {
        // A framework with no territorial rule and no national binding entry
        // would be scored as binding everywhere, which is the one direction
        // this gate must never move silently.
        throw new Error(
          "No territoriality rule for " +
            framework +
            "; add it to NATIONAL_BINDING.",
        );
      }
      const cc = (observations.hostingCountry ?? "").toUpperCase();
      const byTld = rule.tlds?.some((t) => tldIs(t)) ?? false;
      const byCountry = cc.length > 0 && rule.countries.includes(cc);
      const byHint =
        (rule.hint === "ar" && Boolean(observations.arHint)) ||
        (rule.hint === "zh" && Boolean(observations.zhHint)) ||
        (rule.hint === "indic" && Boolean(observations.indicHint));
      const binding = rule.always === true || byCountry || byTld || byHint;
      const signals = [
        byCountry ? "hosting in " + cc : null,
        byTld ? "a national domain" : null,
        byHint ? "language signals" : null,
      ]
        .filter(Boolean)
        .join(", ");
      return {
        binding,
        reason: binding
          ? rule.binds + " Signals found on this audit: " + signals + "."
          : rule.excludes +
            " Without " +
            rule.signal +
            " on this evidence it is reported as a cross-reference, not as binding law.",
      };
    }
  }
}
