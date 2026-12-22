import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

/**
 * The pay form's boxes against the legal page, one for one.
 *
 * A consent box is a promise that the document behind it says the same thing.
 * The failure this guards against is quiet: a box is reworded, or a duty moves
 * out of the terms, and the checkout goes on collecting an agreement that the
 * document no longer contains. Nobody notices until it has to be proved.
 *
 * So each box is paired with exactly one statement in `legal/index.html`,
 * marked `data-consent="<box>"`. The test reads the real sources — the form,
 * the dictionary and the legal document — and fails if the boxes and the
 * marked statements stop being a set of the same size with the same names, if
 * a box's copy stops asserting what its statement says, or if the statement
 * drifts out of the section the box links to.
 *
 * What it cannot check is whether either sentence is legally sufficient. It
 * checks that the two sides still say the same thing, which is the part a
 * commit can break.
 */

interface Counterpart {
  /** The checkbox's name attribute, and the key of its legal statement. */
  name: string;
  /** Dictionary keys that make up the box's visible copy. */
  copyKeys: string[];
  /** Phrases the box's own copy asserts, lower-cased. */
  copySays: string[];
  /** The legal statement this box is the checkout side of. */
  anchor: string;
  endTag: "</p>" | "</tr>";
  /** Phrases that statement has to carry, lower-cased. */
  legalSays: string[];
  /** Legal anchors the box's label links to. */
  links: string[];
  required: boolean;
}

const COUNTERPARTS: Counterpart[] = [
  {
    name: "consent",
    copyKeys: ["landing.pay.consent"],
    copySays: ["authorised", "analysed"],
    anchor: "terms",
    endTag: "</p>",
    legalSays: ["authorised to have examined", "confirms that at checkout"],
    links: [],
    required: true,
  },
  {
    name: "terms",
    copyKeys: ["landing.pay.terms"],
    copySays: ["terms of service", "privacy notice"],
    anchor: "terms",
    endTag: "</p>",
    legalSays: ["these terms apply to every audit ordered through this site"],
    links: ["terms", "privacy"],
    required: true,
  },
  {
    name: "withdrawal",
    copyKeys: ["landing.pay.withdrawal"],
    copySays: ["withdrawal ends", "fully performed", "consumer protection act"],
    anchor: "withdrawal",
    endTag: "</p>",
    legalSays: [
      "agreed before performance began",
      "fully performed",
      "consumer protection act",
    ],
    links: ["withdrawal"],
    required: true,
  },
  {
    name: "marketing",
    copyKeys: ["landing.pay.marketing", "landing.pay.marketing.hint"],
    copySays: ["optional", "every message says how to stop"],
    anchor: "privacy",
    endTag: "</tr>",
    legalSays: [
      "only if the optional box was ticked",
      "unticked means nothing is sent",
    ],
    links: [],
    required: false,
  },
];

/* Read as one shape: the sources are CRLF on this checkout, and a test that
   fails on a line ending teaches nothing about consent. */
const landing = readFileSync("src/Landing.tsx", "utf8").replace(/\r\n/g, "\n");
const i18n = readFileSync("src/i18n.ts", "utf8").replace(/\r\n/g, "\n");
const legal = readFileSync("legal/index.html", "utf8").replace(/\r\n/g, "\n");

function normalize(fragment: string): string {
  return fragment
    .replace(/<[^>]+>/g, " ")
    .replace(/&[a-z]+;|&#\d+;/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

/** The dictionary's text for one key, decoded, as the page shows it. */
function copyText(key: string): string {
  const escaped = key.replace(/\./g, "\\.");
  const match = i18n.match(
    new RegExp(`"${escaped}":\\s*"((?:[^"\\\\]|\\\\.)*)"`),
  );
  assert.ok(match, `no dictionary entry for ${key}`);
  return JSON.parse(`"${match[1]}"`) as string;
}

/** The checkboxes the pay form actually renders, in source order. */
function renderedBoxes(): string[] {
  const names: string[] = [];
  const pattern = /id="audit-([a-z]+)"[\s\S]{0,240}?type="checkbox"/g;
  let match: RegExpExecArray | null = pattern.exec(landing);
  while (match !== null) {
    names.push(match[1] ?? "");
    match = pattern.exec(landing);
  }
  return names;
}

/** Every `data-consent` marker the legal page carries. */
function markedStatements(): string[] {
  const names: string[] = [];
  const pattern = /data-consent="([a-z]+)"/g;
  let match: RegExpExecArray | null = pattern.exec(legal);
  while (match !== null) {
    names.push(match[1] ?? "");
    match = pattern.exec(legal);
  }
  return names;
}

/** The text of the statement marked for one box. */
function statementFor(entry: Counterpart): string {
  const marker = legal.indexOf(`data-consent="${entry.name}"`);
  assert.ok(marker >= 0, `no marked statement for ${entry.name}`);
  const end = legal.indexOf(entry.endTag, marker);
  assert.ok(end > marker, `the ${entry.name} statement never closes`);
  return normalize(legal.slice(marker, end));
}

describe("the checkout consents and the legal page", () => {
  it("renders exactly the boxes this test pairs, and no others", () => {
    assert.deepEqual(
      renderedBoxes().sort(),
      COUNTERPARTS.map((entry) => entry.name).sort(),
      "a box was added or removed without a legal counterpart",
    );
  });

  it("marks one legal statement per box, and no statement twice", () => {
    assert.deepEqual(
      markedStatements().sort(),
      COUNTERPARTS.map((entry) => entry.name).sort(),
      "the legal page's data-consent markers no longer match the boxes",
    );
  });

  for (const entry of COUNTERPARTS) {
    describe(`the ${entry.name} box`, () => {
      it("is an input on the pay form, named after the statement it rests on", () => {
        assert.match(landing, new RegExp(`id="audit-${entry.name}"`));
        assert.match(landing, new RegExp(`name="${entry.name}"`));
      });

      it("shows the dictionary copy, and links the section it rests on", () => {
        for (const key of entry.copyKeys) {
          assert.match(landing, new RegExp(`t\\("${key}"\\)`));
          assert.ok(
            copyText(key).length > 20,
            `${key} is too short to consent to`,
          );
        }
        for (const anchor of entry.links) {
          assert.match(
            landing,
            new RegExp(`legal/#${anchor}`),
            `the box does not link #${anchor}`,
          );
          assert.match(legal, new RegExp(`id="${anchor}"`));
        }
      });

      it("says in its own copy what the legal statement says", () => {
        const copy = normalize(
          entry.copyKeys.map((key) => copyText(key)).join(" "),
        );
        for (const phrase of entry.copySays) {
          assert.ok(
            copy.includes(phrase),
            `the box's copy no longer says "${phrase}": ${copy}`,
          );
        }

        const statement = statementFor(entry);
        for (const phrase of entry.legalSays) {
          assert.ok(
            statement.includes(phrase),
            `the legal statement for ${entry.name} no longer says "${phrase}"`,
          );
        }
      });

      it("keeps its statement inside the section it points at", () => {
        const marker = legal.indexOf(`data-consent="${entry.name}"`);
        const section = legal.indexOf(`id="${entry.anchor}"`);
        assert.ok(section >= 0, `no #${entry.anchor} section`);
        const next = legal.indexOf('<h2 id="', section + 1);
        const end = next === -1 ? legal.length : next;
        assert.ok(
          marker > section && marker < end,
          `the ${entry.name} statement drifted out of #${entry.anchor}`,
        );
      });

      it(
        entry.required
          ? "is required before the order button works"
          : "is optional and cannot block an order",
        () => {
          if (entry.required) {
            assert.match(
              landing,
              /const canOrder = sector !== "" && consent && terms && withdrawal;/,
            );
            assert.ok(
              landing.includes(`t("landing.pay.${entry.name}.error")`),
              `the ${entry.name} box has no refusal message`,
            );
          } else {
            assert.ok(
              !/&&\s*marketing/.test(landing),
              "the optional box became a condition of the order",
            );
          }
        },
      );
    });
  }

  it("refuses to submit without each required box, in the handler itself", () => {
    for (const name of [
      "siteProblem",
      "approvalProblem",
      "termsProblem",
      "withdrawalProblem",
    ]) {
      assert.match(
        landing,
        new RegExp(`\\b${name}\\s*\\|\\|`),
        `the submit handler no longer stops for ${name}`,
      );
    }
    /* The consents ride with the order, so the record exists even if the
       button was bypassed. */
    for (const name of ["consent", "terms", "withdrawal", "marketing"]) {
      assert.match(
        landing,
        new RegExp(`\\n\\s+${name},`),
        `${name} is not sent with the order`,
      );
    }
  });
});
