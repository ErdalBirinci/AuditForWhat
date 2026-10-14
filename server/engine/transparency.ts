import type { TransparencyObservation } from "../types.js";
import type { PageArtifact } from "./crawler.js";

const PRIVACY_LINK = /(privacy[- _]?policy|datenschutz|politique\s*de\s*confidentialit[ée]|politica\s*de\s*privacidad|gizlilik|politica\s*di\s*privacy|privacidade|privacy|verarbeitung|confidentialit[ée])/i;

const TOPICS: { key: keyof Omit<TransparencyObservation, "privacyPolicyUrl" | "dpoContact" | "accessibilityStatementUrl" | "aiDisclosureUrl" | "contactForms" | "piiCollectingFields">; patterns: RegExp[] }[] = [
  { key: "mentionsErasure", patterns: [/\b(right\s*to\s*erasure|delete\s*(my\s*)?(personal\s*)?data|löschung|löschungsrecht|droit\s*[àa]\s*l[ée]ffacement|suppression|silinme|silme\s*hakk[ıi]|right\s*to\s*be\s*forgotten)\b/i] },
  { key: "mentionsPortability", patterns: [/\b(data\s*portability|portierung|export\s*(of|my)\s*data|droit[^\n]{0,30}portabilit[ée]|taşınabilirlik|veri\s*taşınabilirliği)\b/i] },
  { key: "mentionsLegalBases", patterns: [/\b(legal\s*basis|rechtliche\s*grundlage|legal\s*fondement|base\s*legal|legalidade|grundlage|unlauter)\b|Art\.\s*6\s*Abs\.\s*1|art\.?\s*6\s*(des|de)?\s*r[èg]glement|LGPD\s*art\.?\s*7\b/i] },
  { key: "mentionsBreach", patterns: [/\b(data\s*breach|datenpanne|violation\s*de\s*donn[ée]es|viola[çc][ãa]o\s*de\s*dados|verletzung\s*des\s*datenschutzes|ihlal|s[ıi]z[ıi]lma|notifica[çc][ãa]o\s*de\s*seguran[çc]a)\b/i] },
  { key: "mentionsDpia", patterns: [/\b(data\s*protection\s*impact\s*assessment|DPIA|Folgenabsch[äa]tzung|[ée]valuation\s*d'?impact|avalia[çc][ãa]o\s*de\s*impacto|etki\s*degerlendirmesi)\b/i] },
  { key: "mentionsDpo", patterns: [/\b(data\s*protection\s*officer|Datenschutzbeauftragter|d[ée]l[ée]gu[ée]e\s*[àa]\s*la\s*protection|encarregado|veri\s*koruma\s*görevlisi|DPO)\b/i] },
  { key: "mentionsTransfers", patterns: [/\b(third[- ]country\s*transfer|international\s*transfer|Drittland|transfert\s*(international|vers\s*un\s*tiers)|[üu]bermittlung\s*(in|an)\s*(ein\s*)?Drittland|transferência\s*internacional|yurt\s*d[ıi][şs][ıi]na\s*aktarım|adequacy|angemessenheitsbeschluss|IDTA|Standard\s*Contractual\s*Clauses|SCC|UK\s*Addendum)\b/i] },
  { key: "mentionsRetention", patterns: [/\b(retention\s*period|Speicherdauer|Aufbewahrung|dur[ée]e\s*de\s*conservation|per[íi]odo\s*de\s*retenc[ãa]o|saklama\s*süresi|storage\s*period)\b/i] },
  { key: "mentionsComplaint", patterns: [/\b(lodge\s*a\s*complaint|Beschwerderecht|reclamation|reclama[çc][ãa]o|sik[áa]yet|complaint\s*(to|with)\s*(a|the)\s*(supervisory|data\s*protection)\s*authority|BfDI|CNIL|Garante|AEPD|Autoriteit\s*Persoonsgegevens)\b/i] },
  { key: "mentionsGpc", patterns: [/\bGlobal\s*Privacy\s*Control\b|\bGPC\b/i] },
];

export interface TransparencyInput {
  pages: PageArtifact[];
  fetchedLegalPages: PageArtifact[];
}

export function analyseTransparency(input: TransparencyInput): TransparencyObservation {
  const all = [...input.pages, ...input.fetchedLegalPages];
  const primary = all[0];
  const home = primary?.$;

  let privacyUrl: string | null = null;
  if (home) {
    home("a").each((_, el) => {
      if (privacyUrl) return;
      const text = home(el).text().replace(/\s+/g, " ").trim();
      const href = home(el).attr("href") ?? "";
      if (PRIVACY_LINK.test(text) || /privacy|datenschutz|gizlilik|confidentialite/i.test(href)) {
        try {
          privacyUrl = new URL(href, primary?.url).toString();
        } catch {
          privacyUrl = href || null;
        }
      }
    });
  }

  // Cookie policy, if separately linked, is a distinct ePrivacy artefact.
  const policyPage = input.fetchedLegalPages.find((p) => /datenschutz|privacy|confidentialit|gizlilik/i.test(p.url)) ?? null;
  const policyText = policyPage?.$ ? policyPage.$.root().text() : "";
  const combinedText = `${policyText}\n${all.map((p) => (p.$ ? p.$("body").text() : "")).join("\n")}`;

  const observation: TransparencyObservation = {
    privacyPolicyUrl: privacyUrl,
    mentionsErasure: false, mentionsPortability: false, mentionsLegalBases: false,
    mentionsBreach: false, mentionsDpia: false, mentionsDpo: false,
    dpoContact: null, mentionsTransfers: false, mentionsRetention: false,
    mentionsComplaint: false, mentionsGpc: false,
    ccpaOptOutLink: /do\s*not\s*sell\s*or\s*share/i.test(combinedText) || /1798\.135/i.test(combinedText),
    ccpaSensitiveLimitLink: /limit\s*(the\s*use\s*of\s*)?my\s*sensitive\s*personal\s*information/i.test(combinedText),
    accessibilityStatementUrl: null,
    aiDisclosureUrl: null,
    contactForms: 0,
    piiCollectingFields: [],
  };

  for (const topic of TOPICS) {
    const hit = topic.patterns.some((p) => p.test(combinedText));
    (observation as unknown as Record<string, unknown>)[topic.key] = hit;
  }

  const dpoMatch =
    /(?:data\s*protection\s*officer|Datenschutzbeauftragter|encarregado|veri\s*koruma\s*görevlisi|d[ée]l[ée]gu[ée]e\s*[àa]\s*la\s*protection)[^@\n]{0,80}([\w.+-]+@[\w-]+\.[\w.]{2,})/i.exec(combinedText);
  observation.dpoContact = dpoMatch?.[1] ?? null;

  for (const page of all) {
    const $ = page.$;
    if (!$) continue;
    $("a").each((_, el) => {
      const text = $(el).text().replace(/\s+/g, " ").trim();
      const href = $(el).attr("href") ?? "";
      if (/accessibilit/i.test(text) && !observation.accessibilityStatementUrl) {
        try { observation.accessibilityStatementUrl = new URL(href, page.url).toString(); } catch { /* leave null */ }
      }
      if (/(ki[- ]?(richtlinie|disclosure)|ai[- ]?(disclosure|policy|transparenz)|transparenz\s*der\s*ki)/i.test(text) && !observation.aiDisclosureUrl) {
        try { observation.aiDisclosureUrl = new URL(href, page.url).toString(); } catch { /* leave null */ }
      }
    });
  }

  // Personal-data collection surface, which feeds the GDPR Art. 5(1)(c) and
  // CCPA notice-at-collection assessments.
  const $$ = primary?.$;
  if ($$) {
    $$("form").each((_, el) => {
      observation.contactForms++;
      $$(el).find("input, textarea, select").each((__, field) => {
        const type = ($$(field).attr("type") ?? "text").toLowerCase();
        if (["hidden", "submit", "button", "checkbox", "radio"].includes(type)) return;
        const name = $$(field).attr("name") ?? $$(field).attr("id") ?? $$(field).attr("placeholder") ?? "";
        const autocomplete = $$(field).attr("autocomplete") ?? "";
        if (/name|email|mail|telefon|phone|tel\b|adresse|address|birth|geburt|doğum|adresse|postcode|plz|pincode/i.test(`${name} ${autocomplete} ${type}`)) {
          observation.piiCollectingFields.push(`${type}:${name || "unlabelled"}`.slice(0, 60));
        }
      });
    });
    observation.piiCollectingFields = [...new Set(observation.piiCollectingFields)].slice(0, 20);
  }

  return observation;
}

export { PRIVACY_LINK };
