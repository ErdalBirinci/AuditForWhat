import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { scriptJson } from "./scriptJson";

/**
 * The landing page writes FAQPage markup with `dangerouslySetInnerHTML`, and
 * the text it writes is translated copy. `JSON.stringify` leaves `<` alone, so
 * an answer that mentions a closing script tag ends the element and the rest of
 * the answer is parsed as markup — the structured data silently disappears and
 * whatever follows the tag is now part of the page.
 */
describe("scriptJson", () => {
  it("round-trips a payload unchanged", () => {
    const value = {
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: [
        { name: "KvKK", acceptedAnswer: { text: "Madde 5 – 30 gün" } },
      ],
    };
    assert.deepEqual(JSON.parse(scriptJson(value)), value);
  });

  it("cannot end the script element", () => {
    const payload = scriptJson({ text: "close it </script><img src=x>" });
    assert.ok(!payload.includes("</"), "a closing tag survived the escape");
    assert.ok(!payload.includes("<img"), "markup survived the escape");
    assert.equal(
      JSON.parse(payload).text,
      "close it </script><img src=x>",
      "escaping changed the text the crawler reads",
    );
  });

  it("leaves no angle bracket for the HTML parser to act on", () => {
    // The escaped form is JSON, not HTML: the crawler reads it back with
    // JSON.parse, so comparison operators survive as text while the raw "<"
    // that would start a tag does not appear in the document at all.
    const escaped = scriptJson({ q: "a < b && c > d" });
    assert.ok(!escaped.includes("<"), "a raw angle bracket reached the page");
    assert.deepEqual(JSON.parse(escaped), { q: "a < b && c > d" });
  });
});
