import { config } from "./config.js";

/**
 * How many audits run at once, and what happens to the rest.
 *
 * An audit is not a request. It is a crawl, a browser session and a few
 * minutes of wall clock, and every caller that arrived got one immediately —
 * the route handed the work straight to `runAudit`, so ten callers meant ten
 * concurrent crawls and ten browser tabs on one machine. The failure is not a
 * tidy 500: it is a swapping host whose every audit times out and reports the
 * target as unreachable.
 *
 * So audits go through a queue with a fixed number of slots. A caller past the
 * concurrency limit waits its turn and is told where it is in the line; past
 * `maxQueued` the answer is 429 and a number, which is a limit the operator
 * can act on rather than a hang. The scheduler uses the same queue, so an
 * interval firing while three audits are running queues instead of stacking on
 * top of them.
 *
 * This is one process's queue. Running two instances runs two queues — that is
 * the honest scope, and the reason the deployment docs describe one container
 * per operator rather than a fleet.
 */

export class QueueFullError extends Error {
  readonly code = "queue-full";

  constructor(readonly depth: number) {
    super(
      `The audit queue is full (${depth} waiting). Let the running audits finish and try again.`,
    );
    this.name = "QueueFullError";
  }
}

interface Waiting {
  position: number;
  start: () => void;
  cancel: (error: Error) => void;
}

export interface QueueTicket {
  /** How many audits were ahead of this one when it was enqueued. */
  position: number;
  /** True when it had to wait at all. */
  waited: boolean;
}

export class AuditQueue {
  private running = 0;
  private readonly waiting: Waiting[] = [];

  constructor(
    private readonly concurrency: number,
    private readonly maxQueued: number,
  ) {}

  get snapshot(): { running: number; queued: number; concurrency: number } {
    return {
      running: this.running,
      queued: this.waiting.length,
      concurrency: this.concurrency,
    };
  }

  /** Whether one more audit would be accepted right now. */
  hasRoom(): boolean {
    return (
      this.running < this.concurrency || this.waiting.length < this.maxQueued
    );
  }

  /**
   * Run `job` when a slot is free.
   *
   * The slot is released in a `finally`, so a job that throws cannot leak the
   * concurrency budget — the difference between a queue and a queue that
   * slowly stops working.
   *
   * `signal` exists for the caller whose browser went away while queued: the
   * entry is pulled out of the line and the promise rejects, instead of an
   * abandoned audit starting minutes later into a closed response.
   */
  async run<T>(
    job: (ticket: QueueTicket) => Promise<T>,
    signal?: AbortSignal,
  ): Promise<T> {
    const ticket = await this.acquire(signal);
    try {
      return await job(ticket);
    } finally {
      this.release();
    }
  }

  private acquire(signal?: AbortSignal): Promise<QueueTicket> {
    if (signal?.aborted) {
      const abort = new Error("aborted");
      abort.name = "AbortError";
      return Promise.reject(abort);
    }

    if (this.running < this.concurrency) {
      this.running += 1;
      return Promise.resolve({ position: 0, waited: false });
    }
    if (this.waiting.length >= this.maxQueued) {
      return Promise.reject(new QueueFullError(this.waiting.length));
    }

    const position = this.waiting.length + 1;
    return new Promise<QueueTicket>((resolve, reject) => {
      let settled = false;
      const entry: Waiting = {
        position,
        start: () => {
          if (settled) return;
          settled = true;
          signal?.removeEventListener("abort", onAbort);
          // The slot is taken here, by the dequeuing side, so `release` in
          // `run` always pairs with a slot that was actually held.
          this.running += 1;
          resolve({ position, waited: true });
        },
        cancel: (error) => {
          if (settled) return;
          settled = true;
          reject(error);
        },
      };
      const onAbort = () => {
        const index = this.waiting.indexOf(entry);
        if (index >= 0) this.waiting.splice(index, 1);
        const abort = new Error("aborted");
        abort.name = "AbortError";
        entry.cancel(abort);
      };
      signal?.addEventListener("abort", onAbort, { once: true });
      this.waiting.push(entry);
    });
  }

  private release(): void {
    this.running = Math.max(0, this.running - 1);
    const next = this.waiting.shift();
    if (!next) return;
    next.start();
  }
}

export const auditQueue = new AuditQueue(
  config.queue.concurrency,
  config.queue.maxQueued,
);
