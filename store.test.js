"use strict";
// تشغيل الاختبارات من فولدر الموقع:  node --test tests/*.test.js
const test = require("node:test"), assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const root = path.join(__dirname, "..");
const read = f => fs.readFileSync(path.join(root, f), "utf8");

function memory() {
  const m = new Map();
  return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) };
}
/* يشغّل common.js و db.js في بيئة وهمية ويرجّع اللي جواهم */
function load({ remote = false, fetch } = {}) {
  const localStorage = memory();
  const ctx = vm.createContext({
    window: { STORE_CONFIG: remote ? { supabaseUrl: "https://x.test", supabaseKey: "public" } : {} },
    location: { search: "?shop=demo", href: "https://x.test/" }, localStorage, sessionStorage: memory(),
    URLSearchParams, URL, Blob, AbortSignal, fetch, console, setTimeout, clearTimeout, crypto: globalThis.crypto, TextEncoder
  });
  vm.runInContext(read("common.js") + read("db.js") +
    ";globalThis.api={DB,orderTotals,toNumber,localMobile,normalizeSettings,normalizeProduct,sectionMoves}", ctx);
  return { ...ctx.api, localStorage };
}
const plain = v => JSON.parse(JSON.stringify(v));

test("كل ملفات الجافاسكربت سليمة", () => {
  for (const f of fs.readdirSync(root).filter(f => f.endsWith(".js"))) assert.doesNotThrow(() => new vm.Script(read(f), { filename: f }), f);
});

test("الصفحات بتطلب ملفات موجودة وبنفس رقم النسخة", () => {
  const versions = new Set();
  for (const page of ["index.html", "admin.html"])
    for (const [, file, v] of read(page).matchAll(/(?:src|href)="([\w-]+\.(?:js|css))\?v=(\d+)"/g)) {
      assert.ok(fs.existsSync(path.join(root, file)), `${page}: ${file}`);
      versions.add(v);
    }
  assert.equal(versions.size, 1);
});

test("الأرقام العربية ورقم الموبايل", () => {
  const { toNumber, localMobile } = load();
  assert.equal(toNumber("١٬٥٠٠"), 1500);
  assert.equal(toNumber("99,50"), 99.5);
  assert.ok(Number.isNaN(toNumber("abc")));
  assert.equal(localMobile("+20 101 234 5678"), "01012345678");
  assert.equal(localMobile("١٠١٢٣٤٥٦٧٨"), "01012345678");
});

test("إجمالي الطلب والتوصيل", () => {
  const { orderTotals } = load(), rows = [{ price: 100, qty: 2 }];
  const s = { delivery: "50", zones: "الجيزة=30", freeOver: "", freeQty: "" };
  assert.equal(orderTotals(rows, s, "القاهرة").total, 250);
  assert.equal(orderTotals(rows, s, "الجيزة").total, 230);
  assert.equal(orderTotals(rows, { ...s, freeOver: "200" }, "القاهرة").total, 200);
  assert.equal(orderTotals(rows, { ...s, freeQty: "2" }, "القاهرة").total, 200);
  assert.equal(orderTotals(rows, { ...s, delivery: "", zones: "" }, "القاهرة").fee, null);
});

test("المنتج اللي كميته صفر يبقى خلص", () => {
  const { normalizeProduct } = load();
  assert.equal(normalizeProduct({ id: "1", stock: 0 }).soldOut, true);
  assert.equal(normalizeProduct({ id: "1", stock: "" }).soldOut, false);
});

test("اكتشاف تغيير أسماء الأقسام", () => {
  const { sectionMoves } = load();
  const before = { categories: ["رجالي", "حريمي"], subcategories: { "رجالي": ["جينز", "قطن"] } };
  const products = [{ category: "رجالي", subcategory: "جينز" }, { category: "رجالي", subcategory: "" }, { category: "حريمي" }];
  const moves = (categories, subcategories = before.subcategories) => plain(sectionMoves(before, { categories, subcategories }, products));
  assert.deepEqual(moves(["ولادي", "حريمي"], { "ولادي": ["جينز", "قطن"] }), [{ cat: "رجالي", to: "ولادي", count: 2 }]);
  assert.deepEqual(moves(["رجالي", "حريمي"], { "رجالي": ["دينم", "قطن"] }), [{ cat: "رجالي", sub: "جينز", to: "دينم", count: 1 }]);
  assert.deepEqual(moves(["ولادي", "حريمي"], { "ولادي": ["دينم", "قطن"] }), [{ cat: "رجالي", to: "ولادي", count: 2 }, { cat: "ولادي", sub: "جينز", to: "دينم", count: 1 }]);
  assert.deepEqual(moves(["حريمي", "رجالي"]), [], "تغيير الترتيب مش تغيير اسم");
  assert.deepEqual(moves(["رجالي"]), [], "حذف قسم مش تغيير اسم");
  assert.deepEqual(moves(["رجالي", "حريمي", "أطفال"]), [], "إضافة قسم مش تغيير اسم");
});

test("وضع التجربة: نقل منتجات القسم", async () => {
  const { DB } = load();
  await DB.saveProduct({ id: "a", name: "x", category: "رجالي", subcategory: "جينز", images: [] });
  await DB.renameSections([{ cat: "ولادي", sub: "جينز", to: "دينم" }, { cat: "رجالي", to: "ولادي" }]);
  const p = (await DB.load(true)).products.find(x => x.id === "a");
  assert.deepEqual([p.category, p.subcategory], ["ولادي", "دينم"]);
});

/* خادم وهمي بيرجّع 1000 صف بالكتير زي Supabase */
function server(tables) {
  const calls = [];
  const fetch = async (url, opts) => {
    const u = new URL(url), q = u.searchParams; calls.push(u.pathname + u.search);
    let body, headers = {};
    if (u.pathname.endsWith("/token")) body = { access_token: "t", refresh_token: "r", expires_in: 3600 };
    else if (u.pathname.endsWith("shop_id_by_slug")) body = "shop1";
    else if (u.pathname.endsWith("is_shop_admin")) body = true;
    else if (u.pathname.endsWith("shop_status")) body = { active: true };
    else {
      let rows = tables[u.pathname.split("/").pop()] || [];
      const status = q.get("status");
      if (status) { const wanted = status.replace(/^(in\.\(|eq\.)|\)$/g, "").split(","); rows = rows.filter(r => wanted.includes(r.status)); }
      if (opts.headers.Prefer === "count=exact") headers = { "content-range": `0-0/${rows.length}` };
      const from = Number(q.get("offset") || 0);
      body = rows.slice(from, from + Math.min(1000, Number(q.get("limit") || 1000)));
    }
    return { ok: true, status: 200, headers: { get: k => headers[k] ?? null }, text: async () => JSON.stringify(body) };
  };
  return { fetch, calls };
}
const order = (i, status) => ({ id: "o" + i, order_no: i, status, created_at: new Date(1e12 + i * 1000).toISOString(), customer: {}, items: [], sub: 1, fee: 0, total: 1 });

test("اللوحة بتحمّل كل المنتجات حتى لو أكتر من 1000", async () => {
  const products = Array.from({ length: 2300 }, (_, i) => ({ id: "p" + i, data: { name: "x", price: 1 } }));
  const { DB } = load({ remote: true, fetch: server({ products, settings: [] }).fetch });
  await DB.login("a@x.com", "password");
  assert.equal((await DB.load(true)).products.length, 2300);
});

test("الطلبات: المفتوحة كلها، والمنتهية على دفعات", async () => {
  const orders = [];
  for (let i = 1; i <= 2500; i++) orders.push(order(i, i <= 10 ? "new" : i % 10 ? "done" : "cancelled"));
  orders.reverse();
  const { DB } = load({ remote: true, fetch: server({ orders }).fetch });
  await DB.login("a@x.com", "password");
  const some = await DB.listOrders(300);
  assert.equal(some.length, 310);
  assert.equal(some.filter(o => o.status === "new").length, 10, "الطلبات القديمة المفتوحة ماتستخباش");
  assert.equal((await DB.listOrders()).length, 2500);
  const counts = await DB.closedCounts();
  assert.equal(counts.done + counts.cancelled, 2490);
});
