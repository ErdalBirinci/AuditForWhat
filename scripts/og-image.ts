/**
 * `npm run og:image` — the picture a shared link shows.
 *
 * Rendered from HTML in the machine's own browser rather than drawn with an
 * image library: the card has to look like the landing hero (obsidian stage,
 * the dossier, the price), and the cheapest way to keep two things looking the
 * same is to write them in the same language. The output is committed as
 * `public/og.png`, so publishing does not depend on a browser being installed
 * anywhere but here.
 *
 * 1200×630 is the size every network crops from; the safe area is kept 80px in
 * on the left and right because LinkedIn and X crop differently.
 */
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import puppeteer from "puppeteer-core";
import { findBrowser } from "../server/util/browser.js";

const OUT = join(process.cwd(), "public", "og.png");

const CARD = `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <style>
      * { box-sizing: border-box; margin: 0; }
      body {
        width: 1200px; height: 630px; overflow: hidden;
        font-family: "Segoe UI", system-ui, sans-serif;
        color: #eef3ff;
        background:
          radial-gradient(120% 90% at 82% -10%, rgba(91,140,255,.34), transparent 58%),
          radial-gradient(90% 70% at 8% 0%, rgba(167,139,250,.26), transparent 62%),
          radial-gradient(70% 60% at 50% 112%, rgba(56,224,200,.16), transparent 62%),
          linear-gradient(180deg, #05070d, #0a1020);
        display: flex; align-items: center; gap: 56px;
        padding: 0 80px;
      }
      .left { flex: 1 1 auto; min-width: 0; }
      .mark {
        display: inline-flex; align-items: center; gap: 10px;
        font-size: 19px; font-weight: 600; letter-spacing: -.01em;
        color: #cdd8f2;
      }
      .mark b {
        width: 22px; height: 22px; border-radius: 7px;
        background: linear-gradient(135deg, #4f7cff, #8a5cf6 62%, #6a52ff);
        display: inline-block;
      }
      h1 {
        margin: 26px 0 0; font-size: 55px; line-height: 1.06;
        letter-spacing: -.035em; font-weight: 700; max-width: 15ch;
      }
      h1 em { font-style: normal; color: #9db8ff; }
      p.lede {
        margin: 22px 0 0; font-size: 21px; line-height: 1.45;
        color: #a9b8d6; max-width: 30ch;
      }
      .chips { margin-top: 30px; display: flex; gap: 10px; flex-wrap: wrap; }
      .chip {
        font-size: 15px; padding: 8px 14px; border-radius: 999px;
        border: 1px solid rgba(255,255,255,.16);
        background: rgba(255,255,255,.06); color: #dbe5ff;
      }
      .price {
        display: inline-block; margin-top: 12px; font-size: 15px; color: #8fe3d6;
      }
      .card {
        flex: 0 0 392px; border-radius: 22px; padding: 26px 26px 22px;
        background: linear-gradient(180deg, rgba(255,255,255,.1), rgba(255,255,255,.045));
        border: 1px solid rgba(255,255,255,.16);
        box-shadow: 0 40px 80px -30px rgba(0,0,0,.8);
        transform: rotate(-2.2deg);
      }
      .card-head {
        display: flex; justify-content: space-between;
        font-size: 12.5px; color: #97a6c4; letter-spacing: .01em;
      }
      .score { display: flex; align-items: flex-end; gap: 8px; margin-top: 16px; }
      .score b { font-size: 62px; line-height: .95; letter-spacing: -.05em; }
      .score small { font-size: 15px; color: #8b9bb8; padding-bottom: 8px; }
      .verdict {
        display: inline-block; margin-top: 10px; font-size: 12.5px; font-weight: 600;
        color: #ff8f8f; background: rgba(255,90,90,.14);
        border: 1px solid rgba(255,90,90,.3); border-radius: 999px; padding: 4px 10px;
      }
      .rows { margin-top: 18px; display: grid; gap: 9px; }
      .row { display: flex; align-items: center; gap: 9px; font-size: 14px; color: #d7e1f7; }
      .row i { width: 3px; height: 15px; border-radius: 2px; display: inline-block; }
      .foot {
        margin-top: 20px; padding-top: 14px; border-top: 1px solid rgba(255,255,255,.12);
        display: flex; justify-content: space-between; font-size: 12px; color: #8fa0bf;
      }
    </style>
  </head>
  <body>
    <div class="left">
      <span class="mark"><b></b>AuditForWhat</span>
      <h1>Website compliance, <em>proved</em>.</h1>
      <p class="lede">GDPR, ePrivacy, the EAA and thirteen more instruments, measured on your public site.</p>
      <div class="chips">
        <span class="chip">PDF in 24 hours</span>
        <span class="chip">Hash-chained ledger</span>
        <span class="chip">16 instruments</span>
      </div>
      <span class="price">29,99 € including VAT</span>
    </div>
    <div class="card">
      <div class="card-head"><span>audit · example.com</span><span>17 Oct 2026</span></div>
      <div class="score"><b>47</b><small>/ 100</small></div>
      <span class="verdict">non-conforming</span>
      <div class="rows">
        <div class="row"><i style="background:#ff5a5a"></i>No consent gate before analytics</div>
        <div class="row"><i style="background:#ff5a5a"></i>Privacy notice missing Art. 13 items</div>
        <div class="row"><i style="background:#ffb020"></i>Cookie table does not match the cookies</div>
        <div class="row"><i style="background:#22c98a"></i>security.txt published</div>
      </div>
      <div class="foot"><span>9 entries · sealed</span><span>b69f…3a</span></div>
    </div>
  </body>
</html>`;

async function main(): Promise<void> {
  const executablePath = findBrowser();
  if (!executablePath) {
    throw new Error(
      "No Chrome or Edge found. Install one, or set CHROME_PATH, then run npm run og:image again.",
    );
  }

  const browser = await puppeteer.launch({
    executablePath,
    headless: true,
    args: [
      "--no-sandbox",
      "--disable-dev-shm-usage",
      "--font-render-hinting=none",
    ],
  });
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1200, height: 630, deviceScaleFactor: 1 });
    await page.setContent(CARD, { waitUntil: "load" });
    const png = await page.screenshot({ type: "png" });
    writeFileSync(OUT, png);
    process.stdout.write(
      `wrote ${OUT} (${Math.round(png.length / 1024)} kB)\n`,
    );
  } finally {
    await browser.close();
  }
}

void main();
