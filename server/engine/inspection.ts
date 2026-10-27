/**
 * The third layer of the audit: promises, collection, and transport.
 *
 * The layers above answer three separate questions. The crawl says what the
 * site served; the consent probe says what ran with no interaction; the
 * transparency check says which disclosures the notice contains. None of them
 * puts the notice beside the behaviour it describes, and that comparison is
 * where a privacy audit earns its fee: a notice that says "we do not share
 * data with third parties" while the page calls nine advertising endpoints is
 * not a documentation gap, it is a misrepresentation, and only the pair of
 * measurements can show it.
 *
 * The same holds for the two smaller layers here. A form is where a site asks
 * for data in its own words — field names, input types, a destination — and
 * the audit already holds the rendered document that contains it. A TLS
 * handshake says which certificate the origin actually serves, which is a fact
 * about the deployment rather than a claim about it.
 *
 * Everything in this module runs on artefacts the audit already has, plus one
 * socket. No second crawl, no form submission, no typing. Depth that doubles
 * the runtime is depth nobody schedules.
 */
import * as tls from "node:tls";
import type {
  ClaimCheck,
  CspDefect,
  CspPosture,
  ConsentObservation,
  DeepInspection,
  FieldClass,
  FormFact,
  FormFieldFact,
  IntegrityPosture,
  ObservedCookie,
  Severity,
  Tracker,
} from "../types.js";
import type { PageArtifact } from "./crawler.js";
import { checkCookieTable } from "./cookieTable.js";
import { parseSetCookie } from "./trackers.js";

/**
 * Non-essential purposes, in the sense ePrivacy uses: storage or access that
 * is not strictly necessary to deliver what the visitor asked for.
 *
 * `unknown` is deliberately absent. A cookie the audit cannot classify is not
 * evidence that it is tracking, and counting it as such would make the
 * "essential cookies only" check fail on a session cookie with an unfamiliar
 * name.
 */
const NON_ESSENTIAL: ReadonlySet<string> = new Set([
  "analytics",
  "advertising",
  "session-replay",
  "heatmap",
  "social-pixel",
]);

/**
 * Purposes that put data in front of an advertising or social network. These
 * are the ones a "we do not sell or share" sentence is about, as distinct from
 * a font CDN, which also sees an IP address but is not what the sentence
 * promises.
 */
const MARKETING: ReadonlySet<string> = new Set(["advertising", "social-pixel"]);

/** URL or heading fragments that identify a privacy or cookie notice. */
const NOTICE_URL =
  /privacy|gizlilik|datenschutz|confidentialit|çerez|cookie|kvkk|aydınlatma|legal|terms|agb/i;

interface ClaimFacts {
  trackers: Tracker[];
  cookies: ObservedCookie[];
  consent: ConsentObservation;
}

interface ClaimDefinition {
  id: string;
  /** The sentence pattern. Narrow on purpose: a claim the audit cannot quote
   *  precisely is a claim it should not assess. */
  pattern: RegExp;
  severity: Severity;
  assess: (facts: ClaimFacts) => {
    status: ClaimCheck["status"];
    measured: string;
  };
}

function listNames(trackers: Tracker[], limit = 4): string {
  return trackers
    .slice(0, limit)
    .map((tracker) => tracker.name)
    .join(", ");
}

/**
 * The claims this audit knows how to check.
 *
 * Each entry is a sentence pattern plus the measurement that can contradict
 * it. The list is short on purpose: every claim added has to be testable
 * against a fact the audit actually observes, or the report ends up disputing
 * sentences with opinions. Wording that merely repeats a legal standard
 * ("we process lawfully") is not here, because no crawl can falsify it.
 */
const CLAIMS: ClaimDefinition[] = [
  {
    id: "no-sale-share",
    pattern:
      /\b(?:do(?:es)? not|don[’']t|doesn[’']t|never)\s+(?:sell|share|rent|trade)\b[^.]{0,80}\b(?:personal|your|data|information)\b/i,
    severity: "high",
    assess: ({ trackers }) => {
      const marketing = trackers.filter((t) => MARKETING.has(t.purpose));
      return {
        status: marketing.length
          ? "contradicted"
          : trackers.length
            ? "unclear"
            : "consistent",
        measured: marketing.length
          ? `${marketing.length} advertising or social-pixel endpoint(s) were requested: ${listNames(marketing)}.`
          : trackers.length
            ? `${trackers.length} third-party endpoint(s) were requested, none of them advertising or social: ${listNames(trackers)}. Sharing of personal data cannot be ruled out from this alone.`
            : "No third-party endpoint was requested by the pages read.",
      };
    },
  },
  {
    id: "no-third-party-sharing",
    pattern:
      /\b(?:do(?:es)? not|don[’']t|doesn[’']t|never)\s+(?:share|disclose|transfer)\b[^.]{0,50}\b(?:third[\s-]?part|advertis|partner|affiliate)/i,
    severity: "high",
    assess: ({ trackers }) => {
      const nonEssential = trackers.filter((t) => NON_ESSENTIAL.has(t.purpose));
      return {
        status: nonEssential.length
          ? "contradicted"
          : trackers.length
            ? "unclear"
            : "consistent",
        measured: nonEssential.length
          ? `${nonEssential.length} non-essential third-party endpoint(s) were requested: ${listNames(nonEssential)}. Each one receives the visitor's IP address and referrer before any consent record exists.`
          : trackers.length
            ? `Only ${trackers.length} third-party request(s) were seen, all functional or CDN: ${listNames(trackers)}.`
            : "No third-party endpoint was requested by the pages read.",
      };
    },
  },
  {
    id: "essential-cookies-only",
    pattern:
      /\b(?:only|solely|exclusively)\s+(?:use\s+)?(?:strictly\s+)?(?:necessary|essential)\s+(?:cookies|storage)|\bno\s+(?:non[\s-]?essential|tracking|analytics|advertising)\s+cookies\b/i,
    severity: "high",
    assess: ({ trackers, cookies }) => {
      const trackingCookies = cookies.filter((c) =>
        NON_ESSENTIAL.has(c.purposeHint),
      );
      const nonEssential = trackers.filter((t) => NON_ESSENTIAL.has(t.purpose));
      return {
        status:
          trackingCookies.length || nonEssential.length
            ? "contradicted"
            : "consistent",
        measured: trackingCookies.length
          ? `${trackingCookies.length} non-essential cookie(s) were observed (${trackingCookies
              .slice(0, 4)
              .map((c) => c.name)
              .join(
                ", ",
              )}) and ${nonEssential.length} non-essential endpoint(s).`
          : `${nonEssential.length} non-essential third-party endpoint(s) were requested even though no non-essential cookie was observed.`,
      };
    },
  },
  {
    id: "no-analytics",
    pattern:
      /\b(?:do(?:es)? not|don[’']t|doesn[’']t|never)\s+(?:use|deploy|run|include)\s+(?:any\s+)?(?:analytics|tracking|trackers|ad\s+tracking)|\bno\s+(?:analytics|tracking)\s+(?:cookies|tools|scripts|pixels)\b/i,
    severity: "medium",
    assess: ({ trackers }) => {
      const analytics = trackers.filter((t) => t.purpose === "analytics");
      return {
        status: analytics.length ? "contradicted" : "consistent",
        measured: analytics.length
          ? `${analytics.length} analytics endpoint(s) were requested: ${listNames(analytics)}.`
          : "No analytics endpoint was requested by the pages read.",
      };
    },
  },
  {
    id: "no-advertising",
    pattern:
      /\b(?:do(?:es)? not|don[’']t|doesn[’']t|never)\s+(?:show|serve|display|use|run)\b[^.]{0,40}\b(?:ads?|advertising|ad tech|targeted ads?)\b|\bno\s+(?:third[\s-]?party\s+)?advertising\b/i,
    severity: "high",
    assess: ({ trackers }) => {
      const ads = trackers.filter((t) => MARKETING.has(t.purpose));
      return {
        status: ads.length ? "contradicted" : "consistent",
        measured: ads.length
          ? `${ads.length} advertising or social-pixel endpoint(s) were requested: ${listNames(ads)}.`
          : "No advertising or social-pixel endpoint was requested by the pages read.",
      };
    },
  },
  {
    id: "no-cross-site-tracking",
    pattern:
      /\b(?:do(?:es)? not|don[’']t|doesn[’']t|never)\s+track\b[^.]{0,60}\b(?:across|on other)\s+(?:sites|websites)|\bno\s+cross[\s-]?site\s+tracking\b/i,
    severity: "high",
    assess: ({ trackers }) => {
      const marketing = trackers.filter((t) => MARKETING.has(t.purpose));
      return {
        status: marketing.length ? "contradicted" : "consistent",
        measured: marketing.length
          ? `${marketing.length} endpoint(s) whose purpose is cross-site profiling were requested: ${listNames(marketing)}. These set or read identifiers on the visitor's device from a third-party origin.`
          : "No advertising or social-pixel endpoint was requested by the pages read.",
      };
    },
  },
  {
    id: "no-outside-transfer",
    pattern:
      /\b(?:do(?:es)? not|don[’']t|doesn[’']t|never)\s+(?:transfer|send|disclose)\b[^.]{0,80}\b(?:outside|third\s+countr|abroad)|\bwithin\s+the\s+(?:eu|eea|european\s+union)\b[^.]{0,40}\b(?:only|stays?|remains?)\b/i,
    severity: "medium",
    assess: ({ trackers }) => {
      const transfers = trackers.filter((t) => t.transfersOutsideEu);
      return {
        status: transfers.length ? "contradicted" : "consistent",
        measured: transfers.length
          ? `${transfers.length} endpoint(s) belong to vendors established outside the EU/EEA: ${transfers
              .slice(0, 4)
              .map((t) => `${t.name} (${t.countryHint ?? "unknown"})`)
              .join(", ")}.`
          : "No third-party vendor with a known non-EU establishment was requested.",
      };
    },
  },
  {
    id: "no-session-recording",
    pattern:
      /\b(?:do(?:es)? not|don[’']t|doesn[’']t|never)\s+(?:record|replay|store|capture)\b[^.]{0,60}\b(?:sessions?|mouse|keystrokes?|screen)\b|\bno\s+session\s+(?:recording|replay)\b/i,
    severity: "high",
    assess: ({ trackers }) => {
      const replay = trackers.filter((t) => t.purpose === "session-replay");
      return {
        status: replay.length ? "contradicted" : "consistent",
        measured: replay.length
          ? `${replay.length} session-replay or heatmap vendor(s) were requested: ${listNames(replay)}. These observe interactions, and the audit cannot see whether recording starts before consent.`
          : "No session-replay or heatmap vendor was requested by the pages read.",
      };
    },
  },
  {
    id: "consent-before-storage",
    pattern:
      /\b(?:before|prior to|until)\b[^.]{0,70}\b(?:consent|opt[\s-]?in)\b[^.]{0,60}\b(?:cookies?|tracking|storage|scripts?|pixels?|tags?)\b|\bno\s+(?:cookies?|tracking)\b[^.]{0,40}\b(?:before|without)\s+(?:consent|permission)/i,
    severity: "high",
    assess: ({ trackers, consent }) => {
      const preConsent =
        consent.timing?.firedBeforeConsent ?? consent.preConsentTrackers;
      const measuredBefore = consent.timing?.ran
        ? "measured in a browser with no interaction"
        : "read from the first response";
      return {
        status: preConsent.length
          ? "contradicted"
          : consent.timing?.ran
            ? "consistent"
            : "unclear",
        measured: preConsent.length
          ? `${preConsent.length} non-essential request(s) fired before any consent interaction (${measuredBefore}): ${preConsent.slice(0, 4).join(", ")}.`
          : consent.timing?.ran
            ? "No non-essential request fired on the untouched first visit."
            : `${trackers.length} third-party endpoint(s) were traced, but no browser probe ran, so the ordering against consent was not measured.`,
      };
    },
  },
  {
    id: "withdraw-anytime",
    pattern:
      /\bwithdraw\b[^.]{0,70}\b(?:any\s?time|at any time|jederzeit|her\s?zaman|à tout moment)\b/i,
    severity: "medium",
    assess: ({ consent }) => ({
      status: consent.withdrawalMechanism ? "consistent" : "unclear",
      measured: consent.withdrawalMechanism
        ? "A withdrawal route (a persistent control or a settings link) was found on the rendered page."
        : "No persistent withdrawal control was found once the banner was dismissed. A route that runs by email or from an account page is outside this observation, so the promise is not called false.",
    }),
  },
  {
    id: "gpc-honoured",
    // A promise, not a mention. "You can use a browser with GPC" describes a
    // route the reader already has; it says nothing about what the site does
    // with the signal, and quoting it as a commitment would invent one.
    pattern:
      /\b(?:we|our|we will|we do)\b[^.]{0,60}\b(?:honou?r|respect|recogni[sz]e|treat)\b[^.]{0,80}\b(?:global\s+privacy\s+control|gpc|opt-out\s+preference\s+signal)\b/i,
    severity: "medium",
    assess: ({ consent }) => ({
      status: consent.gpcSupported ? "consistent" : "unclear",
      measured: consent.gpcSupported
        ? "A Global Privacy Control acknowledgement was detected."
        : "The audit found no acknowledgement of the signal. That is not proof the site ignores it: honouring GPC server-side leaves no trace in the served page.",
    }),
  },
  {
    id: "no-cookies",
    pattern:
      /\b(?:do(?:es)? not|don[’']t|doesn[’']t|never)\s+use\s+cookies|\bthis\s+(?:site|website)\s+(?:does not|doesn[’']t)\s+use\s+cookies|\bno\s+cookies\s+(?:are\s+)?used\b/i,
    severity: "high",
    assess: ({ cookies }) => ({
      status: cookies.length ? "contradicted" : "consistent",
      measured: cookies.length
        ? `${cookies.length} cookie(s) were set by the responses read: ${cookies
            .slice(0, 6)
            .map((c) => c.name)
            .join(", ")}.`
        : "No Set-Cookie header was present on the responses read.",
    }),
  },
];

/**
 * A quote window around the matched clause.
 *
 * The unit of matching is the sentence, and a sentence is not always a unit of
 * meaning: a notice can put six disclosures in one run-on paragraph. Printing
 * from the sentence's first character produced quotes that began three lines
 * before the promise, which reads as a different claim. The window keeps the
 * promise in the middle, with an ellipsis wherever text was cut.
 */
function quoteAround(text: string, at: number, length: number): string {
  const start = Math.max(0, at - 140);
  const end = Math.min(text.length, at + length + 160);
  let core = text.slice(start, end).trim();
  // A window starts and ends mid-word more often than not, and half a word at
  // either edge reads as a typo in a quote that is otherwise verbatim.
  if (start > 0) core = core.replace(/^\S+\s+/, "");
  if (end < text.length) core = core.replace(/\s+\S+$/, "");
  return `${start > 0 ? "…" : ""}${core}${end < text.length ? "…" : ""}`;
}

/** Normalise a body's text, without the parts a reader never sees. */
function readableText(page: PageArtifact): string {
  if (!page.$) return page.body.replace(/<[^>]+>/g, " ");
  const body = page.$("body").clone();
  body.find("script, style, noscript, template").remove();
  return body.text();
}

interface Sentence {
  text: string;
  url: string;
}

/**
 * The notice's sentences, with the page each came from.
 *
 * Sentence boundaries are approximated with punctuation followed by
 * whitespace. That is wrong for abbreviations and numbers, and the cost of
 * being wrong is a quote that starts mid-sentence — which a reader can see,
 * because the quote is printed verbatim. It is not a reason to avoid quoting.
 */
function noticeSentences(pages: PageArtifact[]): Sentence[] {
  const out: Sentence[] = [];
  for (const page of pages) {
    const isNotice =
      NOTICE_URL.test(page.url) ||
      NOTICE_URL.test(page.title ?? "") ||
      /privacy policy|gizlilik|datenschutz|politique de confidentialité/i.test(
        page.body.slice(0, 2000),
      );
    if (!isNotice) continue;
    const text = readableText(page).replace(/\s+/g, " ").trim();
    // Long enough to hold a sentence, short enough to be a notice stub rather
    // than a policy. The sentence filter below drops navigation fragments; this
    // gate only keeps the parser off pages that hold no prose at all.
    if (text.length < 40) continue;
    for (const piece of text.split(/(?<=[.!?])\s+/)) {
      const sentence = piece.trim();
      if (sentence.length < 20 || sentence.length > 420) continue;
      out.push({ text: sentence, url: page.url });
      if (out.length >= 600) return out;
    }
  }
  return out;
}

/**
 * Hold each claim the notice made against what the audit measured.
 *
 * One claim per sentence: a sentence that says the company does not sell data
 * and does not share it with partners is one promise, and quoting it twice
 * under two identifiers would inflate the contradiction count without adding
 * a fact.
 */
export function assessClaims(
  pages: PageArtifact[],
  facts: ClaimFacts,
): ClaimCheck[] {
  const sentences = noticeSentences(pages);
  const used = new Set<string>();
  const checks: ClaimCheck[] = [];

  for (const definition of CLAIMS) {
    const hit = sentences.find((sentence) => {
      if (used.has(sentence.text)) return false;
      const match = definition.pattern.exec(sentence.text);
      if (!match) return false;
      const at = match.index;
      // "Do not sell or share my information" is a link label — the control the
      // notice offers — not a statement about what the company does. First
      // person is the tell: a promise is written about "your" data, a control
      // is written about "my" data.
      if (
        definition.id === "no-sale-share" &&
        /(?:sell|share|rent|trade)\s+(?:my|me)\b/i.test(sentence.text)
      )
        return false;
      // A negative verb introduced by a contrast is usually the exception to
      // the sentence's own statement: "We share this with Adjust, but we do not
      // share your IP address" is a disclosure, not a promise, and quoting it
      // as one would misrepresent the notice. The measurement column would
      // still say "unclear", which reads as a doubt the text does not contain.
      if (
        /(?:\bbut\b|\bhowever\b|\balthough\b|\bexcept\b)/i.test(
          sentence.text.slice(0, at),
        )
      )
        return false;
      // A claim scoped to a subgroup is true for that subgroup and silent about
      // the rest: "we do not disclose data to advertising partners for users
      // under 18" promises nothing about adult users, so holding it against a
      // site-wide measurement would manufacture a contradiction.
      if (
        /\b(?:under\s+(?:the\s+)?age|children|minors?|applicants?|candidates?|recruit(?:ment|ing)?|job\s+applicants?|employees?|careers?|iş\s+başvuru|adaylar?|bewerber|mitarbeiter|candidats?|salari[eé]s?|if\s+you|where\s+(?:required|applicable|permitted)|in\s+some|for\s+(?:users|customers)\s+(?:in|under)|depending\s+on|unless|only\s+(?:for|if|when))\b/i.test(
          sentence.text,
        )
      )
        return false;
      return true;
    });
    if (!hit) continue;
    used.add(hit.text);
    const located = definition.pattern.exec(hit.text);
    const { status, measured } = definition.assess(facts);
    checks.push({
      id: definition.id,
      // A window around the matched verb, not the sentence's first character.
      // Notices are written in long run-on lists, and a quote that begins four
      // hundred characters before the promise reads as a different claim.
      claim: quoteAround(
        hit.text,
        located?.index ?? 0,
        located?.[0].length ?? 0,
      ),
      sourceUrl: hit.url,
      measured,
      status,
      severity: definition.severity,
    });
  }

  // Contradictions first: a reader scanning the chapter is looking for the
  // places where the two halves disagree, not for a list in definition order.
  const order: Record<ClaimCheck["status"], number> = {
    contradicted: 0,
    unclear: 1,
    consistent: 2,
  };
  return checks.sort((a, b) => order[a.status] - order[b.status]);
}

/** Parse a CSP value into directive -> sources, preserving token case. */
function parseDirectives(value: string): {
  directives: Record<string, string[]>;
  duplicates: string[];
} {
  const directives: Record<string, string[]> = {};
  const duplicates: string[] = [];
  for (const part of value.split(";")) {
    const tokens = part.trim().split(/\s+/).filter(Boolean);
    if (!tokens.length) continue;
    const name = (tokens.shift() as string).toLowerCase();
    // The browser takes the first occurrence and ignores the rest, so a repeat
    // is not a merge: the second directive is dead text that reads as policy.
    if (directives[name]) {
      duplicates.push(name);
      continue;
    }
    directives[name] = tokens;
  }
  return { directives, duplicates };
}

/**
 * Grade a Content-Security-Policy by what it would actually block.
 *
 * The weights are not a standard — no standard grades a policy — and the
 * report says so by printing the defects beside the letter. What the number is
 * for is comparability: the same site before and after a change, or two sites
 * against each other, with the named defects carrying the explanation.
 */
export function gradeCsp(
  enforcedValue: string | null,
  reportOnlyValue: string | null,
  frameOptionsPresent: boolean,
): CspPosture {
  const enforced = enforcedValue?.trim() || null;
  const reportOnly = Boolean(reportOnlyValue?.trim());
  const defects: CspDefect[] = [];

  if (!enforced && !reportOnly) {
    return {
      present: false,
      enforced: false,
      reportOnly: false,
      grade: "F",
      score: 0,
      directives: [],
      defects: [
        {
          directive: "policy",
          issue:
            "No Content-Security-Policy. Any injected script the markup allows will execute.",
          severity: "high",
        },
      ],
      nonceOrHash: false,
      strictDynamic: false,
    };
  }

  const { directives, duplicates } = parseDirectives(
    enforced ?? reportOnlyValue ?? "",
  );
  const script = directives["script-src"] ?? directives["default-src"] ?? [];
  const lower = script.map((source) => source.toLowerCase());
  const nonceOrHash = /'nonce-|'sha(?:256|384|512)-/i.test(script.join(" "));
  const strictDynamic = lower.includes("'strict-dynamic'");

  if (!enforced) {
    defects.push({
      directive: "policy",
      issue:
        "The only policy is Content-Security-Policy-Report-Only, which reports violations and blocks nothing.",
      severity: "high",
    });
  }
  if (!script.length) {
    defects.push({
      directive: "script-src",
      issue:
        "Neither script-src nor default-src is declared, so scripts are unrestricted.",
      severity: "high",
    });
  }
  if (lower.includes("'unsafe-inline'") && !nonceOrHash && !strictDynamic) {
    defects.push({
      directive: "script-src",
      issue:
        "'unsafe-inline' without a nonce, hash or strict-dynamic: the directive permits exactly the injected inline script a policy exists to stop.",
      severity: "high",
    });
  }
  if (lower.includes("'unsafe-eval'")) {
    defects.push({
      directive: "script-src",
      issue: "'unsafe-eval' permits string-to-code execution.",
      severity: "medium",
    });
  }
  for (const wildcard of ["*", "https:", "http:", "data:"]) {
    if (lower.includes(wildcard)) {
      defects.push({
        directive: "script-src",
        issue: `The wildcard source ${wildcard} permits scripts from any origin it covers.`,
        severity: wildcard === "http:" ? "high" : "medium",
      });
    }
  }
  for (const duplicate of [...new Set(duplicates)])
    defects.push({
      directive: duplicate,
      issue: `${duplicate} is declared more than once; every occurrence after the first is ignored.`,
      severity: "low",
    });
  if (!directives["object-src"]) {
    defects.push({
      directive: "object-src",
      issue:
        "object-src is not declared and does not fall back to 'none', so plugin content is permitted.",
      severity: "medium",
    });
  } else if (!directives["object-src"]?.some((s) => s === "'none'")) {
    defects.push({
      directive: "object-src",
      issue: "object-src is declared but is not 'none'.",
      severity: "low",
    });
  }
  if (!directives["base-uri"]) {
    defects.push({
      directive: "base-uri",
      issue:
        "base-uri is not declared, so a <base> tag can rewrite every relative URL on the page.",
      severity: "low",
    });
  }
  if (!directives["frame-ancestors"] && !frameOptionsPresent) {
    defects.push({
      directive: "frame-ancestors",
      issue:
        "Neither frame-ancestors nor X-Frame-Options is set, so the page can be framed by any origin.",
      severity: "medium",
    });
  }
  if (!directives["form-action"]) {
    defects.push({
      directive: "form-action",
      issue:
        "form-action is not declared, so a form can be rewritten to submit to another origin.",
      severity: "low",
    });
  }
  if (!directives["upgrade-insecure-requests"]) {
    defects.push({
      directive: "upgrade-insecure-requests",
      issue:
        "upgrade-insecure-requests is absent, so a plain-HTTP subresource stays plain HTTP.",
      severity: "low",
    });
  }
  for (const [directive, sources] of Object.entries(directives)) {
    if (sources.some((source) => source.toLowerCase().startsWith("http://"))) {
      defects.push({
        directive,
        issue: `${directive} allows a plain-HTTP origin.`,
        severity: "medium",
      });
    }
  }
  if (/"?"?'self'\s+'self'/.test(enforced ?? "")) {
    defects.push({
      directive: "policy",
      issue: "A source list repeats 'self'.",
      severity: "low",
    });
  }

  const weight: Record<Severity, number> = {
    critical: 25,
    high: 18,
    medium: 8,
    low: 3,
    info: 0,
  };
  const penalty = defects.reduce(
    (sum, defect) => sum + weight[defect.severity],
    0,
  );
  const score = Math.max(0, Math.min(100, 100 - penalty));
  const grade: CspPosture["grade"] =
    !enforced || !script.length
      ? "F"
      : score >= 90
        ? "A"
        : score >= 75
          ? "B"
          : score >= 60
            ? "C"
            : score >= 40
              ? "D"
              : "F";

  return {
    present: true,
    enforced: Boolean(enforced),
    reportOnly,
    grade,
    score,
    directives: Object.keys(directives).sort(),
    defects,
    nonceOrHash,
    strictDynamic,
  };
}

/**
 * Where a field's answer would go: the classifications a privacy notice is
 * expected to describe, derived from the input's own type and name.
 *
 * The name is matched in several languages because the sites audited are not
 * all in English, and a form that asks for `soyad` collects the same data as
 * one that asks for `lastname`.
 */
export function classifyField(
  type: string,
  name: string,
  autocomplete: string | null,
): FieldClass {
  const t = type.toLowerCase();
  const n = name.toLowerCase();
  const a = (autocomplete ?? "").toLowerCase();
  if (t === "hidden") return "hidden";
  if (t === "password") return "credential";
  if (
    a.startsWith("cc-") ||
    /\b(card|creditcard|cc[-_]?num|cvv|cvc|iban|bic)\b/.test(n)
  )
    return "payment";
  if (
    /\b(ssn|social.?security|tckn|tc.?kimlik|national.?id|passport|tax.?id|vat)\b/.test(
      n,
    )
  )
    return "government-id";
  if (/\b(health|medical|symptom|diagnos|allerg|insurance)\b/.test(n))
    return "health";
  if (t === "date" || /\b(birth|dob|geburts|doğum|naissance)\b/.test(n))
    return "birthdate";
  if (
    /\b(email|e-mail|mail|phone|tel|mobile|gsm|telefon)\b/.test(n) ||
    t === "email" ||
    t === "tel"
  )
    return "contact";
  if (
    /\b(address|street|city|town|postal|zip|country|adres|şehir|stadt|ville)\b/.test(
      n,
    ) ||
    a.startsWith("address")
  )
    return "address";
  if (
    /\b(first.?name|last.?name|full.?name|surname|name|ad|soyad|vorname|nachname|nom|prenom)\b/.test(
      n,
    ) ||
    a === "name"
  )
    return "identity";
  if (t === "textarea") return "free-text";
  if (t === "checkbox" || t === "radio" || t === "select") return "choice";
  if (t === "file") return "other";
  return "other";
}

const SENSITIVE: ReadonlySet<FieldClass> = new Set([
  "identity",
  "contact",
  "credential",
  "payment",
  "government-id",
  "health",
  "birthdate",
  "address",
]);

const CAPTCHA_MARKERS: { pattern: RegExp; name: string }[] = [
  { pattern: /recaptcha|google\.com\/recaptcha/i, name: "Google reCAPTCHA" },
  { pattern: /hcaptcha/i, name: "hCaptcha" },
  {
    pattern: /turnstile|challenges\.cloudflare\.com/i,
    name: "Cloudflare Turnstile",
  },
  { pattern: /friendlycaptcha/i, name: "Friendly Captcha" },
  { pattern: /arkoselabs|funcaptcha/i, name: "Arkose Labs" },
];

/**
 * Every form the crawl read, with the fields it asks for and the origin it
 * would submit to.
 *
 * Bounded by the crawl, not by a separate fetch: a form on a page nobody
 * linked is a form a visitor does not meet either. The markup is read as
 * rendered, so a form a script injects is counted when the browser transport
 * read the page and absent when only the fetch transport did — the report's
 * transport column already tells a reader which pages had which.
 */
export function extractForms(
  pages: PageArtifact[],
  ownHostnames: Set<string>,
): FormFact[] {
  const forms: FormFact[] = [];
  const seen = new Set<string>();

  for (const page of pages) {
    if (!page.$) continue;
    const $ = page.$;
    let securePage: boolean;
    try {
      securePage = new URL(page.url).protocol === "https:";
    } catch {
      securePage = false;
    }

    $("form").each((_, element) => {
      const form = $(element);
      const rawAction = (form.attr("action") ?? "").trim();
      let action: string | null = null;
      try {
        action = rawAction ? new URL(rawAction, page.url).toString() : page.url;
      } catch {
        action = null;
      }
      let actionOrigin: string | null = null;
      let thirdParty = false;
      let secure: boolean | null = null;
      if (action) {
        try {
          const parsed = new URL(action);
          actionOrigin = parsed.origin;
          const host = parsed.hostname.toLowerCase();
          thirdParty = ![...ownHostnames].some(
            (own) => host === own || host.endsWith(`.${own}`),
          );
          secure = parsed.protocol === "https:";
        } catch {
          actionOrigin = null;
        }
      }

      const fields: FormFieldFact[] = [];
      form.find("input, select, textarea").each((__, control) => {
        const node = $(control);
        const tag = (control as { tagName?: string }).tagName?.toLowerCase();
        const type = (
          node.attr("type") ?? (tag === "input" ? "text" : (tag ?? "text"))
        ).toLowerCase();
        if (
          tag === "input" &&
          ["submit", "button", "reset", "image"].includes(type)
        )
          return;
        const name =
          node.attr("name") ??
          node.attr("id") ??
          node.attr("placeholder") ??
          "";
        if (!name && type !== "password") return;
        fields.push({
          name: name.slice(0, 80) || "(unnamed)",
          type,
          classification: classifyField(
            type,
            name,
            node.attr("autocomplete") ?? null,
          ),
          autocomplete: node.attr("autocomplete") ?? null,
          required: node.attr("required") !== undefined,
        });
      });

      const sensitive = [
        ...new Set(
          fields
            .map((field) => field.classification)
            .filter((cls) => SENSITIVE.has(cls)),
        ),
      ];
      const consentControl = fields.some((field) => {
        const name = field.name.toLowerCase();
        return (
          field.type === "checkbox" &&
          /consent|agree|privacy|terms|kvkk|aydınlat|datenschutz|accept|onay|rıza|einwillig|accepted/.test(
            name,
          )
        );
      });

      const markup = $.html(element).toLowerCase();
      const captcha =
        CAPTCHA_MARKERS.find((marker) => marker.pattern.test(markup))?.name ??
        null;

      const notes: string[] = [];
      if (thirdParty && actionOrigin)
        notes.push(
          `The form submits to ${actionOrigin}, an origin the audited site does not own.`,
        );
      if (secure === false)
        notes.push(
          "The action is plain HTTP: whatever is typed would travel unencrypted.",
        );
      if (
        fields.some((field) => field.classification === "credential") &&
        !securePage
      )
        notes.push("A password field sits on a page served over plain HTTP.");
      if (
        (sensitive.includes("contact") ||
          sensitive.includes("credential") ||
          sensitive.includes("government-id")) &&
        !consentControl
      )
        notes.push(
          "The form collects contact or identity data and contains no acknowledgement control.",
        );
      if (
        fields.some((field) => field.classification === "payment") &&
        thirdParty
      )
        notes.push(
          "Payment fields post to a third-party origin; the audit cannot see which processor receives them beyond the host name.",
        );

      const key = `${page.url}|${action ?? ""}|${fields
        .map((field) => `${field.name}:${field.type}`)
        .join(",")}`;
      if (seen.has(key)) return;
      seen.add(key);

      forms.push({
        pageUrl: page.url,
        action,
        actionOrigin,
        thirdParty,
        method: (form.attr("method") ?? "get").toUpperCase(),
        secure,
        fields: fields.slice(0, 60),
        sensitive,
        consentControl,
        captcha,
        notes,
      });
    });
  }

  // The form a reader came for first: one that asks for sensitive data, then
  // one that leaves the origin, then the search box. A list ordered by crawl
  // position buries the interesting row under twenty GET forms with one field.
  const ranked = forms.sort(
    (a, b) =>
      b.sensitive.length - a.sensitive.length ||
      Number(b.thirdParty) - Number(a.thirdParty) ||
      b.fields.length - a.fields.length ||
      a.pageUrl.localeCompare(b.pageUrl),
  );

  return ranked.slice(0, 40);
}

/** Integrity coverage and mixed content across the pages read. */
export function analyseSubresources(pages: PageArtifact[]): {
  integrity: IntegrityPosture;
  mixedContent: string[];
} {
  let externalScripts = 0;
  let scriptsWithSri = 0;
  let externalStyles = 0;
  let stylesWithSri = 0;
  const unprotected = new Map<string, string>();
  const mixed = new Set<string>();

  for (const page of pages) {
    if (!page.$) continue;
    const $ = page.$;
    let pageSecure = false;
    let pageHost = "";
    try {
      const parsed = new URL(page.url);
      pageSecure = parsed.protocol === "https:";
      pageHost = parsed.hostname.toLowerCase();
    } catch {
      continue;
    }

    const resolve = (raw: string): URL | null => {
      try {
        return new URL(raw, page.url);
      } catch {
        return null;
      }
    };

    $("script[src]").each((_, element) => {
      const node = $(element);
      const url = resolve(node.attr("src") ?? "");
      if (!url) return;
      const crossOrigin = url.hostname.toLowerCase() !== pageHost;
      if (!crossOrigin) return;
      externalScripts += 1;
      if (node.attr("integrity")) scriptsWithSri += 1;
      else unprotected.set(url.hostname, url.hostname);
      if (pageSecure && url.protocol === "http:") mixed.add(url.toString());
    });

    $('link[rel~="stylesheet"][href]').each((_, element) => {
      const node = $(element);
      const url = resolve(node.attr("href") ?? "");
      if (!url) return;
      if (url.hostname.toLowerCase() === pageHost) return;
      externalStyles += 1;
      if (node.attr("integrity")) stylesWithSri += 1;
      if (pageSecure && url.protocol === "http:") mixed.add(url.toString());
    });

    if (pageSecure) {
      $("iframe[src], img[src]").each((_, element) => {
        const url = resolve($(element).attr("src") ?? "");
        if (url && url.protocol === "http:") mixed.add(url.toString());
      });
    }
  }

  return {
    integrity: {
      externalScripts,
      scriptsWithSri,
      externalStyles,
      stylesWithSri,
      unprotectedHosts: [...new Set(unprotected.values())].slice(0, 12),
    },
    mixedContent: [...mixed].slice(0, 20),
  };
}

/**
 * Read the certificate the origin actually serves.
 *
 * The socket is opened with `rejectUnauthorized: false` on purpose: a
 * certificate that fails validation is the most interesting reading, and a
 * handshake refused by the client would report it as an error instead of
 * describing it. Nothing is sent — the handshake is the whole interaction —
 * and the connection is destroyed immediately after.
 */
export function readCertificate(
  hostname: string,
  port = 443,
  timeoutMs = 6000,
): Promise<{
  certificate: DeepInspection["certificate"];
  error: string | null;
}> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (value: {
      certificate: DeepInspection["certificate"];
      error: string | null;
    }) => {
      if (settled) return;
      settled = true;
      resolve(value);
    };
    let socket: tls.TLSSocket | null = null;
    try {
      socket = tls.connect(
        {
          host: hostname,
          port,
          servername: hostname,
          rejectUnauthorized: false,
          timeout: timeoutMs,
        },
        () => {
          try {
            const peer = socket?.getPeerCertificate(true);
            // Distinguished-name attributes arrive as string or string[]
            // depending on how many the certificate carries, and as undefined
            // when the attribute is absent. One reader, so the shape does not
            // leak into the observation.
            const name = (
              value: string | string[] | undefined,
            ): string | null =>
              typeof value === "string"
                ? value
                : Array.isArray(value)
                  ? (value[0] ?? null)
                  : null;
            // Walk to the top of the presented chain: the leaf's issuer is
            // usually an intermediate named for a year ("YR1"), which tells a
            // reader nothing. The root's name is the one a certificate
            // inventory is keyed on.
            let root = peer;
            for (let depth = 0; depth < 5; depth += 1) {
              const next = root?.issuerCertificate;
              if (!next || next === root) break;
              root = next;
            }
            const certificate =
              peer && Object.keys(peer).length
                ? {
                    issuer:
                      name(root?.subject?.CN) ??
                      name(peer.issuer?.CN) ??
                      name(peer.issuer?.O),
                    subject: name(peer.subject?.CN) ?? name(peer.subject?.O),
                    validFrom: peer.valid_from ?? null,
                    validTo: peer.valid_to ?? null,
                    daysRemaining: peer.valid_to
                      ? Math.round(
                          (Date.parse(peer.valid_to) - Date.now()) / 86_400_000,
                        )
                      : null,
                    protocol: socket?.getProtocol() ?? null,
                    cipher: socket?.getCipher()?.name ?? null,
                    altNames: peer.subjectaltname
                      ? peer.subjectaltname.split(",").length
                      : 0,
                    selfSigned:
                      Boolean(peer.issuer?.CN) &&
                      peer.issuer?.CN === peer.subject?.CN,
                  }
                : null;
            finish({
              certificate,
              error: certificate ? null : "the peer presented no certificate",
            });
          } catch (err) {
            finish({
              certificate: null,
              error: err instanceof Error ? err.message : String(err),
            });
          } finally {
            socket?.destroy();
          }
        },
      );
      socket.on("error", (err) => {
        finish({
          certificate: null,
          error: err instanceof Error ? err.message : String(err),
        });
        socket?.destroy();
      });
      socket.on("timeout", () => {
        finish({
          certificate: null,
          error: `the TLS handshake did not complete within ${timeoutMs}ms`,
        });
        socket?.destroy();
      });
    } catch (err) {
      finish({
        certificate: null,
        error: err instanceof Error ? err.message : String(err),
      });
      socket?.destroy();
    }
  });
}

export interface InspectionInput {
  target: URL;
  /** Pages the crawl read with their markup, entry included. */
  pages: PageArtifact[];
  /**
   * Legal pages fetched outside the crawl's page budget.
   *
   * The orchestrator reads the privacy and imprint pages separately so a
   * 25-page crawl does not spend its budget on documents every site links from
   * the footer. Those pages are exactly where the claims live, so the claim
   * comparison sees them even though the crawl proper does not.
   */
  legalPages: PageArtifact[];
  trackers: Tracker[];
  cookies: ObservedCookie[];
  consent: ConsentObservation;
  /** Whether the response set X-Frame-Options, which frame-ancestors can
   *  substitute for but not duplicate. */
  frameOptionsPresent: boolean;
}

export async function inspectDeep(
  input: InspectionInput,
): Promise<DeepInspection> {
  const entry =
    input.pages.find((page) => {
      try {
        return new URL(page.url).href === input.target.href;
      } catch {
        return false;
      }
    }) ?? input.pages[0];

  const headers = entry?.headers ?? {};
  const csp = gradeCsp(
    headers["content-security-policy"] ?? null,
    headers["content-security-policy-report-only"] ?? null,
    input.frameOptionsPresent,
  );
  const { integrity, mixedContent } = analyseSubresources(input.pages);
  const claims = assessClaims([...input.pages, ...input.legalPages], {
    trackers: input.trackers,
    cookies: input.cookies,
    consent: input.consent,
  });
  // Every host the crawl read counts as the site's own. A form on
  // blog.example.com that posts to blog.example.com is first-party even though
  // the audited entry was www.example.com, and calling that third-party would
  // inflate the finding the section exists to make.
  const ownHostnames = new Set<string>([input.target.hostname.toLowerCase()]);
  for (const page of input.pages) {
    try {
      ownHostnames.add(new URL(page.url).hostname.toLowerCase());
    } catch {
      /* an unparsable page URL adds no host */
    }
  }
  const forms = extractForms(input.pages, ownHostnames);

  let certificate: DeepInspection["certificate"] = null;
  let certificateError: string | null = null;
  if (input.target.protocol === "https:") {
    const port = input.target.port ? Number(input.target.port) : 443;
    const read = await readCertificate(input.target.hostname, port);
    certificate = read.certificate;
    certificateError = read.error;
  } else {
    certificateError =
      "The target is served over plain HTTP, so there is no certificate to read.";
  }

  // Every response the crawl read, not only the landing page: a cookie set on
  // a section page is still a cookie the notice's table is supposed to
  // describe, and reading one response would have called eighty declared rows
  // "not observed" because the entry page happened to set one.
  const observedCookies = [
    ...input.cookies,
    // The browser's own jar, before any interaction. A cookie a tag manager
    // writes with `document.cookie` never appears in a response header, and a
    // comparison against headers alone would read a live vendor cookie as
    // "not observed" and leave the table looking cleaner than it is.
    ...input.consent.preConsentCookies,
    ...parseSetCookie([
      ...input.pages.flatMap((page) => page.cookies),
      ...input.legalPages.flatMap((page) => page.cookies),
    ]),
  ];
  const cookieTable = checkCookieTable(
    [...input.pages, ...input.legalPages],
    observedCookies,
    // The interface side of the declaration: the keys the banner itself offers,
    // read from the rendered banner where a browser ran and from the served
    // markup otherwise. Both are the consent engine's reading, so the two
    // comparisons in this section cannot disagree about what the banner says.
    {
      labels: input.consent.bannerCategories ?? [],
      source: input.consent.bannerCategoriesSource ?? null,
      detected: input.consent.bannerDetected,
    },
  );

  return {
    claims,
    forms,
    cookieTable,
    csp,
    integrity,
    mixedContent,
    certificate,
    certificateError,
    summary: {
      claimsChecked: claims.length,
      contradicted: claims.filter((claim) => claim.status === "contradicted")
        .length,
      forms: forms.length,
      sensitiveForms: forms.filter((form) => form.sensitive.length > 0).length,
      cookieDiscrepancies:
        cookieTable.undeclared +
        cookieTable.durationMismatches +
        cookieTable.purposeMismatches,
      cspGrade: csp.grade,
    },
  };
}
