"use strict";
const $ = (s, root = document) => root.querySelector(s);
const $$ = (s, root = document) => [...root.querySelectorAll(s)];
const DEFAULT_NAME = "متجرنا";

const DEFAULT_SETTINGS = {
  name: "", logo: "", phone: "", accent: "#1f3a5f",
  announcement: "تسوّق مجموعتنا الجديدة — أناقة بسيطة لكل يوم",
  heroTitle: "البساطة هي عنوان الأناقة.",
  heroText: "قطع مختارة بعناية، بتفاصيل هادئة وجودة تليق بيومك.",
  heroImage: "", zones: "", delivery: "", freeOver: "", freeQty: "", accent2: "",
  categories: ["رجالي", "حريمي", "أطفال", "أحذية", "إكسسوارات"],
  vodafoneCash: "", cardLink: "", transferInfo: "", cod: "", deposit: "", depositWallet: "", depositInsta: "", depositLink: "", theme: "classic", shape: "normal",
  facebook: "", instagram: "", tiktok: "", address: "", hours: "", shipTime: "", policy: ""
};

const esc = (s = "") => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const num = n => Number(n || 0).toLocaleString("en-US");
const money = n => `${num(n)} ج.م`;

/* تقبل صور مرفوعة (data) أو روابط https فقط */
const safeImage = src => typeof src === "string" &&
  (/^data:image\/(png|jpe?g|webp|gif);base64,[a-z0-9+/=]+$/i.test(src) || /^https?:\/\/[^\s"'<>]+$/i.test(src)) ? src : "";
const safeLink = url => /^https?:\/\/[^\s"'<>]+$/i.test(url || "") ? url : "";

/* تحويل الأرقام العربية، وتوحيد الحروف علشان البحث يلاقي «احذيه» = «أحذية» */
const latinDigits = v => String(v || "").replace(/[٠-٩۰-۹]/g, c => c.charCodeAt(0) & 15);
/* يقبل رقم الموبايل بأي شكل: عربي، مسافات، +20، 0020، أو من غير الصفر */
const localMobile = v => {
  let d = latinDigits(v).replace(/\D/g, "").replace(/^00/, "");
  if (d.length > 11 && d.startsWith("20")) d = d.slice(2);
  return d.length === 10 && d[0] === "1" ? "0" + d : d;
};
const normalizeText = v => latinDigits(v).toLowerCase().replace(/[\u064B-\u0652ـ]/g, "")
  .replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي").trim();

function waNumber(value) {
  let n = latinDigits(value).replace(/\D/g, "").replace(/^00/, "");
  if (/^01\d{9}$/.test(n)) n = "2" + n;
  return n;
}

const SHAPES = {
  "رجالي": '<path d="M42 22l18 10 18-10 24 14-10 24-10-5v57H38V55l-10 5-10-24z"/><path d="M60 32v80" fill="none" stroke="#fff" stroke-width="2"/>',
  "حريمي": '<path d="M46 18h7c1 8 13 8 14 0h7l-3 32 23 66H26l23-66z"/>',
  "أطفال": '<path d="M42 32l10 6h16l10-6 22 16-11 17-9-6v45H40V59l-9 6-11-17z"/>',
  "أحذية": '<path d="M20 68l26 2c10 16 32 14 46 18 12 3 16 8 16 18H20z"/>',
  "إكسسوارات": '<path d="M30 52h60l8 58H22z"/><path d="M45 60V42c0-20 30-20 30 0v18" fill="none" stroke="currentColor" stroke-width="6"/>'
};
const art = cat => `<svg class="art" viewBox="0 0 120 135" fill="currentColor" aria-hidden="true">${Object.hasOwn(SHAPES, cat) ? SHAPES[cat] : SHAPES["إكسسوارات"]}</svg>`;

const GOVS = "القاهرة،الجيزة،الإسكندرية،القليوبية،الدقهلية،الشرقية،الغربية،المنوفية،البحيرة،كفر الشيخ،دمياط،بورسعيد،الإسماعيلية،السويس،الفيوم،بني سويف،المنيا،أسيوط،سوهاج،قنا،الأقصر،أسوان،البحر الأحمر،الوادي الجديد،مطروح،شمال سيناء،جنوب سيناء".split("،");
/* سطر لكل محافظة: القاهرة=60 */
const parseZones = text => Object.fromEntries(String(text || "").split("\n").map(l => l.split("=").map(x => x.trim())).filter(x => x[0] && x[1]).map(([g, v]) => [g, Number(latinDigits(v))]));

const list = v => Array.isArray(v) ? v.map(x => String(x).trim()).filter(Boolean) : [];

function normalizeSettings(raw) {
  const s = Object.assign({ eyebrow: "مجموعة الموسم الجديد", helpTitle: "محتاج مساعدة؟", helpText: "ابعت لنا على واتساب ونرد عليك.", benefit: "", proof: "on", holdHours: "6", codHold: "", fbPixel: "", ttPixel: "" }, DEFAULT_SETTINGS, raw);
  s.categories = list(s.categories);
  if (!s.categories.length) s.categories = [...DEFAULT_SETTINGS.categories];
  s.subcategories = Object.fromEntries(s.categories.map(c => [c, [...new Set(list(s.subcategories?.[c]))]]).filter(x => x[1].length));
  if (!/^#[0-9a-f]{6}$/i.test(s.accent)) s.accent = DEFAULT_SETTINGS.accent;
  if (s.benefit === "اختيارات متنوعة") s.benefit = "";
  s.logo = safeImage(s.logo); s.heroImage = safeImage(s.heroImage);
  return s;
}
/* الأقسام اللي اتغير اسمها بين الإعدادات القديمة والجديدة */
function renamedPairs(before, after) {
  const gone = before.filter(x => !after.includes(x)), came = after.filter(x => !before.includes(x));
  if (gone.length === 1 && came.length === 1) return [[gone[0], came[0]]];
  if (before.length !== after.length) return [];
  return before.map((x, i) => [x, after[i]]).filter(([a, b]) => gone.includes(a) && came.includes(b));
}
/* نقلات المنتجات المطلوبة، ومعاها عدد المنتجات اللي هتتأثر (اللي صفر منتجات بيتشال) */
function sectionMoves(before, after, products) {
  const cats = renamedPairs(before.categories, after.categories);
  const oldName = c => cats.find(x => x[1] === c)?.[0] || c;
  const moves = cats.map(([cat, to]) => ({ cat, to, count: products.filter(p => p.category === cat).length }));
  for (const c of after.categories) {
    const was = oldName(c);
    for (const [s, to] of renamedPairs(before.subcategories?.[was] || [], after.subcategories?.[c] || []))
      moves.push({ cat: c, sub: s, to, count: products.filter(p => p.category === was && p.subcategory === s).length });
  }
  return moves.filter(m => m.count);
}
/* الصور الجديدة ليها نسخة مصغرة: _ht. للكبيرة و _th. للصغيرة */
const thumbOf = url => String(url).replace("_ht.", "_th.");
/* كمية لكل مقاس ولون: {"M|أسود": 3} */
const variantKey = (size, color) => `${size || ""}|${color || ""}`;
const variantKeys = (sizes, colors) => (sizes.length ? sizes : [""]).flatMap(s => (colors.length ? colors : [""]).map(c => variantKey(s, c)));
const hasVariants = p => !!p.variants && Object.keys(p.variants).length > 0;
const cleanVariants = v => Object.fromEntries(Object.entries(v && typeof v === "object" ? v : {}).map(([k, n]) => [k, Math.max(0, Math.floor(Number(n)) || 0)]));

function normalizeProduct(p) {
  return {
    id: String(p.id).replace(/[^\w-]/g, ""), name: String(p.name || ""), price: Number(p.price) || 0, oldPrice: Number(p.oldPrice) || 0,
    category: String(p.category || ""), subcategory: String(p.subcategory || ""), sizes: list(p.sizes), colors: list(p.colors), variants: cleanVariants(p.variants), description: String(p.description || ""), sizeChart: String(p.sizeChart || ""),
    images: list(p.images).filter(safeImage), stock: p.stock === "" || p.stock == null ? "" : Math.max(0, Math.floor(Number(p.stock)) || 0), soldOut: !!p.soldOut || String(p.stock) === "0", isNew: !!p.isNew, hidden: !!p.hidden
  };
}

function applyBrand(s) {
  // لون فاتح جدًا على خلفية فاتحة (أو غامق على غامقة) كان بيخفي الزراير
  const lum = h => [.2126, .7152, .0722].reduce((t, w, i) => { const v = parseInt(h.slice(1 + i * 2, 3 + i * 2), 16) / 255; return t + w * (v <= .04 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); }, 0);
  const BG = { classic: "#ffffff", cream: "#fbf6ec", rose: "#fde8ee", mint: "#e3f4eb", sky: "#e4f1fd", lavender: "#eee8fc", peach: "#ffeade", sand: "#efe6d3", dark: "#131315", navy: "#0f172a", forest: "#0f1f19", plum: "#1c1228", coffee: "#1e1612", wine: "#230f16" };
  const bg = lum(BG[s.theme] || BG.classic), darkBg = bg < .2;
  const ratio = h => (Math.max(lum(h), bg) + .05) / (Math.min(lum(h), bg) + .05);
  /* نفتّح أو نغمّق اللون لحد ما يبان على الخلفية */
  const visible = h => {
    let c = h;
    for (let k = 1; k <= 10 && ratio(c) < 3; k++)
      c = "#" + [1, 3, 5].map(i => { const v = parseInt(h.slice(i, i + 2), 16); return Math.round(v + ((darkBg ? 255 : 0) - v) * k / 10).toString(16).padStart(2, "0"); }).join("");
    return c;
  };
  const accent = visible(s.accent);
  document.documentElement.style.setProperty("--accent", accent);
  document.documentElement.style.setProperty("--accent2", /^#[0-9a-f]{6}$/i.test(s.accent2) ? visible(s.accent2) : accent);
  document.documentElement.style.setProperty("--on-accent", lum(accent) > .36 ? "#141312" : "#ffffff");
  Object.assign(document.documentElement.dataset, { theme: s.theme, shape: s.shape });
  $$("[data-store-name]").forEach(el => {
    el.textContent = "";
    if (s.logo) { const i = new Image(); i.src = s.logo; i.alt = ""; el.append(i); }
    el.append(s.name || DEFAULT_NAME);
  });
}

/* رقم مكتوب بأي لوحة مفاتيح (عربي أو إنجليزي) */
const toNumber = v => {
  let t = latinDigits(v).replace(/[\s٬]/g, "").replace("٫", ".").replace(/،/g, ",");
  if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(t)) t = t.replace(/,/g, ""); // 1,500 = ألف وخمسمية
  else t = t.replace(/^(\d+),(\d{1,2})$/, "$1.$2"); // 99,50 = تسعة وتسعين ونص
  return /^\d+(\.\d+)?$/.test(t) ? Number(t) : NaN;
};

let toastTimer;
function toast(msg) {
  const el = $("#toast");
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), 3200);
}

/* إجمالي الطلب: نفس حساب create_order في قاعدة البيانات */
function orderTotals(rows, s, gov) {
  const sub = rows.reduce((a, x) => a + Number(x.price) * x.qty, 0);
  const zones = parseZones(s.zones);
  let fee = gov in zones ? zones[gov] : s.delivery === "" || s.delivery == null ? null : Number(s.delivery);
  if (s.freeOver !== "" && s.freeOver != null && sub >= Number(s.freeOver)) fee = 0;
  const pieces = rows.reduce((a, x) => a + x.qty, 0);
  if (Number(s.freeQty) > 0 && pieces >= Number(s.freeQty)) fee = 0;
  return { sub, pieces, fee, total: sub + (fee || 0) };
}

const depositPercent = s => Number(/^([1-9]\d?)%$/.exec(s.deposit)?.[1] || 50);

function depositAmount(s, total) {
  return s.deposit ? Math.ceil(total * depositPercent(s) / 100) : 0;
}
