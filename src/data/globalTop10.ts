/**
 * The web's ten busiest sites, measured by this engine.
 *
 * Generated from a real crawl of each domain's public landing page on
 * 2026-11-08: the score, the verdict, how many pages the
 * crawler actually read and how many blocking findings it recorded. Regenerate
 * it by re-running the audits rather than editing a number by hand - a figure
 * in this table that no crawl produced would make the whole section a claim
 * instead of evidence.
 *
 * Ranking: Semrush Traffic Analytics (September 2026) and Similarweb (August 2026)
 * agree on the set of ten. A site that answered the crawler with a challenge is
 * carried as `blocked` with no score rather than dropped, because the gap is
 * part of what the section is honest about.
 */

export type WorldCategory =
  | "search"
  | "video"
  | "social"
  | "ai"
  | "community"
  | "messaging"
  | "reference";

export interface WorldAuditEntry {
  rank: number;
  domain: string;
  category: WorldCategory;
  status: "measured" | "blocked";
  score: number | null;
  verdict: "pass" | "warn" | "fail" | null;
  pages: number;
  blocking: number;
  note: string | null;
  auditId: string | null;
}

export const WORLD_AUDIT_MEASURED_AT = "2026-11-08";

export const WORLD_AUDIT_SOURCE =
  "Semrush Traffic Analytics (September 2026) and Similarweb (August 2026)";

export const GLOBAL_TOP10: WorldAuditEntry[] = [
  {
    "rank": 1,
    "domain": "google.com",
    "category": "search",
    "status": "measured",
    "score": 59,
    "verdict": "fail",
    "pages": 25,
    "blocking": 16,
    "note": null,
    "auditId": "audit_de8821a1-6a09-4c54-a1ff-c3767b898e6a"
  },
  {
    "rank": 2,
    "domain": "youtube.com",
    "category": "video",
    "status": "measured",
    "score": 57,
    "verdict": "fail",
    "pages": 25,
    "blocking": 11,
    "note": null,
    "auditId": "audit_9bcc0215-9b99-4c2b-8952-cca5f9ac8172"
  },
  {
    "rank": 3,
    "domain": "facebook.com",
    "category": "social",
    "status": "measured",
    "score": 51,
    "verdict": "fail",
    "pages": 1,
    "blocking": 12,
    "note": null,
    "auditId": "audit_c5a46137-df16-4838-970c-43a1db159dad"
  },
  {
    "rank": 4,
    "domain": "chatgpt.com",
    "category": "ai",
    "status": "measured",
    "score": 70,
    "verdict": "fail",
    "pages": 1,
    "blocking": 6,
    "note": null,
    "auditId": "audit_ec0aba3f-1de7-4bbf-8330-5659a612af10"
  },
  {
    "rank": 5,
    "domain": "instagram.com",
    "category": "social",
    "status": "measured",
    "score": 61,
    "verdict": "fail",
    "pages": 1,
    "blocking": 10,
    "note": null,
    "auditId": "audit_bd140c16-4702-4514-a072-e935c7864524"
  },
  {
    "rank": 6,
    "domain": "reddit.com",
    "category": "community",
    "status": "measured",
    "score": 73,
    "verdict": "fail",
    "pages": 1,
    "blocking": 5,
    "note": null,
    "auditId": "audit_0240851c-9f79-437a-8301-8fa253729561"
  },
  {
    "rank": 7,
    "domain": "whatsapp.com",
    "category": "messaging",
    "status": "measured",
    "score": 62,
    "verdict": "fail",
    "pages": 25,
    "blocking": 15,
    "note": null,
    "auditId": "audit_35a11897-ea4f-40d5-afb2-5280551524d3"
  },
  {
    "rank": 8,
    "domain": "x.com",
    "category": "social",
    "status": "measured",
    "score": 58,
    "verdict": "fail",
    "pages": 1,
    "blocking": 12,
    "note": null,
    "auditId": "audit_336c614e-6a32-4241-8108-1e787890cce3"
  },
  {
    "rank": 9,
    "domain": "wikipedia.org",
    "category": "reference",
    "status": "measured",
    "score": 57,
    "verdict": "fail",
    "pages": 25,
    "blocking": 20,
    "note": null,
    "auditId": "audit_cd8a1b77-339d-4d82-97ae-26dd9c2f0ff4"
  },
  {
    "rank": 10,
    "domain": "tiktok.com",
    "category": "video",
    "status": "measured",
    "score": 41,
    "verdict": "fail",
    "pages": 1,
    "blocking": 21,
    "note": null,
    "auditId": "audit_185174c6-32e0-42eb-9c8c-8e970268ca30"
  },
];
