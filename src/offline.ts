import {
  verdictLine,
  verifyOffline,
  type OfflineVerification,
} from "./lib/verifyOffline.js";

/**
 * The page wrapper around `verifyOffline`.
 *
 * Deliberately not React and not part of the application bundle: this page has
 * to keep working when the app it belongs to does not — an engine that has been
 * decommissioned, a bundle that failed to load, a reader who saved the page.
 * The verification itself is the tested module; this file only moves bytes from
 * a file input into it and answers in three states per check, never two.
 */

const fileInput = document.getElementById("file") as HTMLInputElement;
const keyInput = document.getElementById("key") as HTMLInputElement;
const runButton = document.getElementById("run") as HTMLButtonElement;
const drop = document.getElementById("drop") as HTMLDivElement;
const resultPanel = document.getElementById("result") as HTMLElement;
const verdict = document.getElementById("verdict") as HTMLParagraphElement;
const facts = document.getElementById("facts") as HTMLDListElement;
const problems = document.getElementById("problems") as HTMLUListElement;
const anchorNote = document.getElementById("anchor") as HTMLParagraphElement;

let selected: File | null = null;

function setSelected(file: File | null): void {
  selected = file;
  runButton.disabled = !file;
  if (file) {
    drop.textContent = `${file.name} · ${Math.max(1, Math.round(file.size / 1024))} KB`;
  }
}

fileInput.addEventListener("change", () => {
  setSelected(fileInput.files?.[0] ?? null);
});

for (const event of ["dragenter", "dragover"]) {
  drop.addEventListener(event, (e) => {
    e.preventDefault();
    drop.classList.add("dragging");
  });
}
for (const event of ["dragleave", "drop"]) {
  drop.addEventListener(event, (e) => {
    e.preventDefault();
    drop.classList.remove("dragging");
  });
}
drop.addEventListener("drop", (event) => {
  const file = (event as DragEvent).dataTransfer?.files?.[0] ?? null;
  if (file) setSelected(file);
});

function fact(label: string, value: string): void {
  const dt = document.createElement("dt");
  dt.textContent = label;
  const dd = document.createElement("dd");
  dd.textContent = value;
  facts.append(dt, dd);
}

function render(result: OfflineVerification): void {
  const line = verdictLine(result);
  verdict.textContent = line;
  verdict.className = `verdict ${
    !result.chain.ok || !result.rootMatches || result.recordMatches === false
      ? "fail"
      : result.signature === false
        ? "fail"
        : result.signature === null
          ? "warn"
          : "pass"
  }`;

  facts.replaceChildren();
  fact("Audit", result.auditId ?? "—");
  fact("Target", result.target ?? "—");
  fact("Finished", result.finishedAt ?? "—");
  fact("Ledger entries", String(result.entries));
  fact(
    "Chain",
    result.chain.ok
      ? "intact"
      : `broken at entry ${result.chain.brokenAt}: ${result.chain.reason ?? ""}`,
  );
  fact(
    "Root",
    result.rootMatches
      ? "the chain's root matches the seal"
      : "does not match the seal",
  );
  fact(
    "Record digest",
    result.recordMatches === null
      ? "not covered (ledger version 1)"
      : result.recordMatches
        ? "matches — no field changed after sealing"
        : "does not match — the record was edited",
  );
  fact(
    "Seal (HMAC)",
    result.signature === null
      ? "not checked — no key supplied"
      : result.signature
        ? "verifies under this key"
        : "INVALID under this key",
  );
  fact("Key id", result.sealKeyId ?? "—");
  fact("Sealed at", result.sealedAt ?? "—");

  problems.replaceChildren();
  for (const problem of result.problems) {
    const li = document.createElement("li");
    li.textContent = problem;
    problems.append(li);
  }

  if (result.anchor) {
    anchorNote.hidden = false;
    anchorNote.textContent =
      result.anchor.state === "stamped" && result.anchor.imprintMatches
        ? `RFC 3161 anchor: ${result.anchor.genTime ?? "time not read"} by ${result.anchor.authority ?? "an unrecorded authority"}. The token's messageImprint is this root; check the authority's signature with openssl ts -verify.`
        : `RFC 3161 anchor: not established — ${result.anchor.reason ?? result.anchor.state}.`;
  } else {
    anchorNote.hidden = true;
  }

  resultPanel.hidden = false;
}

runButton.addEventListener("click", async () => {
  if (!selected) return;
  runButton.disabled = true;
  try {
    if (!globalThis.crypto?.subtle) {
      throw new Error(
        "This page needs a secure context (https, or localhost) for WebCrypto. Open it over https and try again.",
      );
    }
    const text = await selected.text();
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      throw new Error("That file is not JSON. Export the dossier as JSON.");
    }
    render(await verifyOffline(parsed, keyInput.value.trim() || null));
  } catch (error) {
    verdict.textContent =
      error instanceof Error ? error.message : "The file could not be read.";
    verdict.className = "verdict fail";
    facts.replaceChildren();
    problems.replaceChildren();
    resultPanel.hidden = false;
  } finally {
    runButton.disabled = false;
  }
});
