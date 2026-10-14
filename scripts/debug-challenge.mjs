// Direct diagnosis of the browser transport against a challenged host.
// Prints what the tab actually shows, so we stop guessing.
import path from "node:path";
import { fileURLToPath } from "node:url";
import puppeteer from "puppeteer-core";

const url = process.argv[2] ?? "https://www.selfhack.ai/";
const mode = process.argv[3] ?? "fresh"; // fresh | persistent | headed
const exe = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const here = path.dirname(fileURLToPath(import.meta.url));

const userDataDir =
  mode === "fresh"
    ? path.join(here, "..", "data", "debug-profile")
    : path.join(here, "..", "data", "browser-profile");

const browser = await puppeteer.launch({
  executablePath: exe,
  headless: mode !== "headed",
  userDataDir,
  defaultViewport: { width: 1440, height: 900 },
  args: ["--window-size=1440,900"],
});
const tab = await browser.newPage();
await tab.setUserAgent(
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
);
await tab.evaluateOnNewDocument(() => {
  Object.defineProperty(navigator, "webdriver", { get: () => undefined });
});

const t0 = Date.now();
const resp = await tab.goto(url, { waitUntil: "domcontentloaded", timeout: 30000 }).catch((e) => {
  console.log("goto error:", e.message);
  return null;
});
console.log(`status=${resp?.status()} dt=${Date.now() - t0}ms`);

for (let i = 0; i < 25; i++) {
  const title = await tab.title();
  const head = (await tab.content()).slice(0, 1500);
  const challenged = /just a moment|challenge-platform|cf-chl|checking your browser/i.test(head) || /^just a moment/i.test(title);
  console.log(`[${i}] title="${title}" challenged=${challenged} url=${tab.url()}`);
  if (!challenged) {
    const html = await tab.content();
    console.log("CLEARED. bytes=", html.length);
    console.log("body sample:", html.replace(/\s+/g, " ").slice(0, 400));
    break;
  }
  await new Promise((r) => setTimeout(r, 2000));
}

const cookies = await tab.cookies();
console.log("cookies:", cookies.map((c) => c.name).join(", ") || "(none)");
await browser.close();
