import type { AiActObservation } from "../types.js";
import type { PageArtifact } from "./crawler.js";

const AI_SURFACES: { pattern: RegExp; kind: string; vendor: string | null }[] =
  [
    {
      pattern: /openai\.com|chatgpt|chatgpt-?api|gpt-?(3|4|4o|5)/i,
      kind: "Generative model integration",
      vendor: "OpenAI",
    },
    {
      pattern: /bard\.google|gemini\.google|ai\.googleapis/i,
      kind: "Generative model integration",
      vendor: "Google",
    },
    {
      pattern: /anthropic|claude\.ai/i,
      kind: "Generative model integration",
      vendor: "Anthropic",
    },
    {
      pattern: /cohere\.ai/i,
      kind: "Generative model integration",
      vendor: "Cohere",
    },
    {
      pattern: /mistral\.ai/i,
      kind: "Generative model integration",
      vendor: "Mistral AI",
    },
    {
      pattern: /huggingface\.co/i,
      kind: "Open model hosting",
      vendor: "Hugging Face",
    },
    {
      pattern: /intercom\.io\/.*ai|fin-?ai|finai/i,
      kind: "AI support agent",
      vendor: "Intercom",
    },
    {
      pattern: /drift\.com/i,
      kind: "AI conversational agent",
      vendor: "Drift",
    },
    {
      pattern: /tidio\.co|chatwoot|tawk\.to/i,
      kind: "Chat widget, verify whether responses are AI generated",
      vendor: null,
    },
    {
      pattern: /recaptcha|turnstile|hcaptcha/i,
      kind: "Risk scoring, a profiling technique",
      vendor: null,
    },
    {
      pattern:
        /dynamic.?yield|optimizely.*predict|adobe.*sensei|salesforce.*einstein/i,
      kind: "Automated profiling or personalisation",
      vendor: null,
    },
    {
      pattern: /recombee|algolia.*recommend|amazon.?personalize/i,
      kind: "Automated recommendation",
      vendor: null,
    },
  ];

const DISCLOSURE = [
  /\bai\b[^.]{0,30}\b(assistant|chatbot|chat\s*bot|agent|companion|generated|powered|driven|enhanced)\b/i,
  /\b(chatbot|chat\s*bot|virtual\s*assistant|conversational\s*agent)\b/i,
  /\b(ki[- ]?\s*(destekli|asistan|sohbet\s*botu|üretimi))\b/i,
  /\b(assistant|agent)\s*ia\b|\bia\b\s*généré|contenu\s*généré\s*par\s*(?:une\s*)?ia/i,
  /\b(künstliche[nr]?|ki)[\s-]?(intelligenz|basiert|gestützt|generiert)\b/i,
];

const SYNTHETIC_MEDIA = [
  /\b(deepfake|synthetic\s*(?:media|voice|audio|image|video))\b/i,
  /\b(ai[- ]?(generated|synthesized?|voiced))\b/i,
  /\bcloned\s*voice\b|\bvoice\s*cloning\b/i,
  /\b(yapay\s*zek[âa]\s*(üret|görsel|ses|video))\b/i,
  /\b(contenu|image|vidéo|audio)\s*(deepfake|synthétique|généré\s*par\s*ia)\b/i,
];

const HUMAN_OVERSIGHT = [
  /\b(human\s*(?:review|oversight|in\s*the\s*loop|escalation|reviewer))\b/i,
  /\b(menschliche[nr]?[\s-]?([üu]berpr[üu]fung|kontrolle|aufsicht))\b/i,
  /\b(revue\s*par\s*(?:un|une)\s*(humain|humaine)|supervision\s*humaine)\b/i,
  /\b(i[ns]an\s*(denetimi|gözetimi|onay[ıi]))\b/i,
];

export function analyseAiAct(
  pages: PageArtifact[],
  trackers: { domain: string; name: string }[],
): AiActObservation {
  const observation: AiActObservation = {
    aiSurfaces: [],
    disclosurePresent: false,
    disclosureEvidence: [],
    syntheticMediaMarkers: [],
    deepfakeLabelling: false,
    humanOversightStatement: false,
    score: 100,
  };

  const combinedHtml = pages.map((p) => p.body).join("\n");
  const combinedText = pages
    .map((p) => (p.$ ? p.$("body").text().replace(/\s+/g, " ") : ""))
    .join("\n");
  const combinedScriptSrcs = pages
    .map((p) =>
      p.$
        ? p
            .$("script[src]")
            .toArray()
            .map((el) => p.$?.(el).attr("src") ?? "")
        : [],
    )
    .flat()
    .join("\n");

  const haystack = `${combinedHtml}\n${combinedScriptSrcs}`;
  const seen = new Set<string>();
  for (const surface of AI_SURFACES) {
    if (surface.pattern.test(haystack)) {
      const key = `${surface.vendor ?? surface.kind}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const evidence =
        combinedScriptSrcs
          .split("\n")
          .find((src) => surface.pattern.test(src)) ??
        combinedHtml
          .match(new RegExp(`.{0,80}${surface.pattern.source}`, "i"))?.[0]
          ?.trim()
          .slice(0, 160) ??
        "detected in page source";
      observation.aiSurfaces.push({
        kind: surface.kind,
        evidence,
        vendor: surface.vendor,
      });
    }
  }

  for (const tracker of trackers) {
    if (
      /openai|anthropic|gemini|bard|mistral|cohere|huggingface/i.test(
        tracker.domain,
      ) &&
      !seen.has(tracker.name)
    ) {
      seen.add(tracker.name);
      observation.aiSurfaces.push({
        kind: "Third-party AI service loaded at runtime",
        evidence: tracker.domain,
        vendor: tracker.name,
      });
    }
  }

  for (const pattern of DISCLOSURE) {
    for (const match of combinedText.matchAll(
      new RegExp(pattern.source, `${pattern.flags}g`),
    )) {
      const snippet = match[0].trim();
      if (snippet.length > 3)
        observation.disclosureEvidence.push(snippet.slice(0, 140));
    }
  }
  observation.disclosureEvidence = [
    ...new Set(observation.disclosureEvidence),
  ].slice(0, 15);

  for (const pattern of SYNTHETIC_MEDIA) {
    for (const match of combinedText.matchAll(
      new RegExp(pattern.source, `${pattern.flags}g`),
    )) {
      observation.syntheticMediaMarkers.push(match[0].trim().slice(0, 120));
    }
  }
  observation.syntheticMediaMarkers = [
    ...new Set(observation.syntheticMediaMarkers),
  ].slice(0, 15);

  observation.deepfakeLabelling =
    observation.syntheticMediaMarkers.length > 0 &&
    /labell?ed|annotat|kennzeichn|marqu|etiket/i.test(combinedText);

  observation.humanOversightStatement = HUMAN_OVERSIGHT.some((p) =>
    p.test(combinedText),
  );

  const hasAi = observation.aiSurfaces.length > 0;
  observation.disclosurePresent =
    hasAi && observation.disclosureEvidence.length > 0;

  let score = 100;
  if (hasAi && !observation.disclosurePresent) score -= 45;
  if (
    observation.syntheticMediaMarkers.length &&
    !observation.deepfakeLabelling
  )
    score -= 25;
  if (hasAi && !observation.humanOversightStatement) score -= 10;
  observation.score = Math.max(0, score);

  return observation;
}
