import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { config } from "./config.js";

/**
 * Operator alert settings.
 *
 * The webhook used to be an environment variable and nothing else: changing it
 * meant a redeploy, and an operator could not tell whether the engine had one
 * until they pressed a button and got a 400. These settings are additive — the
 * environment variable stays the fallback — and live on the data volume beside
 * the audit store rather than inside the sealed record.
 *
 * Notification preferences are stored here too. Every delivery path asks this
 * module first, so quiet hours and event switches are one rule instead of four
 * independent guesses.
 *
 *   SA_PERSIST=0    keep settings in memory only
 *   DATA_DIR        where the deployment keeps its data (default <cwd>/data)
 */

const persisted = process.env.SA_PERSIST !== "0";
const directory = join(
  process.env.DATA_DIR ?? join(process.cwd(), "data"),
  "alerts",
);
const file = join(directory, "settings.json");

export type AlertEvent =
  "regressions" | "newCritical" | "scoreDrop" | "dueSoon";

export interface AlertEvents {
  regressions: boolean;
  newCritical: boolean;
  scoreDrop: boolean;
  dueSoon: boolean;
}

export interface QuietHours {
  enabled: boolean;
  start: string;
  end: string;
}

export interface AlertPreferences {
  events: AlertEvents;
  quietHours: QuietHours;
}

export interface PublicAlertSettings extends AlertPreferences {
  configured: boolean;
  source: "settings" | "env" | null;
  hint: string | null;
}

interface StoredSettings extends AlertPreferences {
  webhookUrl: string | null;
}

const DEFAULT_EVENTS: AlertEvents = {
  regressions: true,
  newCritical: true,
  scoreDrop: true,
  dueSoon: true,
};

const DEFAULT_QUIET: QuietHours = {
  enabled: false,
  start: "22:00",
  end: "07:00",
};

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

function defaults(): StoredSettings {
  return {
    webhookUrl: null,
    events: { ...DEFAULT_EVENTS },
    quietHours: { ...DEFAULT_QUIET },
  };
}

let current: StoredSettings = defaults();

function isEventKey(key: string): key is AlertEvent {
  return key in DEFAULT_EVENTS;
}

function load(): void {
  if (!persisted || !existsSync(file)) return;
  try {
    const raw: unknown = JSON.parse(readFileSync(file, "utf8"));
    if (!raw || typeof raw !== "object") return;
    const row = raw as Record<string, unknown>;
    const next = defaults();
    if (typeof row.webhookUrl === "string" && row.webhookUrl.trim()) {
      next.webhookUrl = row.webhookUrl.trim();
    }
    if (row.events && typeof row.events === "object") {
      const events = row.events as Record<string, unknown>;
      for (const key of Object.keys(DEFAULT_EVENTS)) {
        if (isEventKey(key) && typeof events[key] === "boolean") {
          next.events[key] = events[key];
        }
      }
    }
    if (row.quietHours && typeof row.quietHours === "object") {
      const quiet = row.quietHours as Record<string, unknown>;
      if (typeof quiet.enabled === "boolean")
        next.quietHours.enabled = quiet.enabled;
      if (typeof quiet.start === "string" && TIME.test(quiet.start)) {
        next.quietHours.start = quiet.start;
      }
      if (typeof quiet.end === "string" && TIME.test(quiet.end)) {
        next.quietHours.end = quiet.end;
      }
    }
    current = next;
  } catch {
    // A corrupt settings file must not stop the engine from starting.
  }
}

function persist(): void {
  if (!persisted) return;
  try {
    mkdirSync(dirname(file), { recursive: true });
    const temp = `${file}.tmp`;
    writeFileSync(temp, JSON.stringify(current, null, 2));
    renameSync(temp, file);
  } catch {
    // The in-memory value stands even when the disk refuses the write.
  }
}

load();

/** Validate a webhook address, or clear it with `null` / an empty string. */
export function normalizeWebhookUrl(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== "string") {
    throw new Error("The webhook address must be text.");
  }
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (trimmed.length > 500) {
    throw new Error("The webhook address is too long.");
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error("The webhook address must be a valid URL.");
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new Error("The webhook address must start with https:// or http://.");
  }
  return trimmed;
}

export function effectiveWebhook(): string | null {
  const stored = current.webhookUrl?.trim();
  if (stored) return stored;
  const env = config.alerts.webhook.trim();
  return env || null;
}

function hintOf(url: string | null): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    const tail = url.slice(-4);
    return `${parsed.protocol}//${parsed.host}/…${tail}`;
  } catch {
    return "configured";
  }
}

export function publicAlertSettings(): PublicAlertSettings {
  const webhook = effectiveWebhook();
  return {
    configured: Boolean(webhook),
    source: current.webhookUrl ? "settings" : webhook ? "env" : null,
    hint: hintOf(webhook),
    events: { ...current.events },
    quietHours: { ...current.quietHours },
  };
}

export function getAlertSettings(): StoredSettings {
  return {
    webhookUrl: current.webhookUrl,
    events: { ...current.events },
    quietHours: { ...current.quietHours },
  };
}

export function updateAlertSettings(input: unknown): PublicAlertSettings {
  if (!input || typeof input !== "object") {
    throw new Error("Alert settings must be an object.");
  }
  const body = input as Record<string, unknown>;
  const next: StoredSettings = {
    webhookUrl: current.webhookUrl,
    events: { ...current.events },
    quietHours: { ...current.quietHours },
  };

  if ("webhookUrl" in body) {
    next.webhookUrl = normalizeWebhookUrl(body.webhookUrl);
  }
  if ("events" in body && body.events !== undefined) {
    if (!body.events || typeof body.events !== "object") {
      throw new Error("`events` must be an object of true/false switches.");
    }
    const events = body.events as Record<string, unknown>;
    for (const key of Object.keys(events)) {
      if (!isEventKey(key)) {
        throw new Error(`Unknown alert event "${key}".`);
      }
      if (typeof events[key] !== "boolean") {
        throw new Error(`The alert event "${key}" must be true or false.`);
      }
      next.events[key] = events[key] as boolean;
    }
  }
  if ("quietHours" in body && body.quietHours !== undefined) {
    if (!body.quietHours || typeof body.quietHours !== "object") {
      throw new Error("`quietHours` must be an object.");
    }
    const quiet = body.quietHours as Record<string, unknown>;
    if (quiet.enabled !== undefined) {
      if (typeof quiet.enabled !== "boolean") {
        throw new Error("`quietHours.enabled` must be true or false.");
      }
      next.quietHours.enabled = quiet.enabled;
    }
    for (const key of ["start", "end"] as const) {
      if (quiet[key] === undefined) continue;
      if (typeof quiet[key] !== "string" || !TIME.test(quiet[key])) {
        throw new Error("Quiet hours must be written as HH:MM.");
      }
      next.quietHours[key] = quiet[key];
    }
  }
  current = next;
  persist();
  return publicAlertSettings();
}

function minutesOf(hhmm: string): number {
  const [hours, minutes] = hhmm.split(":").map((part) => Number(part));
  return (hours ?? 0) * 60 + (minutes ?? 0);
}

/** True while the configured quiet window covers local server time. */
export function inQuietHours(now = new Date()): boolean {
  if (!current.quietHours.enabled) return false;
  const start = minutesOf(current.quietHours.start);
  const end = minutesOf(current.quietHours.end);
  if (start === end) return false;
  const at = now.getHours() * 60 + now.getMinutes();
  return start < end ? at >= start && at < end : at >= start || at < end;
}

/** One decision every delivery path asks before it sends anything. */
export function alertAllowed(
  event: AlertEvent,
  now = new Date(),
): { allowed: boolean; reason: string | null } {
  if (!current.events[event]) {
    return { allowed: false, reason: `the ${event} alert is turned off` };
  }
  if (inQuietHours(now)) {
    return { allowed: false, reason: "quiet hours are active" };
  }
  return { allowed: true, reason: null };
}

/** Test seam: forget the in-memory settings between cases in one process. */
export function resetAlertSettings(): void {
  current = defaults();
}
