/**
 * The documents are part of the system, so they are held to it.
 *
 * Four things go stale quietly, and each of them did before this file
 * existed: a workflow nobody added to the map, a setting that arrived in
 * `.env.example` and nowhere else, a document that nothing links to, and a
 * relative link that points at a file somebody renamed. None of those break a
 * build, which is exactly why they need a test rather than a habit.
 */
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import test from "node:test";

const root = process.cwd();
const docs = join(root, "docs");

function read(path: string): string {
  return readFileSync(path, "utf8");
}

/** The `name:` of a workflow, without quotes or a trailing comment. */
function workflowName(source: string): string {
  const match = /^name:\s*(.+?)\s*$/m.exec(source);
  assert.ok(match, "a workflow must have a name");
  return match[1].replace(/^["']|["']$/g, "");
}

test("every workflow is named in docs/WORKFLOWS.md, with its name", () => {
  const directory = join(root, ".github", "workflows");
  const files = readdirSync(directory).filter((name) => name.endsWith(".yml"));
  assert.ok(files.length > 0, "there are workflows to document");

  const map = read(join(docs, "WORKFLOWS.md"));
  for (const file of files) {
    assert.ok(map.includes(file), `${file} is missing from docs/WORKFLOWS.md`);
    const name = workflowName(read(join(directory, file)));
    assert.ok(
      map.includes(name),
      `the workflow "${name}" (${file}) is missing from docs/WORKFLOWS.md`,
    );
  }
});

test("every setting in .env.example is documented", () => {
  const environment = read(join(root, ".env.example"));
  const configuration = read(join(docs, "CONFIGURATION.md"));

  /** Both `NAME=value` and a commented `# NAME=value` describe a setting. */
  const names = new Set<string>();
  for (const line of environment.split(/\r?\n/)) {
    const match = /^#?\s*([A-Z][A-Z0-9_]{2,})=/.exec(line);
    if (match) names.add(match[1]);
  }
  assert.ok(names.size > 20, "the example file still describes the settings");

  const missing = [...names].filter((name) => !configuration.includes(name));
  assert.deepEqual(
    missing,
    [],
    `undocumented settings: ${missing.join(", ")} — add them to docs/CONFIGURATION.md`,
  );
});

test("every document is linked from the docs index", () => {
  const index = read(join(docs, "README.md"));
  const documents = readdirSync(docs).filter(
    (name) => name.endsWith(".md") && name !== "README.md",
  );
  assert.ok(documents.length >= 5, "the index has documents to point at");

  for (const document of documents) {
    assert.ok(
      index.includes(`(${document})`),
      `${document} is not linked from docs/README.md`,
    );
  }
});

test("every relative link between documents resolves", () => {
  const broken: string[] = [];
  const markdown = [
    join(root, "README.md"),
    ...readdirSync(docs)
      .filter((name) => name.endsWith(".md"))
      .map((name) => join(docs, name)),
  ];

  for (const file of markdown) {
    const source = read(file);
    for (const match of source.matchAll(/\[[^\]]*\]\(([^)]+)\)/g)) {
      const target = match[1].trim();
      if (
        /^(https?:|mailto:|#)/.test(target) ||
        target.startsWith("<") ||
        target === ""
      ) {
        continue;
      }
      const path = target.split("#")[0];
      if (!path) continue;
      const resolved = path.startsWith("/")
        ? join(root, path)
        : resolve(dirname(file), path);
      if (!existsSync(resolved)) {
        broken.push(`${file.replace(root, ".")} -> ${target}`);
      }
    }
  }

  assert.deepEqual(broken, [], `broken links:\n${broken.join("\n")}`);
});
