import { validEmail } from "../src/shared/url.js";
import type { ProviderIdentity } from "./types.js";

/**
 * The organisation a statement is filed by, read off a request.
 *
 * Two shapes, because two callers exist: a console form that sends the name and
 * an optional address as JSON, and a script that wants to send a bare string.
 * Both end up as the same pair on the record.
 *
 * Why this is not derived from the target: a statement names the party that is
 * answerable for the service, and a crawler cannot know that. The imprint page
 * gives a company name often enough to be tempting, and wrong often enough —
 * a group's operating entity, a brand, a hosting provider's boilerplate — that a
 * legal document built from it would be a guess printed as a fact. So the
 * operator says it, per audit, and the document repeats it.
 */
export const MAX_PROVIDER_NAME = 160;

export interface ParsedProvider {
  provider: ProviderIdentity | null;
  error: string | null;
}

export function parseProvider(input: unknown): ParsedProvider {
  if (input === undefined || input === null || input === "") {
    return { provider: null, error: null };
  }

  if (typeof input === "string") {
    const name = input.trim();
    if (!name) return { provider: null, error: null };
    if (name.length > MAX_PROVIDER_NAME) {
      return {
        provider: null,
        error: `A provider name must be at most ${MAX_PROVIDER_NAME} characters.`,
      };
    }
    return { provider: { name, contactEmail: null }, error: null };
  }

  if (typeof input !== "object" || Array.isArray(input)) {
    return {
      provider: null,
      error: "provider must be a name or an object carrying a name.",
    };
  }

  const row = input as { name?: unknown; contactEmail?: unknown };
  const name = typeof row.name === "string" ? row.name.trim() : "";
  if (!name) {
    // Rejected rather than ignored: a request that meant to name the party and
    // sent an empty string must not quietly produce a document about the
    // auditor instead, which is exactly the mix-up this field exists to end.
    return {
      provider: null,
      error: "provider.name is required when provider is an object.",
    };
  }
  if (name.length > MAX_PROVIDER_NAME) {
    return {
      provider: null,
      error: `A provider name must be at most ${MAX_PROVIDER_NAME} characters.`,
    };
  }

  const rawEmail =
    typeof row.contactEmail === "string" ? row.contactEmail.trim() : "";
  if (rawEmail && !validEmail(rawEmail)) {
    return {
      provider: null,
      error: "provider.contactEmail is not an address.",
    };
  }

  return { provider: { name, contactEmail: rawEmail || null }, error: null };
}
