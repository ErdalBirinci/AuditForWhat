import fs from "node:fs";

function edit(file, pairs) {
  const raw = fs.readFileSync(file, "utf8");
  const crlf = raw.includes("\r\n");
  let s = raw.replace(/\r\n/g, "\n");
  for (const [a, b] of pairs) {
    if (!s.includes(a)) throw new Error("missing in " + file + ": " + a.slice(0, 80));
    s = s.split(a).join(b);
  }
  if (crlf) s = s.replace(/\n/g, "\r\n");
  fs.writeFileSync(file, s);
}

// 1. orderState: a third fact a webhook can keep, here or on the engine.
edit("server/orderState.ts", [
  [
    'import { createSchedule, listSchedules, updateSchedule } from "./schedules.js";',
    'import { purchaseCredits } from "./credits.js";\nimport { createSchedule, listSchedules, updateSchedule } from "./schedules.js";',
  ],
  [
    '  | {\n      kind: "subscription";\n      id: string;',
    '  | {\n      kind: "credits";\n      sessionId: string;\n      email: string;\n      credits: number;\n      site: string;\n    }\n  | {\n      kind: "subscription";\n      id: string;',
  ],
  [
    '  if (row.kind === "subscription") {',
    '  if (row.kind === "credits") {\n    if (typeof row.sessionId !== "string" || row.sessionId.trim() === "")\n      return null;\n    if (row.sessionId.length > 200) return null;\n    if (typeof row.email !== "string" || !row.email.includes("@")) return null;\n    if (\n      typeof row.credits !== "number" ||\n      !Number.isInteger(row.credits) ||\n      row.credits < 1 ||\n      row.credits > 100\n    )\n      return null;\n    if (typeof row.site !== "string") return null;\n    return {\n      kind: "credits",\n      sessionId: row.sessionId.trim(),\n      email: row.email.trim(),\n      credits: row.credits,\n      site: row.site,\n    };\n  }\n\n  if (row.kind === "subscription") {',
  ],
  [
    '  if (!armable(state.site)) return;\n  const recorded: Subscription | null = recordSubscription({',
    '  if (state.kind === "credits") {\n    const outcome = purchaseCredits({\n      sessionId: state.sessionId,\n      email: state.email,\n      credits: state.credits,\n      site: state.site,\n    });\n    if (!outcome) {\n      console.error(\n        "[order] could not record " +\n          state.credits +\n          " credits for " +\n          (state.email || "an address"),\n      );\n    }\n    return;\n  }\n\n  if (!armable(state.site)) return;\n  const recorded: Subscription | null = recordSubscription({',
  ],
]);

// 2. webhook: both ledger lines on a paid session, and the mail that says so.
edit("api/webhook.ts", [
  [
    "function currencyCode(session: Stripe.Checkout.Session): string {",
    'function creditCount(raw: unknown): number {\n  const parsed =\n    typeof raw === "string" ? Number.parseInt(raw, 10) : Number(raw);\n  if (!Number.isFinite(parsed)) return 1;\n  const credits = Math.trunc(parsed);\n  return credits >= 1 && credits <= 100 ? credits : 1;\n}\n\nfunction currencyCode(session: Stripe.Checkout.Session): string {',
  ],
  [
    "  const amount = formatAmount(session.amount_total);",
    "  const amount = formatAmount(session.amount_total);\n  const credits = creditCount(session.metadata?.credits);",
  ],
  [
    '    /* The proof and the two approvals, printed where the order is printed: an\n       order that arrives without them is one this deployment no longer accepts,\n       but a message from before this check existed says so instead of looking\n       like an oversight. */\n    `Address proof:    ${session.metadata?.emailVerified === "code" ? "code mailed to that inbox, confirmed at checkout" : "none recorded"}`,\n',
    "",
  ],
  [
    "    `Paid:             ${amount} (${currencyCode(session)}, all taxes included)`,",
    "    `Paid:             ${amount} (${currencyCode(session)}, all taxes included)`,\n    `Credits:          ${credits} bought, 1 spent on this audit, ${credits - 1} left for this address`,",
  ],
  [
    '        } catch (error) {\n          console.error("[order] could not record the report language", error);\n        }\n      }\n',
    '        } catch (error) {\n          console.error("[order] could not record the report language", error);\n        }\n        /* The pack arrives and the audit spends one credit, in that order, so a\n           balance can never be driven below zero by the same order. Both lines\n           carry the session id, which is what makes a retried delivery rewrite\n           them rather than credit the pack a second time. */\n        await keep({\n          kind: "credits",\n          sessionId: session.id,\n          email:\n            session.metadata?.email ?? session.customer_details?.email ?? "",\n          credits: creditCount(session.metadata?.credits),\n          site: session.metadata?.site ?? "",\n        });\n      }\n',
  ],
]);

// 3. routes: the ledger as the console reads it.
edit("server/routes.ts", [
  [
    'import { applyOrderStateLocally, parseOrderState } from "./orderState.js";',
    'import { creditEntries, listCreditAccounts } from "./credits.js";\nimport { applyOrderStateLocally, parseOrderState } from "./orderState.js";',
  ],
  [
    '  app.get("/api/subscriptions", (_req, res) => {\n    const subscriptions = listSubscriptions();\n    res.json({ count: subscriptions.length, subscriptions });\n  });',
    '  app.get("/api/subscriptions", (_req, res) => {\n    const subscriptions = listSubscriptions();\n    res.json({ count: subscriptions.length, subscriptions });\n  });\n\n  /**\n   * The credit ledger, summed per address.\n   *\n   * One credit is one audit, so this answers "how many reports does this buyer\n   * still have" without opening Stripe. The lines travel with the balances,\n   * because a balance the console cannot check against its own history is a\n   * number the operator has to take on trust.\n   */\n  app.get("/api/credits", (_req, res) => {\n    const accounts = listCreditAccounts();\n    res.json({ accounts, entries: creditEntries(50) });\n  });',
  ],
]);

// 4. the client's view of the same two shapes.
edit("src/api.ts", [
  [
    "export interface SubscriptionView {",
    'export interface CreditAccountView {\n  email: string;\n  balance: number;\n  purchased: number;\n  spent: number;\n  lastAt: string;\n}\n\n/** One signed line in the credit ledger: a pack bought, or a credit spent. */\nexport interface CreditEntryView {\n  id: string;\n  at: string;\n  email: string;\n  delta: number;\n  reason: "purchase" | "spend";\n  site: string;\n}\n\nexport interface SubscriptionView {',
  ],
  [
    '  cancelSubscription: (id: string) =>\n    serverOnly<{ subscription: SubscriptionView }>(\n      "/api/subscriptions/" + encodeURIComponent(id),\n      { method: "DELETE" },\n    ),',
    '  cancelSubscription: (id: string) =>\n    serverOnly<{ subscription: SubscriptionView }>(\n      "/api/subscriptions/" + encodeURIComponent(id),\n      { method: "DELETE" },\n    ),\n\n  credits: () =>\n    serverOnly<{ accounts: CreditAccountView[]; entries: CreditEntryView[] }>(\n      "/api/credits",\n    ),',
  ],
]);

// 5. the console's panel.
edit("src/components/Commerce.tsx", [
  [
    'import { api, type LeadView, type SubscriptionView } from "../api";',
    'import {\n  api,\n  type CreditAccountView,\n  type LeadView,\n  type SubscriptionView,\n} from "../api";',
  ],
  [
    "  const [leads, setLeads] = useState<LeadView[] | null>(null);",
    "  const [leads, setLeads] = useState<LeadView[] | null>(null);\n  const [credits, setCredits] = useState<CreditAccountView[] | null>(null);",
  ],
  [
    "      const [plans, addresses] = await Promise.all([\n        api.subscriptions(),\n        api.leads(),\n      ]);\n      setSubscriptions(plans.subscriptions);\n      setLeads(addresses.leads);",
    "      const [plans, addresses, ledger] = await Promise.all([\n        api.subscriptions(),\n        api.leads(),\n        api.credits(),\n      ]);\n      setSubscriptions(plans.subscriptions);\n      setLeads(addresses.leads);\n      setCredits(ledger.accounts);",
  ],
  [
    "      {/* ── Monitoring plans ─────────────────────────────────────────── */}",
    '      {/* ── Credits ──────────────────────────────────────────────────── */}\n      <section className="mt-8" aria-labelledby="commerce-credits">\n        <h2 id="commerce-credits" className="label mb-2 block">\n          {t("commerce.credits")}\n        </h2>\n        <p className="mb-2 max-w-[70ch] text-[12.5px] leading-relaxed text-ink-3">\n          {t("commerce.credits.body")}\n        </p>\n        <div className="panel overflow-hidden">\n          {credits === null ? null : credits.length === 0 ? (\n            <p className="p-5 text-[13.5px] text-ink-2">\n              {t("commerce.empty.credits")}\n            </p>\n          ) : (\n            <ul className="divide-y divide-line-soft">\n              {credits.map((row) => (\n                <li\n                  key={row.email}\n                  className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 p-4"\n                >\n                  <a\n                    className="link truncate text-[13px]"\n                    href={"mailto:" + row.email}\n                  >\n                    {row.email}\n                  </a>\n                  <span className="flex flex-wrap items-baseline gap-2">\n                    <span\n                      className={\n                        "badge " + (row.balance > 0 ? "badge-pass" : "badge-na")\n                      }\n                    >\n                      {t("commerce.credits.balance").replace(\n                        "{count}",\n                        String(row.balance),\n                      )}\n                    </span>\n                    <span className="text-[12.5px] text-ink-2">\n                      {t("commerce.credits.spent").replace(\n                        "{count}",\n                        String(row.spent),\n                      )}\n                    </span>\n                    <span className="text-[12px] text-ink-3">\n                      {when(row.lastAt)}\n                    </span>\n                  </span>\n                </li>\n              ))}\n            </ul>\n          )}\n        </div>\n      </section>\n\n      {/* ── Monitoring plans ─────────────────────────────────────────── */}',
  ],
]);

// 6. the panel's words.
edit("src/i18n.ts", [
  [
    '  "commerce.leads": "Free-check addresses",',
    '  "commerce.leads": "Free-check addresses",\n  "commerce.credits": "Credits",\n  "commerce.credits.body":\n    "One credit is one audit. A paid pack adds its credits here and the audit it bought spends one, so the balance is how many reports are still owed.",\n  "commerce.credits.balance": "{count} left",\n  "commerce.credits.spent": "{count} spent",\n  "commerce.empty.credits": "No credit has been bought yet.",',
  ],
]);

// 7. the docs.
edit("README.md", [
  [
    "| `POST` | `/api/orders/state` | Order facts forwarded from a serverless webhook: the language, the subscription, the schedule a plan arms |",
    "| `POST` | `/api/orders/state` | Order facts forwarded from a serverless webhook: the language, the credits bought and spent, the subscription |",
  ],
  [
    "| `GET` · `DELETE` | `/api/subscriptions` · `/:id` | Paid monitoring plans, and a local cancellation |",
    "| `GET` · `DELETE` | `/api/subscriptions` · `/:id` | Paid monitoring plans, and a local cancellation |\n| `GET` | `/api/credits` | Credit balances per address, summed from the signed ledger, with the newest lines |",
  ],
]);

console.log("ledger wired");
