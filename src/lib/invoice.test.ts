import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import {
  addDaysIso,
  blankInvoice,
  cents,
  invoiceFileName,
  invoiceNumberFor,
  invoiceTotals,
  missingFields,
  parseStoredInvoice,
  sequenceOf,
  type Invoice,
} from "./invoice";
import { buildInvoicePdf } from "./invoicePdf";
import { DICTS } from "../i18n";

const base = (): Invoice => ({
  ...blankInvoice(1),
  seller: {
    name: "Erdal Birinci Compliance",
    address: "Musterstrasse 1\n10115 Berlin",
    email: "billing@example.eu",
    phone: "+49 30 1234567",
    taxId: "DE123456789",
    bank: "Berliner Sparkasse",
    iban: "DE89 3704 0044 0532 0130 00",
    website: "example.eu",
  },
  buyer: {
    name: "Nordwind GmbH",
    address: "Hafenweg 12\n20095 Hamburg",
    email: "finance@nordwind.example",
    taxId: "DE987654321",
  },
  lines: [
    {
      id: "a",
      description: "Regulatory compliance audit",
      quantity: 1,
      unitPrice: 29.99,
    },
    {
      id: "b",
      description: "Remediation review (hours)",
      quantity: 2.5,
      unitPrice: 100,
    },
  ],
  notes: "Payable within 14 days.",
});

describe("invoice arithmetic", () => {
  it("charges VAT on the rounded line totals", () => {
    const totals = invoiceTotals(base());
    assert.equal(cents(29.99 * 1), 29.99);
    assert.equal(totals.lines[1]?.net, 250);
    assert.equal(totals.subtotal, 279.99);
    // 279.99 * 0.19 = 53.1981 — the customer sees 53.20, not 53.1981.
    assert.equal(totals.vat, 53.2);
    assert.equal(totals.total, 333.19);
  });

  it("rounds a half cent away from zero", () => {
    const invoice = {
      ...base(),
      lines: [{ id: "a", description: "x", quantity: 3, unitPrice: 0.335 }],
    };
    const totals = invoiceTotals(invoice);
    assert.equal(totals.subtotal, 1.01);
    assert.equal(totals.vat, 0.19);
  });

  it("leaves a zero-rated invoice at its net amount", () => {
    const totals = invoiceTotals({ ...base(), vatRate: 0 });
    assert.equal(totals.vat, 0);
    assert.equal(totals.total, totals.subtotal);
  });

  it("treats a broken number as zero rather than as NaN", () => {
    const totals = invoiceTotals({
      ...base(),
      lines: [
        { id: "a", description: "x", quantity: Number.NaN, unitPrice: 50 },
      ],
    });
    assert.equal(totals.subtotal, 0);
    assert.equal(totals.total, 0);
  });
});

describe("invoice identity", () => {
  it("pads the running number and reads it back", () => {
    assert.equal(invoiceNumberFor(1, "2026"), "SCA-2026-0001");
    assert.equal(invoiceNumberFor(42, "2026"), "SCA-2026-0042");
    assert.equal(sequenceOf("SCA-2026-0042"), 42);
    assert.equal(sequenceOf("manual-7"), 7);
    assert.equal(sequenceOf("no digits here"), null);
  });

  it("names the file after the number, without path characters", () => {
    const invoice = { ...base(), number: "SCA/2026 0001" };
    assert.equal(invoiceFileName(invoice), "SCA-2026-0001.pdf");
  });

  it("offers a due date two weeks after the issue date", () => {
    assert.equal(addDaysIso("2026-10-27", 14), "2026-11-10");
  });
});

describe("what must be filled in", () => {
  it("names the missing side", () => {
    const empty = missingFields({ ...blankInvoice(1) });
    assert.deepEqual(empty, { seller: true, buyer: true, lines: true });

    const complete = missingFields(base());
    assert.deepEqual(complete, { seller: false, buyer: false, lines: false });
  });

  it("does not accept a line with a description but no price", () => {
    const invoice = {
      ...base(),
      lines: [{ id: "a", description: "Audit", quantity: 1, unitPrice: 0 }],
    };
    assert.equal(missingFields(invoice).lines, true);
  });
});

describe("the stored draft", () => {
  it("restores what the operator typed", () => {
    const stored = parseStoredInvoice({
      sequence: 7,
      invoice: { ...base(), number: "SCA-2026-0007" },
    });
    assert.ok(stored);
    assert.equal(stored.invoice.number, "SCA-2026-0007");
    assert.equal(stored.invoice.seller.taxId, "DE123456789");
    assert.equal(stored.sequence, 7);
    assert.equal(stored.invoice.lines.length, 2);
  });

  it("falls back to the blank form instead of throwing on junk", () => {
    assert.equal(parseStoredInvoice(null), null);
    assert.equal(parseStoredInvoice({ invoice: 5 }), null);
    const partial = parseStoredInvoice({ invoice: { currency: "XXX" } });
    assert.ok(partial);
    assert.equal(partial.invoice.currency, "EUR");
    assert.equal(partial.invoice.lines.length, 1);
  });
});

describe("the invoice document", () => {
  const bytesOf = async (invoice: Invoice) => {
    const { blob, filename } = await buildInvoicePdf(invoice, "en");
    return { bytes: (await blob.arrayBuffer()).byteLength, filename };
  };

  it("draws a paper with the customer on it", async () => {
    const { bytes, filename } = await bytesOf(base());
    assert.ok(bytes > 20_000, `the invoice is only ${bytes} bytes`);
    assert.equal(filename, `${base().number}.pdf`);
  });

  it("grows when a line is added", async () => {
    const one = await bytesOf({
      ...base(),
      lines: [{ id: "a", description: "Audit", quantity: 1, unitPrice: 100 }],
    });
    const three = await bytesOf({
      ...base(),
      lines: [
        { id: "a", description: "Audit", quantity: 1, unitPrice: 100 },
        {
          id: "b",
          description: "Remediation review",
          quantity: 2,
          unitPrice: 80,
        },
        {
          id: "c",
          description: "Re-audit after fixes",
          quantity: 1,
          unitPrice: 60,
        },
      ],
    });
    assert.ok(
      three.bytes > one.bytes,
      "three lines came out the length of one: the line-item table is not being drawn",
    );
  });
});

describe("invoice copy", () => {
  const sources = [
    "./invoice.ts",
    "./invoicePdf.ts",
    "../components/InvoiceDesk.tsx",
  ];
  const keys = [
    ...new Set(
      sources.flatMap((source) => {
        const text = readFileSync(new URL(source, import.meta.url), "utf8");
        return [...text.matchAll(/\bt\(\s*"([^"]+)"\s*\)/g)]
          .map((match) => match[1])
          .filter((key): key is string => key !== undefined);
      }),
    ),
  ];

  it("asks only for keys the dictionary holds", () => {
    assert.ok(keys.length > 15, `only ${keys.length} keys found`);
    const missing = keys.filter((key) => !(key in DICTS.en));
    assert.deepEqual(missing, [], `unknown keys: ${missing.join(", ")}`);
  });
});
