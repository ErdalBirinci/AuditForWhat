import type { DarkPatternObservation } from "../types.js";
import type { PageArtifact } from "./crawler.js";

/**
 * DSA Art. 25(1) dark-pattern heuristics.
 *
 * These are textual and structural proxies. They are deliberately conservative
 * in what they assert: each rule fires on a construct an auditor can point at
 * in the source, and every match is reported with the literal string that
 * triggered it so it can be reviewed by a human before it reaches a regulator.
 */
const CONFIRMSHAMING = [
  /\b(no\s*thanks?,?\s*i(?:'ll| will)?\s*(?:keep|stay|remain|go on)\s*(?:paying|losing|suffering|struggling))\b/i,
  /\b(i(?:'ll| will)?\s*(?:keep|accept|tolerate)\s*(?:bad|worse|slow|outdated|poorly\s*(?:designed|secured))[^.!?]{0,40})\b/i,
  /\b(nein,?\s*ich\s*(?:behalte|akzeptiere|leide)\b[^.!?]{0,40})\b/i,
  /\b(non,?\s*je\s*(?:garde|continue\s*à|vais)\s*(subir|perdre|souffrir)\b[^.!?]{0,40})\b/i,
  /\b(hayır,?\s*(kötü|berbat|kronik)[^.!?]{0,40}\s*kalmak)\b/i,
  /\bno,?\s*i\s*hate\s*(saving|privacy|security|accessibility)\b/i,
];

const URGENCY = [
  /\b(act|offer|deal|price)\s*(?:now|before|expires|ends)\b[^.!?]{0,40}\b(hours?|minutes?|today|midnight|last\s*chance|hurry)\b/i,
  /\bonly\s+\d+\s+(?:left|remain(?:ing)?|available)\b/i,
  /\b(don'?t|do\s*not)\s*(?:miss|wait)\b/i,
  /\bjetzt\s*(?:schnell|handeln)?[^.!?]{0,20}(nur noch|endet|vergeht)\b/i,
  /\b(expire|expire[sz]|dernier\s*moment|ne\s*manquez)\b[^.!?]{0,30}\b(heure|minut|jour)\b/i,
  /\b(son\s*(?:dakika|fırsat)|acele|kaçırmayın)\b/i,
];

const DISGUISED_ADS = [
  /\b(sponsored|advertisement|ads?\s*by|partner\s*content|paid\s*content|promoted|geworben|anzeige|sponsoriert|annoncé?\s*par|publicité|reklam|sponsorlu)\b/i,
];

const VISUAL_INTERFERENCE = [
  /\bprefers-reduced-data\b|\banimation\s*:\s*[a-z-]*\s*infinite\b/i,
  /\b(countdown|timer|ticker|flash)\b[^{}]{0,60}\b(animation|@keyframes|setInterval)/i,
];

const FORCED_ACTION = [
  /\b(create|sign\s*up|register|verify|confirm|subscribe)\s*(?:an\s*account|to\s*(?:continue|proceed|view|read))\b/i,
  /\b(um\s*(?:fortzufahren|weiterzugehen)\s*(?:anzumelden|registrieren|einloggen))\b/i,
  /\b(pour\s*continuer,?\s*(?:cr[ée]ez|inscrivez|connectez))\b/i,
  /\b(devam\s*(?:etmek|için)\s*(?:üye|giriş|kayıt))\b/i,
];

const ROACH_MOTEL = [
  /\bunsubscribe\b/i,
  /\b(abmelden|abbestellen)\b/i,
  /\b(se désinscrire|désabonner)\b/i,
  /\b(abonman\s*(?:iptal|sonlandır))\b/i,
];

const PRESELECTION = [
  /<input[^>]+type\s*=\s*["']checkbox["'][^>]*checked(?![^>]*\bdata-required\b)[^>]*>/gi,
  /<input[^>]+type\s*=\s*["']radio["'][^>]*checked[^>]*>/gi,
];

const MISLEADING_HIERARCHY = [
  /<a[^>]+(class|style)\s*=\s*["'][^"']*(btn|button)[^"']*["'][^>]*>[^<]*(skip|close|dismiss)[^<]*<\/a>/gi,
];

export function analyseDarkPatterns(
  pages: PageArtifact[],
): DarkPatternObservation {
  const observation: DarkPatternObservation = {
    confirmshaming: [],
    forcedAction: [],
    visualInterference: [],
    disguisedAds: [],
    preselection: [],
    roachMotel: [],
    urgentLanguage: [],
    misleadingHierarchy: [],
    hiddenInformation: [],
    score: 100,
  };

  for (const page of pages) {
    const $ = page.$;
    const html = page.body;
    if (!$) continue;
    const bodyText = $("body").text().replace(/\s+/g, " ");

    for (const [bucket, patterns] of [
      ["confirmshaming", CONFIRMSHAMING],
      ["urgentLanguage", URGENCY],
      ["forcedAction", FORCED_ACTION],
    ] as const) {
      for (const pattern of patterns) {
        for (const match of bodyText.matchAll(
          new RegExp(pattern.source, `${pattern.flags}g`),
        )) {
          const snippet = match[0].trim();
          if (snippet.length > 4)
            observation[bucket].push(snippet.slice(0, 140));
        }
      }
    }

    // Rejected-action labels: a decline control whose label attacks the user.
    $("button, a[role=button], input[type=button]").each((_, el) => {
      const label = $(el).text().replace(/\s+/g, " ").trim();
      if (!label) return;
      if (
        /i(?:'ll|’ll| will)?\s*(?:keep|accept|stay|tolerate)|no\s*thanks|nein,?\s*ich|non,?\s*je\s*(garde|continue)|hay[ıi]r,?\s*kötü/i.test(
          label,
        )
      ) {
        observation.confirmshaming.push(
          `Reject control labelled "${label.slice(0, 90)}"`,
        );
      }
    });

    for (const pattern of DISGUISED_ADS) {
      for (const match of html.matchAll(
        new RegExp(pattern.source, `${pattern.flags}g`),
      )) {
        observation.disguisedAds.push(match[0].trim().slice(0, 120));
      }
    }

    for (const pattern of VISUAL_INTERFERENCE) {
      for (const match of html.matchAll(
        new RegExp(pattern.source, `${pattern.flags}g`),
      )) {
        observation.visualInterference.push(match[0].trim().slice(0, 120));
      }
    }

    for (const pattern of PRESELECTION) {
      const matches = html.match(new RegExp(pattern.source, pattern.flags));
      if (matches) {
        for (const m of matches.slice(0, 3)) {
          if (/newsletter|marketing|opt-?in|accept-all|all-consents/i.test(m)) {
            observation.preselection.push(m.slice(0, 160));
          }
        }
      }
    }

    for (const pattern of MISLEADING_HIERARCHY) {
      const matches = html.match(new RegExp(pattern.source, pattern.flags));
      if (matches)
        observation.misleadingHierarchy.push(
          ...matches.slice(0, 3).map((m) => m.slice(0, 140)),
        );
    }

    // Subscription or account walls where withdrawal is materially harder than
    // signup - reported as a candidate, requiring confirmation by an auditor.
    const hasUnsubscribe = ROACH_MOTEL.some((p) => p.test(bodyText));
    const hasSignup = /sign\s*up|register|registrieren|inscription|kayıt/i.test(
      bodyText,
    );
    if (
      hasUnsubscribe &&
      hasSignup &&
      !/unsubscribe\s*(link|button|page)|abmeldeseite|page\s*de\s*désabonnement|abonman\s*iptal\s*(sayfası|bağlantısı)/i.test(
        bodyText,
      )
    ) {
      observation.roachMotel.push(
        "An unsubscribe route exists but no self-service withdrawal page is linked in the visible copy. Verify that withdrawal does not require contacting the controller.",
      );
    }

    // Hidden or collapsed mandatory information.
    const mandatoryLinks = $("a").filter((_, el) =>
      /terms|agb|cgu|conditions|kvk|datenschutz|privacy/i.test($(el).text()),
    );
    mandatoryLinks.each((_, el) => {
      const cls = `${$(el).attr("class") ?? ""} ${$(el).attr("style") ?? ""}`;
      if (
        /visually-hidden|sr-only|display\s*:\s*none|visibility\s*:\s*hidden|aria-hidden\s*=\s*["']true/i.test(
          cls,
        )
      ) {
        observation.hiddenInformation.push(
          `Link to "${$(el).text().trim().slice(0, 60) || $(el).attr("href")}" is visually hidden from sighted users.`,
        );
      }
    });
  }

  const unique = (list: string[]) => [...new Set(list)].slice(0, 25);
  observation.confirmshaming = unique(observation.confirmshaming);
  observation.forcedAction = unique(observation.forcedAction);
  observation.visualInterference = unique(observation.visualInterference);
  observation.disguisedAds = unique(observation.disguisedAds);
  observation.preselection = unique(observation.preselection);
  observation.roachMotel = unique(observation.roachMotel);
  observation.urgentLanguage = unique(observation.urgentLanguage);
  observation.misleadingHierarchy = unique(observation.misleadingHierarchy);
  observation.hiddenInformation = unique(observation.hiddenInformation);

  const penalty =
    observation.confirmshaming.length * 18 +
    observation.misleadingHierarchy.length * 14 +
    observation.preselection.length * 12 +
    observation.hiddenInformation.length * 10 +
    observation.visualInterference.length * 8 +
    observation.roachMotel.length * 8 +
    observation.forcedAction.length * 6 +
    observation.urgentLanguage.length * 4 +
    observation.disguisedAds.length * 2;

  observation.score = Math.max(0, Math.min(100, 100 - penalty));
  return observation;
}
