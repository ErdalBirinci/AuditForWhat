import assert from "node:assert/strict";
import { after, describe, it } from "node:test";
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

/**
 * The record of what a dossier refused, and how long it keeps it.
 *
 * The refusals this file holds are the only trace of a restore attempt that
 * failed, so the properties that matter are the boring ones: a note is written
 * where the dossier can be handed it back, the cap drops the oldest rather than
 * the newest, an unusable id writes nothing, and a cleared store does not leave
 * a client's file names lying about.
 *
 * Its own directory, set before the module loads, because the module reads its
 * environment once — and because a suite that forgot this would file its
 * fixtures among the operator's real notes, which is how the captures suite
 * earned the same warning.
 */
const dataDir = mkdtempSync(join(tmpdir(), "c4w-notes-"));
process.env.SA_PERSIST = "1";
process.env.SA_RESTORE_NOTES_DIR = join(dataDir, "restore-notes");

const {
  MAX_RESTORE_NOTES,
  forgetRestoreNotes,
  readRestoreRefusals,
  recordRestoreRefusal,
} = await import("./restoreNotes.js");

const ID = "audit_notes_case";

after(() => rmSync(dataDir, { recursive: true, force: true }));

describe("restore refusals", () => {
  it("hands a refusal back with the dossier it was aimed at", () => {
    recordRestoreRefusal(
      ID,
      "000-aaaaaaaa.png",
      "The image was altered after it was captured.",
      new Date("2026-10-29T09:00:00.000Z"),
    );
    const notes = readRestoreRefusals(ID);
    assert.equal(notes.length, 1);
    assert.equal(notes[0]?.file, "000-aaaaaaaa.png");
    assert.equal(notes[0]?.at, "2026-10-29T09:00:00.000Z");
    assert.match(notes[0]?.reason ?? "", /altered after it was captured/);
  });

  it("reads them newest first, the way a report prints them", () => {
    const id = "audit_notes_order";
    recordRestoreRefusal(
      id,
      "a.png",
      "first",
      new Date("2026-10-01T10:00:00Z"),
    );
    recordRestoreRefusal(
      id,
      "b.png",
      "second",
      new Date("2026-10-02T10:00:00Z"),
    );
    assert.deepEqual(
      readRestoreRefusals(id).map((note) => note.file),
      ["b.png", "a.png"],
    );
  });

  it("keeps the newest when the cap is reached, not the oldest", () => {
    const id = "audit_notes_cap";
    const total = MAX_RESTORE_NOTES + 5;
    for (let index = 0; index < total; index += 1) {
      recordRestoreRefusal(
        id,
        `${index}.png`,
        "refused",
        new Date(Date.UTC(2026, 0, 1, 0, index)),
      );
    }
    const notes = readRestoreRefusals(id);
    assert.equal(notes.length, MAX_RESTORE_NOTES);
    // The five pushed out are the five written first, and the newest survives:
    // a cap that dropped from the other end would forget the attempt a reader
    // is looking for.
    assert.equal(notes.at(-1)?.file, `${total - MAX_RESTORE_NOTES}.png`);
    assert.equal(notes[0]?.file, `${total - 1}.png`);
  });

  it("refuses to write a note for an id the store would not accept", () => {
    // A path, a traversal and an empty string: all three would become a file
    // name, so none of them may reach the disk.
    for (const id of ["../escape", "with/slash", ""]) {
      assert.equal(recordRestoreRefusal(id, "a.png", "reason"), null);
    }
    assert.equal(readRestoreRefusals("../escape").length, 0);
  });

  it("writes the note to disk, so it outlives the process", () => {
    const id = "audit_notes_disk";
    recordRestoreRefusal(
      id,
      "000-worker.png",
      "reason",
      new Date("2026-10-29T09:00:00Z"),
    );
    const file = join(dataDir, "restore-notes", `${id}.json`);
    assert.equal(existsSync(file), true);
    const stored = JSON.parse(readFileSync(file, "utf8")) as { file: string }[];
    assert.equal(stored.length, 1);
    assert.equal(stored[0]?.file, "000-worker.png");
  });

  it("costs the notes in a corrupt file, and nothing else", () => {
    const id = "audit_notes_corrupt";
    recordRestoreRefusal(id, "000-a.png", "reason");
    writeFileSync(join(dataDir, "restore-notes", `${id}.json`), "{not json");
    // A fresh id reads from disk; this one is cached, so the module must survive
    // the same file being unreadable on the next start rather than throwing.
    assert.equal(readRestoreRefusals("audit_notes_never_written").length, 0);
    assert.doesNotThrow(() => readRestoreRefusals(id));
  });

  it("takes the notes with the audit when it is deleted", () => {
    const id = "audit_notes_forget";
    recordRestoreRefusal(id, "000-a.png", "reason");
    assert.equal(readRestoreRefusals(id).length, 1);
    forgetRestoreNotes(id);
    assert.equal(readRestoreRefusals(id).length, 0);
    assert.equal(
      existsSync(join(dataDir, "restore-notes", `${id}.json`)),
      false,
    );
  });
});
