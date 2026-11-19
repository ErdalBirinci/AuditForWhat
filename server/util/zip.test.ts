import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createZip, crc32 } from "./zip.js";

/** Read back what we wrote, with the same offsets a ZIP reader uses. */
function readZip(buffer: Buffer): { name: string; data: Buffer }[] {
  const out: { name: string; data: Buffer }[] = [];
  let offset = 0;
  while (
    offset + 30 <= buffer.length &&
    buffer.readUInt32LE(offset) === 0x04034b50
  ) {
    const method = buffer.readUInt16LE(offset + 8);
    const size = buffer.readUInt32LE(offset + 18);
    const nameLength = buffer.readUInt16LE(offset + 26);
    const extraLength = buffer.readUInt16LE(offset + 28);
    assert.equal(method, 0, "entries are stored, not deflated");
    const name = buffer
      .subarray(offset + 30, offset + 30 + nameLength)
      .toString("utf8");
    const start = offset + 30 + nameLength + extraLength;
    out.push({ name, data: buffer.subarray(start, start + size) });
    offset = start + size;
  }
  return out;
}

describe("createZip", () => {
  it("writes the signature a reader looks for", () => {
    const zip = createZip([{ name: "a.txt", data: "hello" }]);
    assert.equal(zip.readUInt32LE(0), 0x04034b50);
    // The end-of-central-directory record is the last 22 bytes when there is
    // no comment, and it is what tells a reader where the directory starts.
    assert.equal(zip.readUInt32LE(zip.length - 22), 0x06054b50);
    assert.equal(zip.readUInt16LE(zip.length - 12), 1, "one entry");
  });

  it("round-trips names and bytes, including non-ASCII names", () => {
    const entries = [
      { name: "manifest.json", data: '{"ok":true}' },
      { name: "captures/001.png", data: Buffer.from([0x89, 0x50, 0x4e, 0x47]) },
      { name: "doğrulama/not.txt", data: "merhaba" },
    ];
    const parsed = readZip(createZip(entries));
    assert.deepEqual(
      parsed.map((entry) => entry.name),
      entries.map((entry) => entry.name),
    );
    for (const [index, entry] of entries.entries()) {
      const original =
        typeof entry.data === "string" ? Buffer.from(entry.data) : entry.data;
      assert.deepEqual(parsed[index]?.data, original);
    }
  });

  it("computes the standard CRC-32 of a known string", () => {
    // The value every CRC-32 table agrees on, so a table built wrong is caught
    // here rather than by a client whose archive will not open.
    assert.equal(crc32(Buffer.from("123456789")), 0xcbf43926);
  });

  it("writes an empty archive as a valid, empty directory", () => {
    const zip = createZip([]);
    assert.equal(zip.length, 22);
    assert.equal(zip.readUInt16LE(zip.length - 12), 0);
  });
});
