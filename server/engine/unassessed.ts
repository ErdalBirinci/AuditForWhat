/**
 * Instruments that are not in force yet.
 *
 * This is no longer a list of things the auditor declines to assess. Every
 * instrument that binds a website today has controls in the table; what is left
 * here is law that has not been enacted or has not started to apply, and a duty
 * that does not exist cannot be scored without inventing it. The register is
 * kept so a reader can see the auditor is watching these, and each entry says
 * what happens if it does come into force.
 */
export interface UnassessedRegime {
  id: string;
  name: string;
  jurisdiction: string;
  /** in-force: binding today; pending: enacted or proposed but not yet binding. */
  status: "in-force" | "pending" | "voluntary";
  citation: string;
  reason: string;
}

export const UNASSESSED: UnassessedRegime[] = [
  {
    id: "eprivacy-regulation",
    name: "ePrivacy Regulation",
    jurisdiction: "European Union",
    status: "pending",
    citation: "Proposal COM(2017) 10",
    reason:
      "Still not adopted. The Directive and its national transpositions bind today and carry the consent controls; the Regulation would replace them, and the same readings would apply with a new citation.",
  },
  {
    id: "us-federal-privacy",
    name: "US federal comprehensive privacy statute",
    jurisdiction: "United States",
    status: "pending",
    citation:
      "American Privacy Rights Act (discussion draft); no enacted statute",
    reason:
      "No federal comprehensive law exists. The state acts bind today and are scored, and the federal readiness question is recorded as a control rather than as a duty.",
  },
  {
    id: "ai-act-annex-i",
    name: "AI Act Annex I product rules",
    jurisdiction: "European Union",
    status: "pending",
    citation:
      "Regulation (EU) 2024/1689, Annex I, as rescheduled by Regulation (EU) 2026/1744",
    reason:
      "The Annex I product-safety track applies from 2 August 2028. The Art. 50 and deployer duties that bind today are scored, and this entry states the date rather than implying the whole Act is deferred.",
  },
];

/** The sentence the dossier prints above the register. */
export const UNASSESSED_NOTE =
  "Instruments in this register are not in force yet, so there is no duty to score. They are listed with their dates so a reader can see what the auditor is watching and when the next wave of controls becomes binding.";
