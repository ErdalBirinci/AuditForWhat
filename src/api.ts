import type { AuditEvent, AuditResult, DossierSection } from "./types";
import type { Locale } from "./i18n";

export interface AuditSummary {
  id: string;
  target: string;
  canonicalUrl: string;
  finishedAt: string;
  durationMs: number;
  score: number;
  verdict: AuditResult["scorecard"]["verdict"];
  hostingRegion: AuditResult["territoriality"]["hostingRegion"];
  bindingFrameworks: number;
  engine: AuditResult["engine"]["primary"];
}

export interface RemediationSection {
  heading: string;
  body: string[];
  code?: string;
  language?: string;
}

export interface RemediationDoc {
  id: string;
  title: string;
  subtitle: string;
  sections: RemediationSection[];
  notices: string[];
}

export interface HealthInfo {
  ok: boolean;
  version: string;
  engine: { analysis: string; remote: boolean };
  crawl: { maxPages: number; maxDepth: number; userAgent: string };
}

export class ApiError extends Error {
  constructor(message: string, readonly status?: number) {
    super(message);
    this.name = "ApiError";
  }
}

async function json<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, init);
  } catch {
    throw new ApiError("network");
  }
  if (!response.ok) {
    let message = `HTTP ${response.status}`;
    try {
      const body = (await response.json()) as { error?: string };
      if (body.error) message = body.error;
    } catch {
      /* the response was not JSON */
    }
    throw new ApiError(message, response.status);
  }
  return (await response.json()) as T;
}

export const api = {
  health: () => json<HealthInfo>("/api/health"),
  listAudits: () => json<AuditSummary[]>("/api/audits"),
  getAudit: (id: string) => json<AuditResult>(`/api/audits/${encodeURIComponent(id)}`),

  verifyEvidence: (id: string) =>
    json<{
      auditId: string;
      chain: { ok: boolean; brokenAt: number | null; reason: string | null };
      rootMatches: boolean;
      seal: Record<string, unknown>;
      instructions: string;
    }>(`/api/audits/${encodeURIComponent(id)}/evidence/verify`),

  remediation: (id: string, body: Record<string, unknown>) =>
    json<{ doc: RemediationDoc; sourceAudit: string | null; personalised: boolean }>(
      `/api/remediation/${encodeURIComponent(id)}`,
      { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) },
    ),

  /**
   * Run an audit, consuming the server's event stream.
   *
   * The server speaks SSE over a POST response because the request carries a
   * body, so this reads the stream directly rather than using EventSource.
   */
  async runAudit(
    url: string,
    operator: string | null,
    handlers: {
      onEvent: (event: AuditEvent) => void;
      signal?: AbortSignal;
      locale: Locale;
    },
  ): Promise<void> {
    let response: Response;
    try {
      response = await fetch("/api/audits", {
        method: "POST",
        headers: { "content-type": "application/json", "accept-language": handlers.locale },
        body: JSON.stringify({ url, operator }),
        signal: handlers.signal,
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      throw new ApiError("network");
    }

    if (!response.ok || !response.body) {
      let message = `HTTP ${response.status}`;
      try {
        const body = (await response.json()) as { error?: string };
        if (body.error) message = body.error;
      } catch {
        /* not JSON */
      }
      throw new ApiError(message, response.status);
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";

    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      // Frames are separated by a blank line; anything before it that is not a
      // comment is one JSON event.
      const frames = buffer.split("\n\n");
      buffer = frames.pop() ?? "";
      for (const frame of frames) {
        for (const line of frame.split("\n")) {
          if (!line.startsWith("data:")) continue;
          const payload = line.slice(5).trim();
          if (!payload) continue;
          try {
            handlers.onEvent(JSON.parse(payload) as AuditEvent);
          } catch {
            /* a malformed frame should not stop the stream */
          }
        }
      }
    }
  },
};

export type { DossierSection };
