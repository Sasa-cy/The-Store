// صفحة ثابتة لكل متجر ومنتج علشان البحث ومعاينة واتساب
import fs from "node:fs";
const cfg = fs.readFileSync("config.js", "utf8");
const pick = k => cfg.match(new RegExp(k + ': "([^"]+)"'))?.[1];
const supa = pick("supabaseUrl"), url = supa ? `${supa.replace(/\/$/, "")}/rest/v1` : pick("dataApiUrl"), authUrl = pick("authUrl");
const site = process.env.SITE.replace(/\/$/, "");
if (!url || url.includes("XXX") || (supa ? !pick("supabaseKey") : !authUrl)) throw new Error("config.js ناقص");
let headers;
if (supa) headers = { apikey: pick("supabaseKey"), "Content-Type": "application/json" };
else {
  const auth = await fetch(`${authUrl}/token/anonymous`, { headers: { Origin: new URL(site).origin } });
  if (!auth.ok) throw new Error(`token: ${auth.status} (اتأكد إن ${site} في Trusted domains)`);
  headers = { Authorization: `Bearer ${(await auth.json()).token}`, "Content-Type": "application/json" };
}
const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const links = [];
function page(path, title, about, image, target, ld) {
  const full = `${site}/${path}`, img = /^https:/.test(image || "") ? image : `${site}/icon-512.png`;
  fs.writeFileSync(path, `<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(title)}</title><meta name="description" content="${esc(about)}"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(about)}"><meta property="og:image" content="${esc(img)}"><link rel="canonical" href="${esc(full)}">${ld ? `<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, "\\u003c")}</script>` : ""}<h1>${esc(title)}</h1><p>${esc(about)}</p><a href="${esc(target)}">افتح المتجر</a><img src="${esc(img)}" alt="${esc(title)}" style="max-width:100%"><script>location.replace(${JSON.stringify(target).replace(/</g, "\\u003c")})</script></html>`);
  links.push(full);
}
for (const slug of fs.readFileSync("shops.txt", "utf8").split("\n").map(s => s.trim()).filter(s => /^[a-z0-9-]+$/.test(s))) {
  const res = await fetch(`${url}/rpc/shop_public`, { method: "POST", headers, body: JSON.stringify({ p_slug: slug }) });
  if (!res.ok) throw new Error(`${slug}: ${res.status}`);
  const shop = await res.json();
  if (!shop?.active) { fs.rmSync(`s/${slug}`, { recursive: true, force: true }); continue; }
  fs.rmSync(`s/${slug}`, { recursive: true, force: true }); fs.mkdirSync(`s/${slug}`, { recursive: true });
  const st = shop.settings, name = st.name || slug;
  page(`s/${slug}/index.html`, name, st.heroText || `تسوّق من ${name}`, st.heroImage || st.logo, `../../index.html?shop=${slug}`);
  for (const p of shop.products) if (/^[\w-]+$/.test(p.id))
    page(`s/${slug}/${p.id}.html`, `${p.data.name} | ${name}`, p.data.description || `${p.data.name} بسعر ${p.data.price} ج`, p.data.images?.[0], `../../index.html?shop=${slug}#p=${p.id}`,
      { "@context": "https://schema.org", "@type": "Product", name: p.data.name, image: p.data.images?.[0], description: p.data.description, offers: { "@type": "Offer", price: p.data.price, priceCurrency: "EGP" } });
}
fs.writeFileSync("sitemap.xml", `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${links.map(l => `<url><loc>${esc(l)}</loc></url>`).join("")}</urlset>`);
fs.writeFileSync("robots.txt", `User-agent: *\nAllow: /\nSitemap: ${site}/sitemap.xml\n`);
