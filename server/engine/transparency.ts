import type { TransparencyObservation, DisclosureCheck } from "../types.js";
import type { PageArtifact } from "./crawler.js";

const PRIVACY_LINK =
  /(privacy[- _]?policy|datenschutz|politique\s*de\s*confidentialit[ée]|politica\s*de\s*privacidad|gizlilik|politica\s*di\s*privacy|privacidade|privacy|verarbeitung|confidentialit[ée])/i;

const TOPICS: {
  key: keyof Omit<
    TransparencyObservation,
    | "privacyPolicyUrl"
    | "dpoContact"
    | "accessibilityStatementUrl"
    | "aiDisclosureUrl"
    | "contactForms"
    | "piiCollectingFields"
  >;
  patterns: RegExp[];
}[] = [
  {
    key: "mentionsErasure",
    patterns: [
      /\b(right\s*to\s*erasure|delete\s*(my\s*)?(personal\s*)?data|löschung|löschungsrecht|droit\s*[àa]\s*l[ée]ffacement|suppression|silinme|silme\s*hakk[ıi]|right\s*to\s*be\s*forgotten)\b/i,
    ],
  },
  {
    key: "mentionsPortability",
    patterns: [
      /\b(data\s*portability|portierung|export\s*(of|my)\s*data|droit[^\n]{0,30}portabilit[ée]|taşınabilirlik|veri\s*taşınabilirliği)\b/i,
    ],
  },
  {
    key: "mentionsLegalBases",
    patterns: [
      /\b(legal\s*basis|rechtliche\s*grundlage|legal\s*fondement|base\s*legal|legalidade|grundlage|unlauter)\b|Art\.\s*6\s*Abs\.\s*1|art\.?\s*6\s*(des|de)?\s*r[èg]glement|LGPD\s*art\.?\s*7\b/i,
    ],
  },
  {
    key: "mentionsBreach",
    patterns: [
      /\b(data\s*breach|datenpanne|violation\s*de\s*donn[ée]es|viola[çc][ãa]o\s*de\s*dados|verletzung\s*des\s*datenschutzes|ihlal|s[ıi]z[ıi]lma|notifica[çc][ãa]o\s*de\s*seguran[çc]a)\b/i,
    ],
  },
  {
    key: "mentionsDpia",
    patterns: [
      /\b(data\s*protection\s*impact\s*assessment|DPIA|Folgenabsch[äa]tzung|[ée]valuation\s*d'?impact|avalia[çc][ãa]o\s*de\s*impacto|etki\s*degerlendirmesi)\b/i,
    ],
  },
  {
    key: "mentionsDpo",
    patterns: [
      /\b(data\s*protection\s*officer|Datenschutzbeauftragter|d[ée]l[ée]gu[ée]e\s*[àa]\s*la\s*protection|encarregado|veri\s*koruma\s*görevlisi|DPO)\b/i,
      /个人信息保护负责人|个人信息保护部门/,
    ],
  },
  {
    key: "mentionsTransfers",
    patterns: [
      /\b(third[- ]country\s*transfer|international\s*transfer|Drittland|transfert\s*(international|vers\s*un\s*tiers)|[üu]bermittlung\s*(in|an)\s*(ein\s*)?Drittland|transferência\s*internacional|yurt\s*d[ıi][şs][ıi]na\s*aktarım|adequacy|angemessenheitsbeschluss|IDTA|Standard\s*Contractual\s*Clauses|SCC|UK\s*Addendum)\b/i,
    ],
  },
  {
    key: "mentionsSafeguards",
    patterns: [
      /\b(standard\s*contractual\s*clauses?|SCCs?|IDTA|binding\s*corporate\s*rules?|BCRs?|UK\s*Addendum|EU[-\s]US\s*Data\s*Privacy\s*Framework|common\s*contractual\s*clauses|appropriate\s*safeguards|angemessenheitsbeschluss|adequacy\s*(decision|finding|regulation|status))\b/i,
      /\b(cl[áa]usulas\s*contractuales\s*est[áa]ndar|standart\s*s[öo]zle[şs]me\s*(k[üu]meleri|maddeleri)|yeterli\s*(d[üu]zenleme|koruma)|veri\s*aktar[ıi][şs][ıi]n[ıi]n\s*(g[üu]venli[ğg]i|korunmas[ıi]))\b/i,
    ],
  },
  {
    key: "mentionsRetention",
    patterns: [
      /\b(retention\s*period|Speicherdauer|Aufbewahrung|dur[ée]e\s*de\s*conservation|per[íi]odo\s*de\s*retenc[ãa]o|saklama\s*süresi|storage\s*period)\b/i,
    ],
  },
  {
    key: "mentionsComplaint",
    patterns: [
      /\b(lodge\s*a\s*complaint|Beschwerderecht|reclamation|reclama[çc][ãa]o|sik[áa]yet|complaint\s*(to|with)\s*(a|the)\s*(supervisory|data\s*protection)\s*authority|BfDI|CNIL|Garante|AEPD|Autoriteit\s*Persoonsgegevens)\b/i,
    ],
  },
  { key: "mentionsGpc", patterns: [/\bGlobal\s*Privacy\s*Control\b|\bGPC\b/i] },
  {
    key: "mentionsAccess",
    patterns: [
      /\b(right\s*to\s*access|right\s*of\s*access|request\s*(access|a\s*copy|copies)|access\s*(your|the|their|our\s*customers['’]?)\s*(personal\s*)?(data|information)|Auskunftsrecht|droit\s*d['’]acc[èe]s|direito\s*de\s*acesso|eri[şs]im\s*hakk[ıi]|accesso\s*ai\s*dati)\b/i,
      /查阅|访问.*个人信息|个人信息.*查阅/,
    ],
  },
  {
    key: "mentionsCorrection",
    patterns: [
      /\b(right\s*to\s*(rectify|correction)|rectification\s*of\s*(your\s*)?(personal\s*)?(data|information)|correct\s*(your\s*)?(personal\s*)?(data|information)|Berichtigung|droit\s*de\s*rectification|direito\s*de\s*retifica[çc][ãa]o|d[üu]zeltme\s*hakk[ıi]|d[üu]zenleme\s*hakk[ıi])\b/i,
      /更正(与)?删除|个人信息.*更正/,
    ],
  },
  {
    key: "mentionsChildren",
    patterns: [
      /\b(children'?s\s*privacy|privacy\s*(notice|policy|statement)?\s*(for|about|of)\s*children|directed\s*to\s*children|for\s*children|under\s*(the\s*age\s*of\s*)?(13|fourteen|14)|kids?\s*(zone|area|club|section|privacy|mode)|children'?s\s*data|Kinder\s*unter|enfants\s*de\s*moins|çocuklar[ıi]n\s*ki[şs]isel)\b/i,
    ],
  },
  {
    key: "mentionsAppeal",
    patterns: [
      /\b(appeal\s*(process|procedure|our\s*decision|a\s*(decision|denial)|the\s*decision)|right\s*to\s*appeal|appeal\s*a\s*denied|reconsideration|Beschwerdeverfahren|droit\s*de\s*recours|право\s*на\s*обжалование)\b/i,
    ],
  },
  {
    key: "mentionsConsentWithdrawal",
    patterns: [
      /\b(withdraw\s*(your\s*)?consent|withdrawal\s*of\s*consent|Widerruf\s*(Ihrer\s*)?Einwilligung|retirer\s*(votre\s*)?consentement|withdraw\s*this\s*consent)\b/i,
      /撤回同意/,
    ],
  },
  {
    key: "mentionsInfoOfficer",
    patterns: [
      /\b(information\s*officer|inligtingsbeampte|deputy\s*information\s*officer)\b/i,
    ],
  },
  {
    key: "mentionsTargetedAds",
    patterns: [
      /\b(targeted\s*advertis\w*|cross[-\s]context\s*behavio[u]ral\s*advertis\w*|do\s*not\s*sell\s*or\s*share|sell\s*(your|their|our\s*customers['’]?)\s*personal\s*information)\b/i,
    ],
  },
  {
    key: "mentionsMarketingOptout",
    patterns: [
      /\b(unsubscribe|opt[-\s]?out\s*(of|from)\s*(our\s*)?(marketing|e?-?mails?|newsletters?)|stop\s*(receiving|these\s*e?-?mails?|marketing))\b/i,
    ],
  },
];

export interface TransparencyInput {
  pages: PageArtifact[];
  fetchedLegalPages: PageArtifact[];
}

/** `DisclosureCheck` comes from `../types.js`, which the observation type also
 *  uses - re-exported here so module consumers keep their import path. */

/**
 * The Items the notice must contain, in Article 13 order.
 *
 * Nine of these overlap the `mentions*` booleans above, which is why they are
 * kept as well: the booleans are a cheap signal for the scorecard, these are
 * the per-article record that can be handed to anyone reading the notice.
 * They differ in coverage - recipients, legitimate interests, withdrawal and
 * automated decision-making have no boolean at all, and are four of the items
 * audits report missing most often.
 */
const DISCLOSURES: {
  article: string;
  requirement: string;
  patterns: RegExp[];
}[] = [
  {
    article: "13(1)(a)",
    requirement: "The identity and contact details of the controller",
    patterns: [
      /\b(controller|responsible\s*party|data\s*controller)\b[^.\n]{0,120}\b(is|:)/i,
      /\b(we\s*are\s*the\s*controller|wir\s*sind\s*(der\s*)?Verantwortlicher|nous\s*sommes\s*(le\s*)?responsable|veri\s*sorumlusu\s*olarak)/i,
      /\b(Verantwortlicher\s*f[üu]r\s*die\s*Datenverarbeitung|responsable\s*du\s*traitement|operat[öo]r\s*olarak)/i,
    ],
  },
  {
    article: "13(1)(b)",
    requirement: "The contact details of the data protection officer",
    patterns: [
      /\b(data\s*protection\s*officer|Datenschutzbeauftragter|d[ée]l[ée]gu[ée]\s*[àa]\s*la\s*protection|encarregado|veri\s*koruma\s*g[öo]revlisi|DPO)\b/i,
    ],
  },
  {
    article: "13(1)(c)",
    requirement: "The purposes of the processing and the legal basis for it",
    patterns: [
      /\b(legal\s*basis|purposes?\s+(of|for)\s+(the\s*)?(processing|use)|rechtliche\s*Grundlage|Zwecke?\s*der\s*Verarbeitung|base\s*(l[ée]gale|juridique)|finalit[ée]s?|ama[çc]|amaç\s*ve\s*hukuki|hukuki\s*dayanak)\b/i,
      /Art\.\s*6\s*(\(1\)\s*)?Abs\.\s*1|art\.?\s*6\s*(des|du|de)?\s*RG?[P]?/i,
    ],
  },
  {
    article: "13(1)(d)",
    requirement:
      "Where Art. 6(1)(f) is relied on, the legitimate interests pursued",
    patterns: [
      /\b(legitimate\s*interests?|berechtigten\s*Interessen|int[ée]r[êe]ts?\s*l[ée]gitimes|interesses\s*leg[íi]timos|meşru\s*menfaat|Art\.\s*6\s*\(1\)\s*f)\b/i,
    ],
  },
  {
    article: "13(1)(e)",
    requirement: "The recipients or categories of recipients of the data",
    patterns: [
      /\b(recipients?|categories\s*of\s*recipients?|Empf[äa]nger|Kategorien\s*von\s*Empf[äa]ngern|destinataires?|al[ıi]c[ıi]lar|alıcı\s*kategorileri)\b/i,
    ],
  },
  {
    article: "13(1)(f)",
    requirement: "Transfers to a third country, and the safeguards relied on",
    patterns: [
      /\b(third[-\s]?country|third\s*countries|Drittland|Drittstaaten|pays\s*tiers|[üu]ç[üu]nc[üu]\s*[üu]lke|transfer|übermittlung|aktar[ıi]m|adequacy|Standard\s*Contractual\s*Clauses|SCCs?|angemessenheitsbeschluss|clauses\s*contractuelles\s*types)\b/i,
    ],
  },
  {
    article: "13(2)(a)",
    requirement:
      "The retention period for the data, or the criteria used to determine it",
    patterns: [
      // Both the noun and the verb. "How long we keep your data" is the usual
      // phrasing a controller writes, and "retention" alone misses it.
      /\b(retention|retain|we\s*keep|we\s*store|kept\s*for|stored\s*for|how\s*long\s*we)\b/i,
      /\b(Speicherdauer|Speicherfrist|Aufbewahrungsfrist|Aufbewahrungsdauer|L[öo]schung\s*(der\s*Daten|Ihrer\s*Daten)|wir\s*(speichern|l[öo]schen)\s*(Ihre\s*Daten\s*)?(f[üu]r|nach))\b/i,
      /\b(dur[ée]e\s*de\s*conservation|dur[ée]e\s*de\s*conservation\s*des\s*donn[ée]es|nous\s*(conservons|gardons)\s*(vos\s*donn[ée]es)?)\b/i,
      /\b(per[íi]odo\s*de\s*(reten[çc][ãa]o|conserva[çc][ãa]o)|quant(o|a)\s*tempo|armazenamos)\b/i,
      /\b(saklama\s*s[üu]resi|ne\s*kadar\s*s[üu]re|verilerinizi?\s*sakl[ıi]yoruz|tut(uyor|ar)uz)\b/i,
    ],
  },
  {
    article: "13(2)(b)",
    requirement: "The rights of access, rectification, restriction and erasure",
    patterns: [
      /\b(right\s*to\s*(access|rectif|restrict|erasure|object)|rectify\s*or\s*(delete|erase)|Auskunftsrecht|Berichtigung|L[öo]schung|droit\s*(d'acc[èe]s|de\s*rectification|de\s*limitation|d'effacement)|direito\s*(de\s*)?(acesso|retifica[çc][ãa]o)|erişim|düzeltme|kısıtlama|silinme\s*hakk[ıi])\b/i,
    ],
  },
  {
    article: "13(2)(c)",
    requirement: "The right to withdraw consent at any time",
    patterns: [
      /\b(withdraw\s*(your\s*)?consent|withdrawal\s*of\s*consent|Einwilligung\s*widerrufen|Widerruf|retirer\s*(votre\s*)?consentement|retirada\s*do\s*consentimento|onay[ıi]\s*geri\s*[çc]ekme|r[ıi]za\s*geri)\b/i,
    ],
  },
  {
    article: "13(2)(d)",
    requirement: "The right to lodge a complaint with a supervisory authority",
    patterns: [
      /\b(lodge\s*a\s*complaint|Beschwerderecht|Beschwerde|r[ée]clamation|reclama[çc][ãa]o|şikayet|supervisory\s*authority|Datenschutzaufsicht|autorit[ée]\s*de\s*contr[ôo]le|autoridade\s*de\s*controlo|denetim\s*otoritesi|BfDI|CNIL|Garante|AEPD|ICO)\b/i,
    ],
  },
  {
    article: "13(2)(e)",
    requirement:
      "Whether the provision of data is a statutory or contractual requirement, and the consequences of failure to provide it",
    patterns: [
      /\b(required\s*(by\s*law|to\s*conclude)|contractual\s*(requirement|necessity)|gesetzliche\s*oder\s*vertragliche\s*Verpflichtung|obligation\s*(l[ée]gale|contractuelle)|contratual\s*ou\s*legal|s[öo]zleşme\s*veya\s*yasal\s*zorunluluk)\b/i,
    ],
  },
  {
    article: "13(2)(f)",
    requirement:
      "The existence of automated decision-making, including profiling",
    patterns: [
      /\b(automated\s*(decision|individual\s*decision)[- ]making|profiling|automatisierte\s*Entscheidung|Profilbildung|d[ée]cision\s*(individuelle\s*)?automatis[ée]e|profilage|decis[ãa]o\s*automatizada|otomatik\s*karar\s*verme|profil\s*oluşturma)\b/i,
    ],
  },
  {
    article: "14(2)(g)",
    requirement:
      "That the controller does not obtain data from the data subject, and the source it came from",
    patterns: [
      /\b(source\s*(of\s*(your\s*)?data|from\s*which|we\s*(obtain|collect)\s*your\s*(data|information)\s*from)|third\s*parties?\s*(provide|supply|share)\s*(your|us)|Herkunft\s*der\s*Daten|Quelle\s*der\s*Daten|source\s*des\s*donn[ée]es|fonte\s*dos\s*dados|verileri\s*(elde\s*etti[ğg]imiz\s*)?kaynak)/i,
    ],
  },
];

/**
 * The first sentence of the notice containing the pattern, so the reader can
 * check the finding against their own document.
 */
function evidenceFor(text: string, patterns: RegExp[]): string | null {
  const sentences = text
    .split(/(?<=[.;:!?])\s+|\n{2,}/)
    .map((s) => s.replace(/\s+/g, " ").trim())
    .filter((s) => s.length > 20);
  for (const pattern of patterns) {
    for (const sentence of sentences) {
      if (pattern.test(sentence)) return sentence.slice(0, 240);
    }
  }
  return null;
}

export function analyseTransparency(
  input: TransparencyInput,
): TransparencyObservation {
  const all = [...input.pages, ...input.fetchedLegalPages];
  const primary = all[0];
  const home = primary?.$;

  let privacyUrl: string | null = null;
  if (home) {
    home("a").each((_, el) => {
      if (privacyUrl) return;
      const text = home(el).text().replace(/\s+/g, " ").trim();
      const href = home(el).attr("href") ?? "";
      if (
        PRIVACY_LINK.test(text) ||
        /privacy|datenschutz|gizlilik|confidentialite/i.test(href)
      ) {
        try {
          privacyUrl = new URL(href, primary?.url).toString();
        } catch {
          privacyUrl = href || null;
        }
      }
    });
  }

  // Cookie policy, if separately linked, is a distinct ePrivacy artefact.
  const policyPage =
    input.fetchedLegalPages.find((p) =>
      /datenschutz|privacy|confidentialit|gizlilik/i.test(p.url),
    ) ?? null;
  const policyText = policyPage?.$ ? policyPage.$.root().text() : "";
  const combinedText = `${policyText}\n${all.map((p) => (p.$ ? p.$("body").text() : "")).join("\n")}`;

  const observation: TransparencyObservation = {
    privacyPolicyUrl: privacyUrl,
    mentionsErasure: false,
    mentionsPortability: false,
    mentionsLegalBases: false,
    mentionsBreach: false,
    mentionsDpia: false,
    mentionsDpo: false,
    dpoContact: null,
    mentionsTransfers: false,
    mentionsRetention: false,
    mentionsComplaint: false,
    mentionsGpc: false,
    mentionsAccess: false,
    mentionsCorrection: false,
    mentionsChildren: false,
    mentionsAppeal: false,
    mentionsConsentWithdrawal: false,
    mentionsInfoOfficer: false,
    mentionsTargetedAds: false,
    mentionsMarketingOptout: false,
    mentionsSafeguards: false,
    ccpaOptOutLink:
      /do\s*not\s*sell\s*or\s*share/i.test(combinedText) ||
      /1798\.135/i.test(combinedText),
    ccpaSensitiveLimitLink:
      /limit\s*(the\s*use\s*of\s*)?my\s*sensitive\s*personal\s*information/i.test(
        combinedText,
      ),
    accessibilityStatementUrl: null,
    aiDisclosureUrl: null,
    contactForms: 0,
    piiCollectingFields: [],
    // The Art. 13/14 record. Checked against the notice itself, not against the
    // whole crawl: a footer repeated on every page is not a disclosure in the
    // notice, and crediting it as one would let a template line satisfy an
    // Article.
    //
    // Empty when no notice was reachable, and empty on purpose. Thirteen rows
    // all reading "not found" would tell a reader their notice omits thirteen
    // things, when the truth is that the audit never opened it.
    noticeDisclosures: policyPage
      ? DISCLOSURES.map((item) => {
          const evidence = evidenceFor(policyText, item.patterns);
          return {
            article: item.article,
            requirement: item.requirement,
            present: Boolean(evidence),
            evidence,
          };
        })
      : [],
    // How many pages were read to check it. Recorded because an audit of a
    // notice it never fetched would otherwise be indistinguishable from one
    // that read an empty notice.
    noticeCheckedUrl: policyPage?.url ?? null,
    noticePagesRead: policyPage ? 1 : 0,
  };

  for (const topic of TOPICS) {
    const hit = topic.patterns.some((p) => p.test(combinedText));
    (observation as unknown as Record<string, unknown>)[topic.key] = hit;
  }

  const dpoMatch =
    /(?:data\s*protection\s*officer|Datenschutzbeauftragter|encarregado|veri\s*koruma\s*görevlisi|d[ée]l[ée]gu[ée]e\s*[àa]\s*la\s*protection)[^@\n]{0,80}([\w.+-]+@[\w-]+\.[\w.]{2,})/i.exec(
      combinedText,
    );
  observation.dpoContact = dpoMatch?.[1] ?? null;

  // The notice's own last-updated date, read from the notice and not from the
  // crawl: a footer template cannot age the notice. The window is bounded at
  // both ends because a four-digit number next to the word "version" is not a
  // date, and a fabricated year is worse than none.
  const yearMatch =
    /(?:last\s*(?:updated|modified|reviewed)|stand:|mis\s*[àa]\s*jour|güncelleme\s*tarihi|son\s*güncelleme|最終更新|갱신일)[^\n0-9]{0,40}(20[0-3][0-9])/i.exec(
      policyText,
    );
  observation.noticeYear = yearMatch
    ? Number.parseInt(yearMatch[1] as string, 10)
    : null;

  for (const page of all) {
    const $ = page.$;
    if (!$) continue;
    $("a").each((_, el) => {
      const text = $(el).text().replace(/\s+/g, " ").trim();
      const href = $(el).attr("href") ?? "";
      if (
        /accessibilit/i.test(text) &&
        !observation.accessibilityStatementUrl
      ) {
        try {
          observation.accessibilityStatementUrl = new URL(
            href,
            page.url,
          ).toString();
        } catch {
          /* leave null */
        }
      }
      if (
        /(ki[- ]?(richtlinie|disclosure)|ai[- ]?(disclosure|policy|transparenz)|transparenz\s*der\s*ki)/i.test(
          text,
        ) &&
        !observation.aiDisclosureUrl
      ) {
        try {
          observation.aiDisclosureUrl = new URL(href, page.url).toString();
        } catch {
          /* leave null */
        }
      }
    });
  }

  // Personal-data collection surface, which feeds the GDPR Art. 5(1)(c) and
  // CCPA notice-at-collection assessments.
  const $$ = primary?.$;
  if ($$) {
    $$("form").each((_, el) => {
      observation.contactForms++;
      $$(el)
        .find("input, textarea, select")
        .each((__, field) => {
          const type = ($$(field).attr("type") ?? "text").toLowerCase();
          if (
            ["hidden", "submit", "button", "checkbox", "radio"].includes(type)
          )
            return;
          const name =
            $$(field).attr("name") ??
            $$(field).attr("id") ??
            $$(field).attr("placeholder") ??
            "";
          const autocomplete = $$(field).attr("autocomplete") ?? "";
          if (
            /name|email|mail|telefon|phone|tel\b|adresse|address|birth|geburt|doğum|adresse|postcode|plz|pincode/i.test(
              `${name} ${autocomplete} ${type}`,
            )
          ) {
            observation.piiCollectingFields.push(
              `${type}:${name || "unlabelled"}`.slice(0, 60),
            );
          }
        });
    });
    observation.piiCollectingFields = [
      ...new Set(observation.piiCollectingFields),
    ].slice(0, 20);
  }

  return observation;
}

export type { DisclosureCheck };
export { PRIVACY_LINK, DISCLOSURES };
