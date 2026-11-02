import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { PROVIDERS } from "./jurisdiction";

/**
 * The provider chain is the only place where a third party's JSON becomes a
 * jurisdiction finding, and it used to be typed `any`: whatever the provider
 * put in a field was believed, including its type. These tests hold the
 * boundary at `unknown` — an unreadable answer is "no answer", never a
 * half-filled profile that the dossier would print as fact.
 */
const parse = (name: string, payload: unknown) => {
  const provider = PROVIDERS.find((entry) => entry.name === name);
  if (!provider) throw new Error(`${name} is not in the provider chain`);
  return provider.parse(payload);
};

describe("geolocation provider payloads", () => {
  it("reads an ipapi.co answer", () => {
    assert.deepEqual(
      parse("ipapi.co", {
        country_code: "DE",
        country_name: "Germany",
        region: "Bavaria",
        city: "Munich",
        asn: "AS24940",
        org: "Hetzner Online GmbH",
      }),
      {
        country: "Germany",
        countryCode: "DE",
        region: "Bavaria",
        city: "Munich",
        asn: "AS24940",
        organization: "Hetzner Online GmbH",
        isp: "Hetzner Online GmbH",
      },
    );
  });

  it("reads an ipwho.is answer, prefixing its numeric ASN", () => {
    assert.deepEqual(
      parse("ipwho.is", {
        success: true,
        country: "France",
        country_code: "FR",
        region: "Île-de-France",
        city: "Paris",
        connection: { asn: 16276, org: "OVH SAS", isp: "OVH" },
      }),
      {
        country: "France",
        countryCode: "FR",
        region: "Île-de-France",
        city: "Paris",
        asn: "AS16276",
        organization: "OVH SAS",
        isp: "OVH",
      },
    );
  });

  it("reads a freeipapi.com answer", () => {
    assert.deepEqual(
      parse("freeipapi.com", {
        countryCode: "NL",
        countryName: "Netherlands",
        regionName: "North Holland",
        cityName: "Amsterdam",
      }),
      {
        country: "Netherlands",
        countryCode: "NL",
        region: "North Holland",
        city: "Amsterdam",
        asn: null,
        organization: null,
        isp: null,
      },
    );
  });

  it("treats an unreadable answer as no answer", () => {
    for (const payload of [null, undefined, 42, "nope", [1, 2], {}, true]) {
      assert.equal(
        parse("ipapi.co", payload),
        null,
        `ipapi.co accepted ${JSON.stringify(payload)}`,
      );
      assert.equal(
        parse("ipwho.is", payload),
        null,
        `ipwho.is accepted ${JSON.stringify(payload)}`,
      );
      assert.equal(
        parse("freeipapi.com", payload),
        null,
        `freeipapi.com accepted ${JSON.stringify(payload)}`,
      );
    }
    assert.equal(
      parse("ipwho.is", { success: false, country_code: "US" }),
      null,
    );
    assert.equal(parse("freeipapi.com", { countryCode: "-" }), null);
  });

  it("drops a field whose type is not the one the profile declares", () => {
    // A provider that answers with a number where the profile says string must
    // not put that number on the record: the dossier would print it as a
    // country name and the type would be a lie from the boundary inwards.
    const numeric = parse("ipapi.co", {
      country_code: "US",
      country_name: 42,
      region: { name: "somewhere" },
    });
    assert.equal(numeric?.country, null, "a numeric country name survived");
    assert.equal(numeric?.region, null, "an object region survived");
    assert.equal(numeric?.countryCode, "US");

    const oddAsn = parse("ipwho.is", {
      country_code: "US",
      connection: { asn: { value: 13335 }, org: 7 },
    });
    assert.equal(oddAsn?.asn, null, "an object ASN survived");
    assert.equal(oddAsn?.organization, null, "a numeric organisation survived");
  });

  it("names every provider it can be configured with", () => {
    // config.geo.providers is a comma-separated allowlist matched by name; a
    // rename here without one there silently disables the chain, which then
    // falls back to the public suffix and reports a lower confidence.
    assert.deepEqual(
      PROVIDERS.map((provider) => provider.name),
      ["ipapi.co", "ipwho.is", "freeipapi.com"],
    );
  });
});
