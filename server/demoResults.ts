export const DEMO_RESULT_TTL_MS = 30 * 60_000;
export const DEMO_RESULT_SWEEP_MS = 60_000;

export interface DemoResultRegistryOptions {
  ttlMs?: number;
  sweepIntervalMs?: number;
  now?: () => number;
}

/**
 * In-memory ids of finished demo audits whose records stay readable without a
 * token for a short window.
 *
 * Entries expire after `ttlMs`. An expired entry is removed when it is looked
 * up, when a new entry is added, and by a periodic sweep so abandoned ids do
 * not stay in memory forever.
 */
export class DemoResultRegistry {
  private readonly issuedAt = new Map<string, number>();
  private readonly ttlMs: number;
  private readonly sweepIntervalMs: number;
  private readonly now: () => number;

  constructor(options: DemoResultRegistryOptions = {}) {
    this.ttlMs = options.ttlMs ?? DEMO_RESULT_TTL_MS;
    this.sweepIntervalMs = options.sweepIntervalMs ?? DEMO_RESULT_SWEEP_MS;
    this.now = options.now ?? Date.now;
  }

  get size(): number {
    return this.issuedAt.size;
  }

  set(id: string, issuedAt = this.now()): void {
    this.prune(issuedAt);
    this.issuedAt.set(id, issuedAt);
  }

  has(id: string, now = this.now()): boolean {
    const issuedAt = this.issuedAt.get(id);
    if (issuedAt === undefined) return false;
    if (now - issuedAt > this.ttlMs) {
      this.issuedAt.delete(id);
      return false;
    }
    return true;
  }

  prune(now = this.now()): number {
    let removed = 0;
    for (const [id, issuedAt] of this.issuedAt) {
      if (now - issuedAt > this.ttlMs) {
        this.issuedAt.delete(id);
        removed += 1;
      }
    }
    return removed;
  }

  startSweeping(): () => void {
    const timer = setInterval(() => this.prune(), this.sweepIntervalMs);
    timer.unref();
    return () => clearInterval(timer);
  }
}
