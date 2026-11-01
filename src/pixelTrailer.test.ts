import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  PIXEL_HEIGHT,
  PIXEL_SCENES,
  PIXEL_TOTAL_MS,
  PIXEL_WIDTH,
  pixelClock,
  pixelSceneAt,
} from "./shared/pixelTrailer";
import { LOCALES, translate } from "./i18n";

/*
 * The trailer is a canvas, so what a test can hold without a browser is its
 * timeline and its copy. Both are the parts that go wrong quietly: a scene
 * whose duration is edited out of the total makes the timecode lie, and a
 * caption missing from one language renders as the key itself on a page that
 * is otherwise translated.
 */

describe("pixel trailer timeline", () => {
  it("has one scene per step it claims to show", () => {
    assert.equal(PIXEL_SCENES.length, 10);
  });

  it("sums its scenes into the total it reports", () => {
    const sum = PIXEL_SCENES.reduce((total, scene) => total + scene.ms, 0);
    assert.equal(PIXEL_TOTAL_MS, sum);
  });

  it("gives every scene long enough to read its note", () => {
    for (const [at, scene] of PIXEL_SCENES.entries()) {
      assert.ok(
        scene.ms >= 4000,
        `scene ${at} is only ${scene.ms}ms, which is not time to read a sentence`,
      );
    }
  });

  it("maps a moment to the scene it belongs to", () => {
    assert.deepEqual(pixelSceneAt(0), { index: 0, progress: 0 });
    const second = PIXEL_SCENES[1]?.ms ?? 0;
    const middle = pixelSceneAt((PIXEL_SCENES[0]?.ms ?? 0) + second / 2);
    assert.equal(middle.index, 1);
    assert.ok(Math.abs(middle.progress - 0.5) < 1e-9);
  });

  it("clamps at both ends rather than wrapping", () => {
    assert.deepEqual(pixelSceneAt(-1), { index: 0, progress: 0 });
    assert.deepEqual(pixelSceneAt(PIXEL_TOTAL_MS + 30_000), {
      index: PIXEL_SCENES.length - 1,
      progress: 1,
    });
  });

  it("prints a timecode a viewer can read", () => {
    assert.equal(pixelClock(0), "00:00");
    assert.equal(pixelClock(9_400), "00:09");
    assert.equal(pixelClock(65_000), "01:05");
    assert.equal(pixelClock(-500), "00:00");
    assert.equal(pixelClock(Number.NaN), "00:00");
    assert.equal(pixelClock(3_600_000), "60:00");
  });

  it("keeps the frame 16:9, so the stage letterboxes nothing", () => {
    assert.equal(PIXEL_WIDTH / PIXEL_HEIGHT, 16 / 9);
  });
});

describe("pixel trailer copy", () => {
  it("has a title and a note for every scene in every language", () => {
    for (const locale of LOCALES) {
      for (let at = 0; at < PIXEL_SCENES.length; at += 1) {
        for (const kind of ["title", "note"] as const) {
          const key = `landing.pixel.scene.${at}.${kind}`;
          const value = translate(locale.id, key);
          assert.notEqual(value, key, `${locale.id}: ${key} is missing`);
          assert.ok(value.trim().length > 0, `${locale.id}: ${key} is blank`);
        }
      }
    }
  });

  it("labels the player in every language", () => {
    for (const locale of LOCALES) {
      for (const key of [
        "landing.pixel.label",
        "landing.pixel.play",
        "landing.pixel.pause",
        "landing.pixel.restart",
        "landing.pixel.chapter",
      ]) {
        const value = translate(locale.id, key);
        assert.notEqual(value, key, `${locale.id}: ${key} is missing`);
      }
    }
  });
});
