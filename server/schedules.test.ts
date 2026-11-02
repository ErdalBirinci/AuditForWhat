import assert from "node:assert/strict";
import { describe, it } from "node:test";

/**
 * The schedule store writes `data/schedules.json` on every mutation, and the
 * test process shares its working directory with whatever dev server the
 * operator has running: a test that persisted would arm real runs against
 * real hosts from someone's live data file. Memory-only before anything
 * imports the store, hence the dynamic import.
 */
process.env.SA_PERSIST = "0";

const rules = await import("./schedules.js");

describe("schedule interval rules", () => {
  it("accepts whole hours inside the bounds", () => {
    assert.equal(rules.normalizeInterval(1), 1);
    assert.equal(rules.normalizeInterval(24), 24);
    assert.equal(rules.normalizeInterval(720), 720);
  });

  it("rejects everything else with one uniform answer", () => {
    // The shape of the rejection matters: every caller turns this null into
    // a single readable message, so the four failure modes must not leak.
    for (const bad of [
      0,
      -3,
      721,
      1.5,
      Number.NaN,
      "24",
      null,
      undefined,
      {},
    ]) {
      assert.equal(
        rules.normalizeInterval(bad),
        null,
        `accepted ${String(bad)}`,
      );
    }
  });

  it("arms the next run exactly one interval from now", () => {
    const now = Date.UTC(2026, 0, 1, 12, 0, 0);
    assert.equal(rules.dueAt(now, 24), "2026-01-02T12:00:00.000Z");
    assert.equal(rules.dueAt(now, 1), "2026-01-01T13:00:00.000Z");
  });
});

describe("due predicates", () => {
  const base = {
    id: "sched_x",
    target: "https://example.com",
    operator: null,
    intervalHours: 24,
    nextRunAt: "2026-01-02T00:00:00.000Z",
    lastRunAt: null,
    lastResultId: null,
    lastOutcome: null,
    lastError: null,
  };

  it("is due only when armed and the moment has passed", () => {
    const armed = { ...base, enabled: true };
    const after = Date.parse("2026-01-02T00:00:00.001Z");
    const before = Date.parse("2026-01-01T23:59:59.999Z");

    assert.equal(rules.isDue(armed, after), true);
    assert.equal(rules.isDue(armed, before), false);
    // A paused schedule is never due, however long it has sat.
    assert.equal(rules.isDue({ ...base, enabled: false }, after), false);
  });

  it("picks the earliest due schedule and skips paused ones", () => {
    const now = Date.parse("2026-01-02T00:00:00.000Z");
    const { createSchedule, nextDue, deleteSchedule } = rules;

    const late = createSchedule({
      url: "https://late.example",
      intervalHours: 24,
      operator: null,
    }).schedule!;
    const early = createSchedule({
      url: "https://early.example",
      intervalHours: 6,
      operator: null,
    }).schedule!;
    const paused = createSchedule({
      url: "https://paused.example",
      intervalHours: 6,
      operator: null,
    }).schedule!;

    // Backdate them distinctly: paused is earliest, so while armed it wins.
    late.nextRunAt = "2026-01-01T12:00:00.000Z";
    early.nextRunAt = "2026-01-01T06:00:00.000Z";
    paused.nextRunAt = "2026-01-01T00:00:00.000Z";

    assert.equal(nextDue(now)?.id, paused.id, "the earliest armed run wins");
    rules.updateSchedule(paused.id, { enabled: false });
    assert.equal(
      nextDue(now)?.id,
      early.id,
      "a paused schedule is skipped however long it has sat",
    );

    deleteSchedule(late.id);
    deleteSchedule(early.id);
    deleteSchedule(paused.id);
    assert.equal(nextDue(now), null);
  });
});

describe("recordRun", () => {
  it("advances the clock after a failure too", () => {
    const before = Date.now();
    const { schedule } = rules.createSchedule({
      url: "https://run.example",
      intervalHours: 24,
      operator: null,
    });
    assert.ok(schedule);

    rules.recordRun(schedule.id, { error: "dns failure" });
    const stored = rules.getSchedule(schedule.id)!;

    assert.equal(stored.lastOutcome, "failed");
    assert.equal(stored.lastError, "dns failure");
    assert.equal(stored.lastResultId, null);
    // The point of the whole design: a down host does not get retried in a
    // tight loop. The next attempt is one full interval away.
    const next = Date.parse(stored.nextRunAt);
    assert.ok(
      next >= before + 24 * 3_600_000,
      "next run armed one interval ahead",
    );
    assert.ok(next < Date.now() + 24 * 3_600_000 + 5_000);

    rules.deleteSchedule(schedule.id);
  });

  it("records a success against the schedule it ran for", () => {
    const { schedule } = rules.createSchedule({
      url: "https://ok.example",
      intervalHours: 6,
      operator: null,
    });
    assert.ok(schedule);

    rules.recordRun(schedule.id, { resultId: "audit_abc" });
    const stored = rules.getSchedule(schedule.id)!;

    assert.equal(stored.lastOutcome, "ok");
    assert.equal(stored.lastResultId, "audit_abc");
    assert.equal(stored.lastError, null);

    rules.deleteSchedule(schedule.id);
  });
});

describe("POST/PATCH/DELETE /api/schedules", () => {
  it("runs the full lifecycle against the route table that ships", async () => {
    const { serve } = await import("./testkit.js");
    const { base, close } = await serve();
    try {
      const list = () =>
        fetch(`${base}/api/schedules`).then(
          (r) => r.json() as Promise<Array<Record<string, unknown>>>,
        );

      // Memory-only process: whatever lives in data/ must not appear here.
      assert.deepEqual(await list(), []);

      const created = await fetch(`${base}/api/schedules`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          url: "https://shop.example",
          intervalHours: 24,
        }),
      });
      assert.equal(created.status, 201);
      const schedule = (await created.json()) as Record<string, unknown>;
      assert.match(String(schedule.id), /^sched_/);
      assert.equal(schedule.enabled, true);
      assert.equal(schedule.intervalHours, 24);
      assert.ok(Number.isNaN(Date.parse(String(schedule.nextRunAt))) === false);

      // One schedule per target: arming the same host again retunes rather
      // than duplicates, so the operator never meets two clocks for one job.
      const retuned = await fetch(`${base}/api/schedules`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          url: "https://shop.example",
          intervalHours: 168,
        }),
      });
      assert.equal(retuned.status, 201);
      const same = (await retuned.json()) as Record<string, unknown>;
      assert.equal(same.id, schedule.id);
      assert.equal(same.intervalHours, 168);

      // Bad input gets a message that says which knob was wrong.
      const badInterval = await fetch(`${base}/api/schedules`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          url: "https://other.example",
          intervalHours: 0.5,
        }),
      });
      assert.equal(badInterval.status, 400);
      assert.match(
        String(((await badInterval.json()) as { error: string }).error),
        /whole number of hours/,
      );

      const badHost = await fetch(`${base}/api/schedules`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: "javascript:alert(1)", intervalHours: 24 }),
      });
      assert.equal(badHost.status, 400);

      // Pause, then resume: the response is the new state, not an ack.
      const paused = await fetch(`${base}/api/schedules/${schedule.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled: false }),
      });
      assert.equal(paused.status, 200);
      assert.equal(
        ((await paused.json()) as { enabled: boolean }).enabled,
        false,
      );

      const wrongInterval = await fetch(
        `${base}/api/schedules/${schedule.id}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ intervalHours: 9999 }),
        },
      );
      assert.equal(wrongInterval.status, 400);

      const missing = await fetch(`${base}/api/schedules/sched_nope`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled: false }),
      });
      assert.equal(missing.status, 404);

      const deleted = await fetch(`${base}/api/schedules/${schedule.id}`, {
        method: "DELETE",
      });
      assert.equal(deleted.status, 200);
      assert.deepEqual(await list(), []);

      const gone = await fetch(`${base}/api/schedules/${schedule.id}`, {
        method: "DELETE",
      });
      assert.equal(gone.status, 404);
    } finally {
      await close();
    }
  });
});

describe("the obligation list stays bounded", () => {
  it("refuses schedule number 51 but retunes the ones it already holds", () => {
    const created: string[] = [];
    try {
      for (let i = 0; i < rules.MAX_SCHEDULES; i++) {
        const result = rules.createSchedule({
          url: `https://t${i}.example`,
          intervalHours: 24,
          operator: null,
        });
        assert.ok(result.schedule, `schedule ${i} should arm`);
        created.push(result.schedule.id);
      }

      const overflow = rules.createSchedule({
        url: "https://one-more.example",
        intervalHours: 24,
        operator: null,
      });
      assert.equal(overflow.schedule, undefined);
      assert.match(String(overflow.error), /At most 50/);

      // Retuning an existing target is not growth and must not be caught
      // by the cap — it is the same obligation, pointed at a new interval.
      const retune = rules.createSchedule({
        url: "https://t0.example",
        intervalHours: 6,
        operator: null,
      });
      assert.ok(retune.schedule);
      assert.equal(retune.schedule.intervalHours, 6);
      assert.equal(rules.listSchedules().length, rules.MAX_SCHEDULES);
    } finally {
      for (const id of created) rules.deleteSchedule(id);
    }
  });
});
