// فحص النسخة المنشورة: قراءة بس، مابيعملش طلبات ولا بيغيّر بيانات
import fs from "node:fs";
const cfg = fs.readFileSync("config.js", "utf8");
const pick = (k) => cfg.match(new RegExp(k + ': "([^"]+)"'))?.[1]?.replace(/\/$/, "");
const supa = pick("supabaseUrl"), key = pick("supabaseKey");
const data = supa ? supa + "/rest/v1" : pick("dataApiUrl"), auth = pick("authUrl"), api = pick("apiUrl"), images = pick("imagesUrl");
const site = (process.env.SITE || "").replace(/\/$/, "");
if (!site || site.includes("YOUR-PROJECT") || (supa ? [data, key] : [data, auth, api, images]).some((u) => !u || u.includes("XXX"))) throw new Error("اكتب SITE وروابط config.js الأول");
const origin = new URL(site).origin;
const slug = fs.readFileSync("shops.txt", "utf8").split("\n").map((s) => s.trim()).find((s) => /^[a-z0-9-]+$/.test(s));
let bad = 0;
async function check(name, fn) {
  let ok = false, why = "";
  try { ok = await fn(); } catch (e) { why = e.message; }
  if (!ok) bad++;
  console.log(`${ok ? "✅" : "❌"} ${name} ${why}`);
}
let token;
const call = (path, body) => fetch(data + path, { method: body ? "POST" : "GET", headers: { ...(supa ? { apikey: key } : { Authorization: "Bearer " + token }), "Content-Type": "application/json" }, body: body && JSON.stringify(body) });

if (!supa) {
  await check("الزائر بياخد توكن", async () => (token = (await (await fetch(auth + "/token/anonymous", { headers: { Origin: origin } })).json()).token));
  await check("محدش يقدر يزوّر عنوان IP (حدود الطلبات)", async () => {
    const ip = await (await fetch(api + "/ip", { headers: { "cf-connecting-ip": "203.0.113.7", "x-forwarded-for": "203.0.113.7", "x-real-ip": "203.0.113.7" } })).text();
    return ip !== "no ip" && !ip.includes("203.0.113.7");
  });
  await check("الدالة شايفة IP الجهاز نفسه مش وسيط", async () => (await (await fetch(api + "/ip")).text()) === (await (await fetch("https://api.ipify.org")).text()));
  await check("الدالة قابلة موقعك (CORS)", async () => (await fetch(api + "/rpc/check_coupon", { method: "OPTIONS" })).headers.get("access-control-allow-origin") === origin);
}
await check(`المتجر ${slug ?? "(ضيف اسمه في shops.txt)"} بيفتح`, async () => (await (await call("/rpc/shop_public", { p_slug: slug })).json())?.active === true);
await check("الزائر مايقراش الطلبات", async () => { const r = await call("/orders?select=id&limit=1"); return r.status === 401 || r.status === 403; });
if (!supa) {
  await check("الطلب مايتعملش غير من الدالة", async () => { const r = await call("/rpc/create_order", { p_shop_slug: "x", p_items: [], p_customer: {} }); return [401, 403, 404].includes(r.status); });
  await check("رفع الصور من غير دخول مرفوض", async () => (await fetch(`${api}/images/00000000-0000-0000-0000-000000000000/x.jpg`, { method: "PUT", headers: { "Content-Type": "image/jpeg" }, body: "x" })).status === 403);
}
await check("الزائر مايمسحش طلبات", async () => [401, 403].includes((await call("/rpc/delete_order", { p_shop: "00000000-0000-0000-0000-000000000000", p_id: "x" })).status));
await check("ملفات الاختبار مش منشورة", async () => !(await (await fetch(site + "/tests/store.test.js")).text()).includes("node:test"));
await check("الصفحة الناقصة بترجّع 404", async () => (await fetch(site + "/s/no-such/none.html")).status === 404);
process.exit(bad ? 1 : 0);
