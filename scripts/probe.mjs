// Diagnostic probe: what does the target actually return, and to which headers?
const target = process.argv[2] ?? "https://www.selfhack.ai/";

const SETS = {
  "A) auditor UA (current plain retry)": {
    "user-agent": "CodeforwhatSovereignAuditor/1.0 (compliance-audit)",
    accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8",
  },
  "B) browserish (current primary)": {
    "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "accept-language": "en-US,en;q=0.9",
    "cache-control": "no-cache",
    pragma: "no-cache",
  },
  "C) full navigation headers": {
    "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    accept: "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8",
    "accept-language": "en-US,en;q=0.9",
    "accept-encoding": "identity",
    "sec-ch-ua": '"Chromium";v="131", "Not_A Brand";v="24"',
    "sec-ch-ua-mobile": "?0",
    "sec-ch-ua-platform": '"Windows"',
    "sec-fetch-dest": "document",
    "sec-fetch-mode": "navigate",
    "sec-fetch-site": "none",
    "sec-fetch-user": "?1",
    "upgrade-insecure-requests": "1",
  },
  "D) curl impersonation baseline": {
    "user-agent": "curl/8.5.0",
    accept: "*/*",
  },
};

for (const [label, headers] of Object.entries(SETS)) {
  try {
    const res = await fetch(target, { headers, redirect: "manual" });
    const body = await res.text();
    const cf = res.headers.get("cf-ray") ?? "-";
    const server = res.headers.get("server") ?? "-";
    const ctype = res.headers.get("content-type") ?? "-";
    const loc = res.headers.get("location");
    const challenge = /cloudflare|cf-chl|challenge-platform|Just a moment|Checking your browser|Enable JavaScript and cookies/i.test(body);
    console.log(`\n=== ${label}`);
    console.log(`  status      ${res.status}`);
    console.log(`  server      ${server}   cf-ray=${cf}`);
    console.log(`  content-type ${ctype}`);
    if (loc) console.log(`  location    ${loc}`);
    console.log(`  bytes       ${body.length}`);
    console.log(`  challenge?  ${challenge}`);
    console.log(`  body[0..180] ${JSON.stringify(body.slice(0, 180))}`);
  } catch (err) {
    console.log(`\n=== ${label}\n  ERROR ${err?.message ?? err}`);
  }
}
