import { test } from "node:test";
import assert from "node:assert/strict";
import { maskSecret, scanForSecrets } from "./leakedKeys.js";

const page = (body: string, url = "https://example.test/") => [{ url, body }];

test("a live Stripe secret is found, and only its borders survive", () => {
  const secret = "sk_live_" + "4f2a".repeat(6);
  const scan = scanForSecrets(
    page(`<script>const k = "${secret}"; stripe.init(k)</script>`),
  );
  assert.equal(scan.hits.length, 1);
  assert.equal(scan.hits[0]!.kind, "stripe-live");
  assert.equal(scan.hits[0]!.confidence, "critical");
  assert.equal(scan.hits[0]!.masked, "sk_l…4f2a");
  for (const hit of scan.hits) {
    assert.ok(!JSON.stringify(hit).includes(secret), "the key is not stored");
    assert.ok(!JSON.stringify(hit).includes("4f2a4f2a"), "no usable middle");
    assert.ok(hit.context.includes("⟦redacted⟧"));
  }
});

test("a publishable key is not a finding", () => {
  const scan = scanForSecrets(
    page("<script>pk_live_4f2a4f2a4f2a4f2a4f2a4f2a</script>"),
  );
  assert.deepEqual(scan.hits, []);
});

test("the private key header is caught without its body", () => {
  const scan = scanForSecrets(
    page(
      "-----BEGIN RSA PRIVATE KEY-----\nMIIEow…\n-----END RSA PRIVATE KEY-----",
    ),
  );
  assert.equal(scan.hits.length, 1);
  assert.equal(scan.hits[0]!.kind, "private-key");
  assert.ok(!scan.hits[0]!.masked.includes("MIIEow"));
});

test("AWS, GitHub, Slack, SendGrid and Google prefixes are recognised", () => {
  const bodies = [
    "AKIA" + "Q".repeat(16),
    "ghp_" + "a".repeat(36),
    "xoxb-" + "1234567890-abcdefghij",
    "SG." + "a".repeat(22) + "." + "b".repeat(43),
    "AIza" + "c".repeat(35),
  ];
  for (const body of bodies) {
    const scan = scanForSecrets(page(`<p>${body}</p>`));
    assert.equal(scan.hits.length, 1, `one hit for ${body.slice(0, 4)}`);
  }
});

test("the same key twice on one page is recorded once", () => {
  const secret = "sk_live_" + "9b".repeat(12);
  const scan = scanForSecrets(page(`${secret} and again ${secret}`));
  assert.equal(scan.hits.length, 1);
});

test("the scan reports what it read, so a thin crawl is not a clean one", () => {
  const scan = scanForSecrets([
    { url: "https://example.test/", body: "<html><body>hi</body></html>" },
    { url: "https://example.test/empty", body: "" },
  ]);
  assert.equal(scan.scannedPages, 1);
  assert.ok(scan.scannedBytes > 0);
  assert.deepEqual(scan.hits, []);
});

test("maskSecret never returns a usable value", () => {
  assert.equal(maskSecret("sk_live_abcdefghijklmnop"), "sk_l…mnop");
  assert.equal(maskSecret("short"), "…");
});
