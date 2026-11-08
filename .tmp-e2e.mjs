import http from "node:http";
const O = "http://localhost:5252", H = { authorization: "Bearer devtoken" }, C = 1000;
const locs = Array.from({ length: C }, (_, i) => `${O}/product/${i + 1}`);
const sm = `<?xml version="1.0"?><urlset>${locs.map((u) => `<url><loc>${u}</loc></url>`).join("")}</urlset>`;
const html = (t) => `<!doctype html><html lang="en"><head><title>${t}</title><meta name="description" content="fixture"></head><body><h1>${t}</h1><a href="/privacy">Privacy</a><a href="/imprint">Imprint</a><a href="/pricing">Pricing</a><p>No personal data is collected.</p></body></html>`;
const srv = http.createServer((q, r) => {
  const p = new URL(q.url, O).pathname;
  if (p === "/robots.txt") { r.writeHead(200, { "content-type": "text/plain" }); r.end(`User-agent: *\nSitemap: ${O}/sitemap.xml\n`); return; }
  if (p === "/sitemap.xml") { r.writeHead(200, { "content-type": "application/xml" }); r.end(sm); return; }
  r.writeHead(200, { "content-type": "text/html" });
  r.end(html(/^\/product\/\d+$/.test(p) ? `Product ${p.split("/").pop()}` : "Catalogue"));
});
await new Promise((r) => srv.listen(5252, r));
const st = await fetch("http://localhost:5240/api/audits", { method: "POST", headers: { ...H, "content-type": "application/json" }, body: JSON.stringify({ url: `${O}/` }) });
const rd = st.body.getReader(); let b = "", id = null;
while (!id) { const { value, done } = await rd.read(); if (done) break; b += new TextDecoder().decode(value); const m = b.match(/audit_[0-9a-f-]{36}/); if (m) id = m[0]; }
rd.cancel().catch(() => {});
let rec = null;
for (let i = 0; i < 60; i++) { const x = await fetch(`http://localhost:5240/api/audits/${id}`, { headers: H }); if (x.ok) { try { rec = await x.json(); } catch {} if (rec?.scorecard) break; } await new Promise((s) => setTimeout(s, 2000)); }
srv.close();
const h = await (await fetch("http://localhost:5240/api/health")).json();
const m = { healthMaxPages: h.crawl?.maxPages, healthSitemap: h.crawl?.sitemapPages, pages: rec?.crawl?.pages?.length, discovered: rec?.crawl?.discovered, coverage: rec?.crawl?.coverage };
console.log(JSON.stringify(m));
const ok = m.pages <= 15 && (m.discovered ?? 0) >= C;
console.log("pass:", ok);
process.exit(ok ? 0 : 1);
