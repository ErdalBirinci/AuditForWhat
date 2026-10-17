import { FRAMEWORKS } from "../../server/engine/frameworks.js";
import type { FrameworkDef, Region } from "../types";

/**
 * Which instruments two signals place inside the binding circle.
 *
 * The register above states a count; this is the same claim made personal —
 * two questions, then the engine's own territoriality data does the rest.
 * The rule is the one every dossier states: an instrument is binding where
 * the service is established in, or subject to the jurisdiction of, the
 * enacting authority. Establishment is the hosting country; jurisdiction is
 * where the service is offered.
 *
 * It is a pre-assessment, not a measurement. The engine's real triggers are
 * finer than two signals can be — CCPA turns on revenue and data volumes,
 * LGPD Art. 3 on offering to individuals in Brazil, GDPR Art. 3(2) on
 * targeting — and those are verified by evidence in a real audit, not by a
 * dropdown. The copy says so next to the result.
 */
export interface BindingPreview {
  binding: FrameworkDef[];
  excluded: FrameworkDef[];
}

export function bindingPreview(input: {
  hosting: Region;
  served: Region[];
}): BindingPreview {
  const servedSet = new Set(input.served);
  const binding: FrameworkDef[] = [];
  const excluded: FrameworkDef[] = [];
  for (const framework of Object.values(FRAMEWORKS)) {
    const binds = framework.homeRegions.some(
      (region) => region === input.hosting || servedSet.has(region),
    );
    (binds ? binding : excluded).push(framework);
  }
  return { binding, excluded };
}
