"use strict";
const SHOP_KEY = (new URLSearchParams(location.search).get("shop") || "").toLowerCase();
const CART_KEY = "shop_cart:" + SHOP_KEY, CUSTOMER_KEY = "shop_customer:" + SHOP_KEY, FAV_KEY = "shop_favs:" + SHOP_KEY;
const SAVED_FIELDS = ["name", "mobile", "gov", "address"];
const PAY = { cod: "الدفع عند الاستلام", card: "فيزا", vodafone: "فودافون كاش", transfer: "إنستاباي / محفظة", deposit: "عربون والباقي عند الاستلام" };
const TRACK = { new: "استلمنا طلبك ومستني التأكيد", confirmed: "تم التأكيد", shipped: "في الشحن", done: "تم التسليم", cancelled: "ملغي" };
const PAGE = 24, HOME_COUNT = 8, SALE = "__sale", REQ_KEY = "shop_req:" + SHOP_KEY;
let lastReq = null;
let coupon = null, data, cart = [], favs = [], category = "", sub = "", favOnly = false, sending = false, buyNow = null, shown = PAGE;
/* buyNow = شراء مباشر من غير ما يلمس الحقيبة */
const bagRows = () => buyNow ? [buyNow] : cart;

const readStore = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key)) || fallback; } catch { return fallback; } };
const readList = key => { const v = readStore(key, []); return Array.isArray(v) ? v.filter(Boolean) : []; };
const writeStore = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch {} };
const findProduct = id => data.products.find(p => p.id === id);
const picture = (p, lazy = true) => p.images[0] ? `<img src="${esc(thumbOf(p.images[0]))}" alt="${esc(p.name)}"${lazy ? ' loading="lazy"' : ""} decoding="async">` : art(p.category);
const onSale = p => p.oldPrice > p.price;
const discountOf = p => Math.round((1 - p.price / p.oldPrice) * 100);
const priceHtml = p => `<b>${money(p.price)}</b>${onSale(p) ? ` <s>${money(p.oldPrice)}</s>` : ""}`;
/* أقصى كمية مسموحة للمنتج الواحد: 10 أو المتاح في المخزون */
const stockOf = (p, size, color) => hasVariants(p) ? p.variants[variantKey(size, color)] || 0 : p.stock === "" ? 10 : p.stock;
const maxQty = (p, size, color) => Math.min(10, stockOf(p, size, color));
/* كام قطعة كمان ينفع تتضاف: حد 10 للمنتج كله + المتاح من المقاس واللون */
function roomFor(p, size, color, rows) {
  const same = rows.filter(x => x.id === p.id);
  const variant = same.filter(x => !hasVariants(p) || (x.size === size && x.color === color)).reduce((a, x) => a + x.qty, 0);
  return Math.max(0, Math.min(10 - same.reduce((a, x) => a + x.qty, 0), stockOf(p, size, color) - variant));
}
const heartIcon = '<svg viewBox="0 0 24 24"><path d="M12 20s-8-4.9-8-10.8A4.4 4.4 0 0 1 12 6.7a4.4 4.4 0 0 1 8 2.5C20 15.1 12 20 12 20z"/></svg>';

/* الصور تظهر بنعومة أول ما تحمل */
const imageReady = e => { if (e.target.tagName === "IMG") e.target.classList.add("loaded"); };
document.addEventListener("load", imageReady, true);
document.addEventListener("error", e => {
  const img = e.target;
  /* لو المصغرة مش موجودة نعرض الكبيرة */
  if (img.tagName === "IMG" && img.src.includes("_th.")) img.src = img.src.replace("_th.", "_ht.");
  else imageReady(e);
}, true);

let pixelsOn = false;
const addScript = src => document.head.append(Object.assign(document.createElement("script"), { async: true, src }));
/* المتصفح اللي فيه جلسة تاجر مايحمّلش سكربتات خارجية: المتجر واللوحة على نفس النطاق */
const merchantHere = () => { try { return Object.keys(localStorage).some(k => k.startsWith("sasa_auth_")); } catch { return false; } };
globalThis.addEventListener?.("storage", e => { if (pixelsOn && e.newValue && e.key?.startsWith("sasa_auth_")) location.reload(); });
function startPixels(s) {
  if (pixelsOn || merchantHere() || !(/^\d+$/.test(s.fbPixel) || /^[A-Z0-9]+$/i.test(s.ttPixel))) return;
  let ok = null; try { ok = localStorage.getItem("ads_consent"); } catch {}
  if (ok === "no") return;
  if (ok !== "yes") {
    if (document.querySelector(".consent")) return;
    const box = document.createElement("div"); box.className = "consent";
    box.innerHTML = '<span>بنستخدم أدوات قياس الإعلانات. موافق؟</span><button type="button" data-v="yes">موافق</button><button type="button" data-v="no">لا</button>';
    box.onclick = e => { const v = e.target.dataset.v; if (!v) return; try { localStorage.setItem("ads_consent", v); } catch {} box.remove(); if (v === "yes") startPixels(s); };
    document.body.append(box); return;
  }
  pixelsOn = true;
  if (/^\d+$/.test(s.fbPixel)) {
    const f = window.fbq = function () { f.callMethod ? f.callMethod.apply(f, arguments) : f.queue.push(arguments); };
    f.queue = []; f.loaded = true; f.version = "2.0";
    addScript("https://connect.facebook.net/en_US/fbevents.js");
    f("init", s.fbPixel); f("track", "PageView");
  }
  if (/^[A-Z0-9]+$/i.test(s.ttPixel)) {
    const id = s.ttPixel, src = "https://analytics.tiktok.com/i18n/pixel/events.js", q = window.ttq = [];
    window.TiktokAnalyticsObject = "ttq";
    q.track = (...a) => q.push(["track", ...a]); q.page = () => q.push(["page"]);
    q._i = { [id]: Object.assign([], { _u: src }) }; q._t = { [id]: Date.now() }; q._o = { [id]: {} };
    addScript(`${src}?sdkid=${id}&lib=ttq`); q.page();
  }
}
const pixel = (fb, tt, value) => {
  const data = value === undefined ? {} : { value, currency: "EGP" };
  window.fbq?.("track", fb, data); window.ttq?.track(tt, data);
};

function applySettings() {
  const s = data.settings;
  applyBrand(s);
  renderPay();
  document.title = s.name || DEFAULT_NAME;
  const about = s.heroText || `تسوّق من ${document.title} واطلب أونلاين`;
  for (const [sel, text] of [['meta[name="description"]', about], ['meta[property="og:description"]', about], ['meta[property="og:title"]', document.title]]) {
    const m = $(sel); if (m) m.content = text;
  }
  $('meta[name="theme-color"]').content = getComputedStyle(document.documentElement).getPropertyValue("--paper").trim() || "#ffffff";
  $("#announcement").textContent = s.announcement;
  $("#announcement").classList.toggle("hidden", !s.announcement);
  $("#heroTitle").textContent = s.heroTitle;
  $(".eyebrow").textContent = s.eyebrow;
  $("#benefit").textContent = s.benefit;
  $("#benefit").parentElement.classList.toggle("hidden", !s.benefit);
  $("#contact h2").textContent = s.helpTitle;
  $("#contact p").textContent = s.helpText;
  startPixels(s);
  if (s.logo) $('link[rel="icon"]').href = s.logo;
  $(".foot-bottom")?.remove();
  $("#payChips").innerHTML = payMethods(s).map(k => `<span>${PAY[k]}</span>`).join("");
  $("footer").insertAdjacentHTML("beforeend", `<p class="foot-bottom">© ${new Date().getFullYear()} ${esc(s.name || DEFAULT_NAME)}. جميع الحقوق محفوظة.</p>`);
  $(".wa-float")?.remove();
  if (waNumber(s.phone)) document.body.insertAdjacentHTML("beforeend", `<a class="wa-float" href="https://wa.me/${waNumber(s.phone)}" target="_blank" rel="noopener" aria-label="تواصل على واتساب"><svg viewBox="0 0 24 24"><path d="M4 20l1.3-4A8 8 0 1 1 8 18.700z"/></svg></a>`);
  $("#heroText").textContent = s.heroText;
  $("#home").classList.toggle("has-image", !!s.heroImage);
  $("#heroArt").innerHTML = s.heroImage ? `<img src="${esc(s.heroImage)}" alt="" decoding="async">` : "";

  if (category && category !== "الكل" && category !== SALE && !s.categories.includes(category)) category = "";
  if (sub && !subsIn(category).includes(sub)) sub = "";
  const cats = ["الكل", ...s.categories, ...(data.products.some(onSale) ? [SALE] : [])];
  const catLink = c => `<a href="#products" data-cat="${esc(c)}" class="${c === SALE ? "sale" : ""}${c === category ? " active" : ""}">${esc(catName(c))}</a>`;
  $("#mainNav").innerHTML = cats.map(catLink).join("");
  $("#menuLinks").innerHTML = cats.map(c => catLink(c) + subsIn(c).map(x => `<a href="#products" data-cat="${esc(c)}" data-sub="${esc(x)}" class="sub-link${c === category && x === sub ? " active" : ""}">${esc(x)}</a>`).join("")).join("") + `<div class="menu-more"><a href="#track">📦 تتبع طلبك</a><a href="#contact">💬 تواصل معنا</a></div>`;
  $("#filters").innerHTML = cats.map(c => `<button class="filter${c === category ? " active" : ""}" data-cat="${esc(c)}">${c === "الكل" ? "الكل" : esc(catName(c))}</button>`).join("");
  /* مربعات الأقسام: بس الأقسام اللي فيها منتجات */
  const tiles = s.categories.filter(c => data.products.some(p => p.category === c));
  $("#cats").innerHTML = tiles.map(c => {
    const p = data.products.find(x => x.category === c && x.images[0]);
    return `<a href="#products" data-cat="${esc(c)}"><span>${p ? `<img src="${esc(thumbOf(p.images[0]))}" alt="" loading="lazy">` : art(c)}</span><b>${esc(c)}</b></a>`;
  }).join("");
  $("#cats").classList.toggle("hidden", tiles.length < 2);
  const filled = c => subsIn(c).filter(x => data.products.some(p => p.category === c && p.subcategory === x));
  $("#subHome").innerHTML = s.categories.filter(c => filled(c).length).map(c => `<h3>${esc(c)}</h3><div class="sub-tiles">${filled(c).map(x => subTile(c, x)).join("")}</div>`).join("");
  $("#deliveryNote").textContent = freeRule(s) || "نأكد معك التفاصيل";
  $("#contact").classList.toggle("hidden", !waNumber(s.phone));

  const privacy = "بنستخدم اسمك ورقمك وعنوانك علشان نوصّل طلبك ونتواصل معاك بخصوصه. وبنسجل عنوان الـ IP لمنع الطلبات الوهمية، وبيتمسح بعد 7 أيام. بيانات الطلب بتفضل عند المتجر لحد ما تطلب مسحها." + (s.fbPixel || s.ttPixel ? " وبنستخدم أدوات قياس الإعلانات من فيسبوك أو تيك توك." : "");
  const info = [["الشحن والتوصيل", s.shipTime], ["الاستبدال والاسترجاع", s.policy], ["الخصوصية", privacy],
    ["تواصل معنا", [s.phone, s.address, s.hours].filter(Boolean).join("\n")]].filter(x => x[1]);
  $("#info").innerHTML = info.map(([t, v]) => `<details><summary>${t}</summary><p>${esc(v)}</p></details>`).join("");
  $("#info").classList.toggle("hidden", !info.length);
  $("#social").innerHTML = [["فيسبوك", s.facebook], ["إنستجرام", s.instagram], ["تيك توك", s.tiktok]]
    .filter(x => safeLink(x[1])).map(([t, u]) => `<a href="${esc(u)}" target="_blank" rel="noopener">${t}</a>`).join("");
}

const subsIn = c => data.settings.subcategories?.[c] || [];
/* خانة القسم الفرعي: صورة أول منتج فيه، ولو لسه فاضي رسمة القسم */
function subTile(c, x, tag = "a") {
  const p = data.products.find(p => p.category === c && (!x || p.subcategory === x) && p.images[0]);
  return `<${tag} ${tag === "a" ? 'href="#products"' : 'type="button"'} data-cat="${esc(c)}" data-sub="${esc(x)}"${tag === "button" && x === sub ? ' class="active"' : ""}><span>${p ? `<img src="${esc(thumbOf(p.images[0]))}" alt="" loading="lazy">` : art(c)}</span><b>${x ? esc(x) : "الكل"}</b></${tag}>`;
}
const pieces = n => n === 1 ? "قطعة" : n === 2 ? "قطعتين" : `${num(n)} ${n <= 10 ? "قطع" : "قطعة"}`;
const catName = c => c === "الكل" ? "كل المنتجات" : c === SALE ? "التخفيضات" : c;
const isHome = () => !category && !favOnly && !$("#search").value.trim();
const freeRule = s => {
  const r = [Number(s.freeQty) > 0 && `${pieces(Number(s.freeQty))} أو أكتر`, Number(s.freeOver) > 0 && `طلب من ${money(s.freeOver)}`].filter(Boolean);
  return r.length ? "مجاني عند " + r.join(" أو ") : "";
};
const PAY_ICON = { cod: "💵", vodafone: "📱", transfer: "🏦", card: "💳", deposit: "🔒" };
const PAY_SUB = { cod: "ادفع لما الطلب يوصلك", vodafone: "تحويل من محفظتك", transfer: "تحويل بنكي أو محفظة", card: "صفحة دفع آمنة", deposit: "احجز بجزء من المبلغ" };
const depositReady = s => !!(depositAmount(s, Infinity) && (s.depositWallet || s.depositInsta || /^https:\/\//i.test(s.depositLink)));
const payMethods = s => {
  const m = [];
  if (s.vodafoneCash) m.push("vodafone");
  if (/^https:\/\//i.test(s.cardLink)) m.push("card");
  if (s.transferInfo) m.push("transfer");
  if (depositReady(s)) m.push("deposit");
  if (s.cod === "on" || !m.length) m.unshift("cod");
  return m;
};
function renderPay() {
  const s = data.settings, list = payMethods(s);
  const old = $("#payMethods input:checked")?.value, pick = list.includes(old) ? old : list[0];
  $("#payMethods").innerHTML = list.map(k => `<label class="pay"><input type="radio" name="payment" value="${k}"${k === pick ? " checked" : ""}><i aria-hidden="true">${PAY_ICON[k]}</i><span>${PAY[k]}<small>${PAY_SUB[k]}</small></span></label>`).join("");
  updatePay();
}
function updatePay() {
  const pick = $("#payMethods input:checked")?.value;
  $("#orderForm").elements.payFrom.classList.toggle("hidden", pick !== "vodafone");
  $("#payHint").textContent = pick === "vodafone" ? `بعد تأكيد الطلب هتحوّل المبلغ على ${data.settings.vodafoneCash}${data.settings.proof === "off" ? "" : " وتبعت صورة التحويل على واتساب"}`
    : pick === "transfer" ? `بعد تأكيد الطلب هتحوّل المبلغ${data.settings.proof === "off" ? "" : " وتبعت صورة التحويل على واتساب"}`
    : pick === "card" ? "بعد تأكيد الطلب هتفتح صفحة الدفع الآمنة بالفيزا"
    : pick === "deposit" ? `عربون ${num(depositPercent(data.settings))}٪ من الإجمالي${data.settings.proof === "off" ? "" : "، وتبعت صورة التحويل على واتساب"}` : "";
  if (pick === "deposit") {
    const t = totals(), due = t.total - (coupon ? Math.round(t.sub * coupon.percent / 100) : 0), now = depositAmount(data.settings, due);
    if (due > 0) $("#payHint").insertAdjacentHTML("beforeend", `<span class="split"><span>تدفع دلوقتي<b>${money(now)}</b></span><span>عند الاستلام<b>${money(due - now)}</b></span></span>`);
  }
}

const assurance = s => {
  const rows = [
    freeRule(s) ? ["التوصيل", freeRule(s)] : s.delivery !== "" && s.delivery != null && !s.zones ? ["التوصيل", feeText(Number(s.delivery))] : null,
    ["الدفع", payMethods(s).map(k => PAY[k]).join("، ")],
    waNumber(s.phone) ? ["المساعدة", "متاحة على واتساب"] : null
  ].filter(Boolean);
  return `<ul class="assure">${rows.map(([t, v]) => `<li><b>${t}</b> ${esc(v)}</li>`).join("")}</ul>`;
};
const stars = n => "★".repeat(Math.round(n)) + "☆".repeat(5 - Math.round(n));
/* ---------- التقييمات ---------- */
const reviewCache = new Map();
async function showReviews(pid) {
  const box = $("#reviews");
  if (!DB.reviews) return;
  let r;
  try { r = reviewCache.get(pid) || await DB.reviews(pid); reviewCache.set(pid, r); } catch { return; }
  if (!box.isConnected) return;
  box.innerHTML = `<h3>التقييمات ${r.count ? `<span class="stars">${stars(r.avg)}</span> <small>(${num(r.count)})</small>` : ""}</h3>
    ${r.list.map(x => `<div class="review"><b>${esc(x.name)}</b> <span class="stars">${stars(x.stars)}</span><p>${esc(x.comment)}</p></div>`).join("") || '<p class="muted">لسه مفيش تقييمات.</p>'}
    <details><summary>اشتريت المنتج؟ قيّمه</summary><form id="reviewForm" novalidate>
      <input name="no" inputmode="numeric" placeholder="رقم الطلب" aria-label="رقم الطلب"><input name="mobile" type="tel" placeholder="رقم الموبايل" aria-label="رقم الموبايل">
      <select name="stars" aria-label="التقييم">${[5, 4, 3, 2, 1].map(n => `<option value="${n}">${stars(n)}</option>`).join("")}</select>
      <textarea name="comment" maxlength="300" rows="2" placeholder="رأيك (اختياري)" aria-label="رأيك"></textarea>
      <button class="button dark">إرسال التقييم</button></form></details>`;
  $("#reviewForm").onsubmit = async e => {
    e.preventDefault();
    const f = e.target.elements, button = e.target.querySelector("button");
    const no = Number(latinDigits(f.no.value).replace(/\D/g, "")), mobile = localMobile(f.mobile.value);
    if (!no || !mobile) return toast("اكتب رقم الطلب ورقم الموبايل");
    button.disabled = true;
    try { await DB.addReview(pid, no, mobile, Number(f.stars.value), f.comment.value.trim()); toast("شكرًا على تقييمك"); reviewCache.delete(pid); await showReviews(pid); }
    catch (err) { toast(err.message || "تعذر الإرسال، جرّب تاني"); button.disabled = false; }
  };
}

/* ---------- قائمة المنتجات ---------- */
const card = p => {
  const tag = p.soldOut ? '<em class="out">نفد</em>' : onSale(p) ? `<em class="sale">-${num(discountOf(p))}٪</em>` : p.isNew ? "<em>جديد</em>" : "";
  const low = p.stock !== "" && p.stock > 0 && p.stock <= 3 ? `<span class="low">باقي ${num(p.stock)} بس</span>` : "";
  const fav = favs.includes(p.id);
  /* اختيار المقاس من على الكارت على طول (لو المنتج لون واحد) */
  const color = p.colors[0] || "";
  const pick = !p.soldOut && p.sizes.length && p.colors.length <= 1
    ? `<div class="pick"><small>أضف مقاسك</small>${p.sizes.map(z => `<button data-add="${p.id}" data-size="${esc(z)}"${stockOf(p, z, color) ? "" : " disabled"}>${esc(z)}</button>`).join("")}</div>` : "";
  const colors = p.colors.length > 1 ? `<span class="colors-note">${p.colors.length === 2 ? "لونين" : `${num(p.colors.length)} ألوان`}</span>` : "";
  return `<article class="card-wrap${p.soldOut ? " out" : ""}">
    <button class="card" data-id="${p.id}">
      <span class="thumb">${picture(p)}${p.images[1] ? `<img class="alt" src="${esc(thumbOf(p.images[1]))}" alt="" loading="lazy" decoding="async">` : ""}${tag}</span>
      <span class="name">${esc(p.name)}</span><span class="price">${priceHtml(p)}</span>${colors}${low}</button>
    <button class="heart${fav ? " on" : ""}" data-fav="${p.id}" aria-label="المفضلة" aria-pressed="${fav}">${heartIcon}</button>
    ${p.soldOut ? "" : `<button class="quick" data-quick="${p.id}" aria-label="أضف للحقيبة">＋</button><button class="buy" data-buy="${p.id}">اشتري</button>`}${pick}
  </article>`;
};

function filtered() {
  const q = normalizeText($("#search").value), sort = $("#sort").value;
  /* البحث بيدور في المتجر كله، مش في القسم المفتوح بس */
  const inCategory = p => q || !category || category === "الكل" || (category === SALE ? onSale(p) : p.category === category && (!sub || p.subcategory === sub));
  const items = data.products.filter(p => inCategory(p) && (!favOnly || favs.includes(p.id)) &&
    (!q || normalizeText(`${p.name} ${p.category} ${p.subcategory} ${p.description}`).includes(q)));
  if (isHome()) return items.sort((a, b) => a.soldOut - b.soldOut);
  if (sort === "low") items.sort((a, b) => a.price - b.price);
  else if (sort === "high") items.sort((a, b) => b.price - a.price);
  else if (sort === "sale") items.sort((a, b) => (onSale(b) ? discountOf(b) : 0) - (onSale(a) ? discountOf(a) : 0));
  items.sort((a, b) => a.soldOut - b.soldOut);
  return sort === "new" ? items.filter(p => p.isNew) : items;
}

const hasSize = (p, size) => p.sizes.includes(size) && (p.colors.length ? p.colors : [""]).some(c => stockOf(p, size, c) > 0);

function renderProducts(animate = false) {
  const q = $("#search").value.trim(), home = isHome();
  const base = filtered();
  const sizes = home ? [] : [...new Set(base.flatMap(p => p.sizes))];
  const chosen = sizes.includes($("#sizeFilter").value) ? $("#sizeFilter").value : "";
  $("#sizeFilter").innerHTML = '<option value="">كل المقاسات</option>' + sizes.map(z => `<option value="${esc(z)}"${z === chosen ? " selected" : ""}>${esc(z)}</option>`).join("");
  $("#sizeFilter").classList.toggle("hidden", !sizes.length);
  const items = chosen ? base.filter(p => hasSize(p, chosen)) : base;

  const grid = $("#grid");
  grid.classList.toggle("animate", animate);
  grid.innerHTML = items.slice(0, home ? HOME_COUNT : shown).map(card).join("");
  const title = favOnly ? "المفضلة" : q ? "نتائج البحث" : home ? (items.length > HOME_COUNT ? "وصل حديثًا" : "منتجاتنا") : catName(category) + (sub ? ` · ${sub}` : "");
  const subs = !q && !favOnly ? subsIn(category) : [];
  $("#subfilters").innerHTML = subs.length ? ["", ...subs].map(x => subTile(category, x, "button")).join("") : "";
  $("#subfilters").classList.toggle("hidden", !subs.length);
  $("#gridTitle").textContent = title;
  $("#crumb").textContent = title;
  $("#resultCount").textContent = `${num(items.length)} منتج`;
  $("#emptyText").textContent = favOnly && !favs.length ? "لسه مضفتش حاجة للمفضلة." : !data.products.length ? "لسه مفيش منتجات في المتجر." : "لا توجد منتجات مطابقة حاليًا.";
  $("#empty").classList.toggle("hidden", items.length > 0);
  $("#resetFilters").classList.toggle("hidden", home || !data.products.length || (category === "الكل" && !favOnly && !q && !chosen));
  $("#loadMore").classList.toggle("hidden", home || items.length <= shown);
  $("#viewAll").classList.toggle("hidden", !home || items.length <= HOME_COUNT);
  document.body.classList.toggle("home", home);
}

const refreshList = (animate = true) => { shown = PAGE; renderProducts(animate); };

/* يعرض القسم من غير ما يلمس تاريخ المتصفح */
function showCategory(cat, child = "") {
  category = cat;
  sub = child;
  if (favOnly) setFavOnly(false, false);
  $("#search").value = "";
  $("#sizeFilter").value = "";
  $$("#filters button, #mainNav a, #menuLinks a[data-cat]").forEach(b => b.classList.toggle("active", b.dataset.cat === cat && (!b.dataset.sub || b.dataset.sub === sub)));
  $("#filters .active")?.scrollIntoView({ block: "nearest", inline: "center" });
  refreshList();
}
/* كل قسم خطوة في المتصفح، علشان زر الرجوع يرجّع للرئيسية */
function setCategory(cat, child = "") {
  const state = history.state;
  if (cat && !state?.layer) history[state?.cat || state?.fav ? "replaceState" : "pushState"]({ cat, sub: child }, "", pageUrl());
  showCategory(cat, child);
}

function setFavOnly(on, render = true) {
  favOnly = on;
  $("#favFilter").classList.toggle("on", on);
  if (render) refreshList();
}

function paintFavs() {
  $$("[data-fav]").forEach(b => {
    const on = favs.includes(b.dataset.fav);
    b.classList.toggle("on", on);
    b.setAttribute("aria-pressed", on);
  });
  const count = data.products.filter(p => favs.includes(p.id)).length;
  $$("[data-fav-count]").forEach(b => { b.textContent = num(count); b.classList.toggle("hidden", !count); });
}

function toggleFav(id) {
  favs = favs.includes(id) ? favs.filter(x => x !== id) : [...favs, id];
  writeStore(FAV_KEY, favs);
  if (favOnly) renderProducts();
  paintFavs();
  toast(favs.includes(id) ? "اتضاف للمفضلة ♥" : "اتشال من المفضلة");
}

function addToCart(p, choice) {
  if (!p) return false;
  const same = cart.find(x => x.id === p.id && x.size === choice.size && x.color === choice.color);
  const add = Math.min(choice.qty, roomFor(p, choice.size, choice.color, cart));
  if (add <= 0) { toast(stockOf(p, choice.size, choice.color) ? "وصلت لأقصى كمية متاحة" : "المقاس أو اللون ده خلص"); return false; }
  if (!same && cart.length >= 20) { toast("الحقيبة وصلت لأقصى عدد (20 صنف)"); return false; }
  if (same) same.qty += add; else cart.push({ id: p.id, size: choice.size, color: choice.color, qty: add });
  renderCart();
  pixel("AddToCart", "AddToCart", p.price * add);
  $("#cartCount").classList.remove("bump"); void $("#cartCount").offsetWidth; $("#cartCount").classList.add("bump");
  toast(add < choice.qty ? `المتاح بس ${num(add)}، وضفناهم للحقيبة` : "اتضاف للحقيبة ✓");
  return true;
}

/* في الموبايل البحث أيقونة، والخانة بتفتح لما تدوس عليها */
function setSearchOpen(open) {
  $(".header-row").classList.toggle("search-open", open);
  $("#searchBtn").setAttribute("aria-expanded", open);
}

/* الرئيسية: تخرج من المفضلة والبحث والقسم وتطلع لأول الصفحة */
function goHome() {
  const hadStep = history.state?.fav || history.state?.cat;
  $("#sort").value = "";
  setSearchOpen(false);
  showCategory("");
  scrollTo({ top: 0, behavior: "instant" });
  if (hadStep) history.back();
}

/* ضغطة على بطاقة أو قلب أو زر الإضافة السريعة */
function productClick(e) {
  const b = e.target.closest("button");
  if (!b) return;
  if (b.dataset.fav) return toggleFav(b.dataset.fav);
  if (b.dataset.add) {
    const p = findProduct(b.dataset.add);
    return addToCart(p, { size: b.dataset.size, color: p?.colors[0] || "", qty: 1 });
  }
  if (b.dataset.quick) {
    const p = findProduct(b.dataset.quick);
    if (!p) return;
    if (p.sizes.length > 1 || p.colors.length > 1) return goProduct(p.id);
    return addToCart(p, { size: p.sizes[0] || "", color: p.colors[0] || "", qty: 1 });
  }
  if (b.dataset.buy) {
    const p = findProduct(b.dataset.buy);
    if (!p) return;
    if (p.sizes.length > 1 || p.colors.length > 1) return goProduct(p.id);
    const choice = { size: p.sizes[0] || "", color: p.colors[0] || "", qty: 1 };
    if (!stockOf(p, choice.size, choice.color)) return toast("المقاس أو اللون ده خلص");
    buyNow = { id: p.id, ...choice };
    setStep("info");
    renderCart();
    openLayer("#drawer");
    return;
  }
  if (b.dataset.id) goProduct(b.dataset.id);
}

/* ---------- تفاصيل المنتج (لكل منتج رابط خاص #p=...) ---------- */
function openProduct(id) {
  const p = findProduct(id);
  if (!p) { closeAll(); return toast("المنتج غير متاح حاليًا"); }
  const chosen = { size: p.sizes.length === 1 ? p.sizes[0] : "", color: p.colors.length === 1 ? p.colors[0] : "", qty: 1 };
  const choices = (key, label, values) => values.length ? `<div class="label">${label}</div><div class="choices" data-key="${key}">
    ${values.map(v => `<button class="choice${chosen[key] === v ? " selected" : ""}" data-value="${esc(v)}">${esc(v)}</button>`).join("")}</div>` : "";
  const related = data.products.filter(x => x.category === p.category && x.id !== p.id && !x.soldOut).sort((a, b) => (b.subcategory === p.subcategory) - (a.subcategory === p.subcategory)).slice(0, 8);
  const fav = favs.includes(p.id);
  $("#detail").innerHTML = `<div class="detail${p.soldOut ? " sold" : ""}">
    <div class="gallery-col">
      <div class="gallery" id="gallery">${p.images.length ? p.images.map((src, i) => `<figure><img src="${esc(src)}" alt="${esc(p.name)}"${i ? ' loading="lazy"' : ""}></figure>`).join("") : `<figure>${art(p.category)}</figure>`}</div>
      ${p.images.length > 1 ? `<div class="thumbs">${p.images.map((src, i) => `<button data-slide="${i}"${i ? "" : ' class="on"'} aria-label="صورة ${num(i + 1)}"><img src="${esc(thumbOf(src))}" alt=""></button>`).join("")}</div>` : ""}</div>
    <div class="detail-copy">
      <p class="eyebrow">${esc([p.category, p.subcategory].filter(Boolean).join(" ‹ "))}</p><h2>${esc(p.name)}</h2>
      <div class="detail-price">${priceHtml(p)}${onSale(p) ? ` <em>وفّرت ${money(p.oldPrice - p.price)}</em>` : ""}</div>
      ${p.soldOut ? '<p class="low">المنتج نفد حاليًا</p>' : ""}
      ${p.stock !== "" && p.stock > 0 && p.stock <= 3 ? `<p class="low">باقي ${num(p.stock)} بس في المخزون</p>` : ""}
      ${choices("size", "المقاس", p.sizes)}${p.sizeChart ? `<details class="size-chart"><summary>جدول المقاسات</summary><div><table>${p.sizeChart.split("\n").filter(l => l.trim()).map(l => `<tr>${l.split(/[,،]/).map(c => `<td>${esc(c.trim())}</td>`).join("")}</tr>`).join("")}</table></div></details>` : ""}${choices("color", "اللون", p.colors)}
      <div class="label">الكمية</div>
      <div class="stepper"><button data-step="-1" aria-label="أقل">−</button><strong id="qty">1</strong><button data-step="1" aria-label="أكتر">＋</button></div>
      <div class="buy-bar">
        <button class="button dark" id="add">اشتري دلوقتي</button>
        <button class="button" id="toCart">أضف للحقيبة</button>
      </div>
      ${assurance(data.settings)}
      <div class="detail-actions">
        <button class="link fav-btn${fav ? " on" : ""}" data-fav="${p.id}" aria-pressed="${fav}">${heartIcon} المفضلة</button>
        ${p.soldOut || Object.values(p.variants || {}).includes(0) ? '<button class="link" id="notify">بلغني لما يتوفر</button>' : ""}
        <button class="link" id="share">مشاركة المنتج ↗</button>
        ${waNumber(data.settings.phone) ? `<a class="link" target="_blank" rel="noopener" href="${esc(waUrl(`عندي سؤال عن: ${p.name}\n${location.href.split("#")[0]}#p=${p.id}`))}">اسأل عنه على واتساب</a>` : ""}
      </div>
      ${p.description ? `<div class="label">وصف المنتج</div><p class="desc">${esc(p.description)}</p>` : ""}
      ${data.settings.policy ? `<details class="policy"><summary>الاستبدال والاسترجاع</summary><p class="desc">${esc(data.settings.policy)}</p></details>` : ""}
    </div></div>
    <div class="reviews" id="reviews"></div>
    ${related.length ? `<div class="related"><h3>ممكن يعجبك كمان</h3><div class="rail">${related.map(card).join("")}</div></div>` : ""}`;

  const gallery = $("#gallery");
  /* دوس على الصورة تتكبر على الشاشة كلها */
  gallery.onclick = e => {
    if (e.target.tagName !== "IMG") return;
    const z = document.createElement("div");
    z.className = "zoom";
    z.append(Object.assign(new Image(), { src: e.target.src, alt: p.name }));
    z.onclick = () => { z.onclick = null; history.back(); };
    /* خطوة رجوع للصورة لوحدها، فزر الرجوع يقفلها ويسيب المنتج مفتوح */
    history.pushState({ layer: true, zoom: true }, "");
    document.body.append(z);
  };
  gallery.onscroll = () => {
    const i = Math.round(Math.abs(gallery.scrollLeft) / gallery.clientWidth);
    $$("#detail .thumbs button").forEach((b, n) => b.classList.toggle("on", n === i));
  };
  $("#detail").onclick = e => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.closest(".related")) return productClick(e);
    if (b.dataset.fav) return toggleFav(b.dataset.fav);
    if (b.classList.contains("choice")) {
      const key = b.parentElement.dataset.key, other = key === "size" ? "color" : "size";
      chosen[key] = b.dataset.value;
      $$(".choice", b.parentElement).forEach(x => x.classList.toggle("selected", x === b));
      /* لو التركيبة دي خلصانة، الاختيار التاني يتلغي */
      if (picked() && !stockOf(p, chosen.size, chosen.color)) {
        chosen[other] = "";
        $$(`#detail [data-key="${other}"] .choice`).forEach(x => x.classList.remove("selected"));
      }
      chosen.qty = 1; $("#qty").textContent = num(1);
      paintStock();
    } else if (b.dataset.step) {
      const next = chosen.qty + Number(b.dataset.step);
      const max = picked() ? maxQty(p, chosen.size, chosen.color) : Math.min(10, p.stock === "" ? 10 : p.stock);
      if (next > max) return toast(`أقصى كمية متاحة ${num(max)}`);
      chosen.qty = Math.max(1, next);
      $("#qty").textContent = num(chosen.qty);
    } else if (b.dataset.slide) {
      gallery.children[b.dataset.slide].scrollIntoView({ behavior: "smooth", block: "nearest", inline: "start" });
    } else if (b.id === "notify") {
      if ($("#notifyForm")) return $("#notifyForm input").focus();
      b.parentElement.insertAdjacentHTML("afterend", `<form id="notifyForm" novalidate><input name="want" maxlength="80" placeholder="المقاس / اللون" aria-label="المقاس أو اللون" value="${esc([chosen.size, chosen.color].filter(Boolean).join(" - "))}"><input name="mobile" type="tel" placeholder="رقم الموبايل" aria-label="رقم الموبايل"><button class="button dark">بلغني</button></form>`);
      $("#notifyForm").onsubmit = ev => {
        ev.preventDefault();
        const f = ev.target, mobile = localMobile(f.elements.mobile.value);
        if (!/^01[0125]\d{8}$/.test(mobile)) return toast("رقم الموبايل غير صحيح");
        DB.requestStock(p.id, f.elements.want.value.trim(), mobile).then(() => { toast("هنبلغك أول ما يتوفر"); f.remove(); }, err => toast(err.message));
      };
    } else if (b.id === "share") share(p);
    else if (b.id === "add" || b.id === "toCart") {
      if (p.sizes.length && !chosen.size) return toast("اختر المقاس أولًا");
      if (p.colors.length && !chosen.color) return toast("اختر اللون أولًا");
      if (!stockOf(p, chosen.size, chosen.color)) return toast("المقاس أو اللون ده خلص");
      if (b.id === "add") {
        buyNow = { id: p.id, ...chosen };
        setStep("info");
        renderCart();
        return swapLayer("#drawer");
      }
      if (addToCart(p, chosen)) closeAll();
    }
  };
  /* المقاسات والألوان اللي خلصت تظهر مقفولة */
  const paintStock = () => {
    if (!hasVariants(p)) return;
    $$("#detail .detail-copy .choice").forEach(b => {
      const key = b.parentElement.dataset.key, v = b.dataset.value;
      const sizes = key === "size" ? [v] : chosen.size ? [chosen.size] : p.sizes.length ? p.sizes : [""];
      const colors = key === "color" ? [v] : chosen.color ? [chosen.color] : p.colors.length ? p.colors : [""];
      const out = !sizes.some(s => colors.some(c => stockOf(p, s, c) > 0));
      b.classList.toggle("out", out);
      b.setAttribute("aria-disabled", out);
    });
  };
  const picked = () => (!p.sizes.length || chosen.size) && (!p.colors.length || chosen.color);
  paintStock();
  showLayer("#modal");
  $("#modal").scrollTop = 0;
  showReviews(p.id);
  pixel("ViewContent", "ViewContent", p.price);
}

async function share(p) {
  const url = p.page || location.href.split("#")[0] + "#p=" + p.id;
  try {
    if (navigator.share) await navigator.share({ title: p.name, url });
    else { await navigator.clipboard.writeText(url); toast("تم نسخ رابط المنتج"); }
  } catch {}
}

/* ---------- الحقيبة والطلب ---------- */
const feeText = fee => fee === null ? "يتحدد عند التأكيد" : fee === 0 ? "مجاني" : money(fee);
/* الحقيبة ممكن يكون فيها منتج اتحذف أو اتخفى ولسه ما اتشالش منها */
const totals = () => orderTotals(bagRows().flatMap(x => { const p = findProduct(x.id); return p ? [{ price: p.price, qty: x.qty }] : []; }), data.settings, $("#orderForm").elements.gov.value);

/* خطوتين زي المتاجر الكبيرة: الحقيبة، وبعدها بيانات التوصيل */
function setStep(step) { $("#drawer").dataset.step = step; }

function renderCart() {
  const used = [];
  const valid = x => {
    const p = findProduct(x.id);
    if (!p || p.soldOut || (p.sizes.length && !p.sizes.includes(x.size)) || (p.colors.length && !p.colors.includes(x.color))) return false;
    x.qty = Math.min(Math.floor(Number(x.qty)) || 0, roomFor(p, x.size, x.color, used));
    if (x.qty > 0) used.push(x);
    return x.qty > 0;
  };
  cart = cart.filter(valid);
  if (buyNow) { used.length = 0; if (!valid(buyNow)) buyNow = null; }
  const rows = bagRows();
  if (!rows.length) setStep("bag");
  const info = $("#drawer").dataset.step === "info";
  $("#drawer").classList.toggle("direct", !!buyNow);
  $("#drawerTitle").textContent = buyNow ? "شراء مباشر" : info ? "بيانات الطلب" : "حقيبة المشتريات";
  $("#stepBack").classList.toggle("hidden", !info || !!buyNow);
  if (data.status?.active !== false) writeStore(CART_KEY, cart);
  const count = cart.reduce((a, x) => a + x.qty, 0);
  $("#cartCount").textContent = num(count);
  $("#cartCount").classList.toggle("hidden", !count);
  $("#cartItems").innerHTML = rows.length ? rows.map((x, i) => {
    const p = findProduct(x.id);
    return `<div class="row"><span class="row-img">${picture(p)}</span>
      <div><h4>${esc(p.name)}</h4><p>${[x.size, x.color].filter(Boolean).map(esc).join(" · ")}</p><p class="row-price">${money(p.price * x.qty)}</p>
      <div class="stepper small"><button data-i="${i}" data-d="-1" aria-label="أقل">−</button><strong>${num(x.qty)}</strong><button data-i="${i}" data-d="1" aria-label="أكتر">＋</button></div></div>
      <button class="remove" data-remove="${i}" aria-label="حذف">×</button></div>`;
  }).join("") : '<div class="empty"><p>الحقيبة فارغة.</p><button class="button dark" data-shop>ابدأ التسوق</button></div>';
  $(".drawer-foot").classList.toggle("hidden", !rows.length);
  const t = totals();
  $("#subTotal").textContent = money(t.sub);
  $("#delivery").textContent = !info && !$("#orderForm").elements.gov.value && data.settings.zones && t.fee !== 0 ? "حسب المحافظة" : feeText(t.fee);
  const off = rows.length && coupon ? Math.round(t.sub * coupon.percent / 100) : 0;
  $("#discountLine").classList.toggle("hidden", !off);
  $("#discount").textContent = "- " + money(off);
  $("#total").textContent = money(rows.length ? t.total - off : 0);
  if (!sending) $("#checkout").textContent = info ? "تأكيد الطلب" : "إتمام الطلب";

  const free = Number(data.settings.freeOver), need = Number(data.settings.freeQty), on = (free > 0 || need > 0) && rows.length;
  $("#shipBar").classList.toggle("hidden", !on);
  if (on) {
    const done = (free > 0 && t.sub >= free) || (need > 0 && t.pieces >= need);
    const left = [need > 0 && `ضيف ${pieces(need - t.pieces)} كمان (من أي صنف)`, free > 0 && `ضيف مشتريات بـ ${money(free - t.sub)}`].filter(Boolean);
    $("#shipText").textContent = done ? "مبروك! التوصيل مجاني 🎉" : `${left.join(" أو ")} والتوصيل مجاني`;
    $("#shipFill").style.width = done ? "100%" : Math.max(need > 0 ? t.pieces / need : 0, free > 0 ? t.sub / free : 0) * 100 + "%";
  }
  if ($("#payMethods input:checked")) updatePay();
}

const waUrl = message => {
  const phone = waNumber(data.settings.phone);
  return phone ? `https://wa.me/${phone}?text=${encodeURIComponent(message)}` : "";
};

async function checkout() {
  if (sending) return;
  if (!bagRows().length) return toast("الحقيبة فارغة");
  if ($("#drawer").dataset.step !== "info") {
    setStep("info");
    renderCart();
    $(".drawer-body").scrollTop = 0;
    return;
  }
  const form = $("#orderForm");
  const c = Object.fromEntries([...new FormData(form)].map(([k, v]) => [k, v.trim()]));
  c.mobile = localMobile(c.mobile);
  const fail = (field, msg) => {
    clearError();
    const el = form.elements[field];
    el.classList.add("bad");
    el.insertAdjacentHTML("afterend", `<small class="field-error">${msg}</small>`);
    el.focus({ preventScroll: true }); el.scrollIntoView({ block: "center", behavior: "smooth" }); toast(msg);
  };
  clearError();
  if (c.name.length < 2) return fail("name", "اكتب الاسم");
  if (!/^01[0125]\d{8}$/.test(c.mobile)) return fail("mobile", "اكتب رقم موبايل صحيح (11 رقم)");
  if (!c.gov) return fail("gov", "اختار المحافظة");
  if (c.address.length < 5) return fail("address", "اكتب العنوان بالتفصيل");
  c.payFrom = localMobile(c.payFrom) || c.mobile; // فاضي = نفس رقم الموبايل
  if (c.payment === "vodafone" && !/^01[0125]\d{8}$/.test(c.payFrom)) return fail("payFrom", "رقم المحفظة لازم 11 رقم، أو سيبه فاضي");

  c.coupon = latinDigits(c.coupon || "").toUpperCase();
  const direct = !!buyNow;
  const items = bagRows().map(x => ({ id: x.id, size: x.size, color: x.color, qty: x.qty }));
  /* نفس الطلب = نفس الرقم السري، علشان لو النت قطع وبعته تاني مايتسجلش مرتين */
  const sig = JSON.stringify([items, c]);
  lastReq = lastReq || readStore(REQ_KEY, null);
  if (lastReq?.sig !== sig) lastReq = { sig, key: Date.now().toString(36) + Math.random().toString(36).slice(2, 10), t: Date.now() };
  writeStore(REQ_KEY, lastReq);
  c.req = lastReq.key;
  /* الإجمالي اللي الزبون شايفه: لو السيرفر حسب أكتر منه، الطلب مايتسجلش */
  const seen = totals();
  c.expect = String(seen.total - (coupon ? Math.round(seen.sub * coupon.percent / 100) : 0));
  let order;
  sending = true;
  $("#checkout").disabled = true;
  $("#checkout").textContent = "جاري إرسال الطلب...";
  try { order = await DB.createOrder(items, c); }
  catch (e) {
    toast(e.rejected ? e.message : "تعذر إرسال الطلب، اتأكد من النت ودوس تأكيد تاني (مش هيتسجل مرتين)");
    if (e.rejected) { await reload(); if (coupon) await $("#applyCoupon").onclick(); }
    return;
  } finally { sending = false; $("#checkout").disabled = false; $("#checkout").textContent = "تأكيد الطلب"; }

  writeStore(REQ_KEY + "_c", { ...readStore(REQ_KEY + "_c", {}), [order.no]: c.req });
  lastReq = null;
  writeStore(REQ_KEY, null);
  const s = data.settings, total = money(order.total);
  pixel("Purchase", "CompletePayment", order.total);
  const dep = c.payment === "deposit" ? order.deposit ?? depositAmount(s, order.total) : 0;
  const lines = order.items.map((x, i) => [`${i + 1}- ${x.name}`, x.size && `المقاس: ${x.size}`, x.color && `اللون: ${x.color}`, `الكمية: ${x.qty}`, `السعر: ${money(x.price * x.qty)}`].filter(Boolean).join("\n"));
  const url = waUrl(`السلام عليكم، أريد تأكيد الطلب التالي${order.no ? ` (رقم ${order.no})` : ""}:\n\n${lines.join("\n\n")}\n\nالمنتجات: ${money(order.sub)}\nالتوصيل: ${feeText(order.fee)}${order.discount ? `\nالخصم: ${money(order.discount)}` : ""}\nالإجمالي: ${total}\nالدفع: ${PAY[c.payment]}${dep ? `\nالعربون: ${money(dep)}\nالباقي عند الاستلام: ${money(order.total - dep)}` : ""}${c.payment === "vodafone" ? ` من رقم ${c.payFrom}` : ""}\n\nالاسم: ${c.name}\nالموبايل: ${c.mobile}\nالمحافظة: ${c.gov}\nالعنوان: ${c.address}${c.notes ? "\nملاحظات: " + c.notes : ""}`);
  const payBox = c.payment === "vodafone" ? `<p>حوّل <b>${total}</b> فودافون كاش على</p><p class="pay-number" dir="ltr">${esc(s.vodafoneCash)}</p>`
    : c.payment === "card" ? `<p>ادفع <b>${total}</b> بالفيزا واكتب رقم الطلب في الدفع</p><a class="button dark" href="${esc(s.cardLink)}" target="_blank" rel="noopener">ادفع بالفيزا</a>` : "";
  const needsProof = s.proof !== "off" && ["vodafone", "transfer", "deposit"].includes(c.payment);
  const depBox = dep ? `<p>ادفع العربون <b>${money(dep)}</b></p>${[["محفظة", s.depositWallet], ["إنستاباي", s.depositInsta]].filter(x => x[1]).map(([t, v]) => `<p>${t}</p><p class="pay-number" dir="auto">${esc(v)}</p>`).join("")}${/^https:\/\//i.test(s.depositLink) ? `<a class="button dark" href="${esc(s.depositLink)}" target="_blank" rel="noopener">ادفع العربون بالفيزا</a>` : ""}<p>والباقي <b>${money(order.total - dep)}</b> عند الاستلام</p>` : "";
  const transferBox = c.payment === "transfer" ? `<p>حوّل <b>${total}</b> على</p><p class="pay-number" dir="auto">${esc(s.transferInfo)}</p>` : "";
  $("#toast").classList.remove("show");
  if (!direct) cart = [];
  buyNow = null;
  coupon = null;
  form.elements.coupon.value = "";
  setStep("bag");
  renderCart();
  $("#detail").innerHTML = `<div class="done"><div class="tick">✓</div>
    <h2>تم تسجيل طلبك</h2>
    ${order.no ? `<p>رقم طلبك: <b>${order.no}</b></p>` : ""}
    <p>الإجمالي: <b>${total}</b>${order.fee === null ? " + التوصيل" : ""}</p>
    <ul>${order.items.map(x => `<li>${esc(x.name)} × ${x.qty}</li>`).join("")}</ul>
    ${payBox}${transferBox}${depBox}
    ${needsProof ? `<p>${s.holdHours === "0" ? "حوّل وابعت الصورة علشان نأكد طلبك." : `المنتجات محجوزة ليك ${s.holdHours === "1" ? "ساعة" : s.holdHours === "2" ? "ساعتين" : `${num(Number(s.holdHours))} ${Number(s.holdHours) <= 10 ? "ساعات" : "ساعة"}`}، حوّل وابعت الصورة قبلها.`}</p>` : ""}
    ${url ? `<p>${needsProof ? "بعد التحويل خد <b>سكرين شوت</b> وابعتها على واتساب من الزرار اللي تحت." : "ابعت التفاصيل على واتساب علشان التأكيد يبقى أسرع."}</p><a class="button${needsProof ? " full" : ""}" href="${esc(url)}" target="_blank" rel="noopener">${needsProof ? "ابعت السكرين على واتساب" : "إرسال على واتساب"}</a>` : "<p>هنتواصل معاك لتأكيد الطلب.</p>"}${order.no ? '<p><button class="button" id="cancelMine">إلغاء الطلب</button></p>' : ""}</div>`;
  $("#detail").onclick = null;
  const mine = $("#cancelMine");
  if (mine) mine.onclick = () => cancelByBuyer(mine, order.no, c.mobile, () => { $("#detail .done").innerHTML = `<h2>اتلغى الطلب رقم ${order.no}</h2><p>${CANCELLED_NOTE}</p>`; });
  swapLayer("#modal");
  $("#modal").scrollTop = 0;
}

/* الزبون يلغي طلبه طالما المتجر لسه ماأكدوش */
const CANCELLED_NOTE = "لو كنت حوّلت فلوس، تواصل مع المتجر علشان ترجعلك.";
async function cancelByBuyer(button, no, mobile, after) {
  if (!confirm(`تلغي الطلب رقم ${no}؟ الإلغاء نهائي.`)) return;
  button.disabled = true;
  try { await DB.cancelOrder(no, mobile, readStore(REQ_KEY + "_c", {})[no]); after(); toast("اتلغى الطلب"); reload(); }
  catch (e) { toast(e.message); button.disabled = false; }
}

const clearError = () => { $$("#orderForm .bad").forEach(x => x.classList.remove("bad")); $$("#orderForm .field-error").forEach(x => x.remove()); };

/* ---------- النوافذ (زر الرجوع في الموبايل بيقفلها) ---------- */
const layerOpen = () => !!$("#drawer.open, #modal.show, #sideMenu.open");
const pageUrl = () => location.pathname + location.search;
let lastFocus = null, closing = false;

const behind = on => $$("body > main, body > header, body > footer").forEach(el => el.inert = on);
function showLayer(sel) {
  if (!layerOpen()) lastFocus = document.activeElement;
  $("#drawer").classList.toggle("open", sel === "#drawer");
  $("#modal").classList.toggle("show", sel === "#modal");
  $("#sideMenu").classList.toggle("open", sel === "#sideMenu");
  $("#menuBtn").setAttribute("aria-expanded", sel === "#sideMenu");
  behind(true);
  $("#overlay").classList.add("show");
  document.body.classList.add("locked");
}
/* يفتح نافذة ويسجلها في تاريخ المتصفح مرة واحدة */
function openLayer(sel) {
  if (!history.state?.layer) history.pushState({ layer: true }, "");
  showLayer(sel);
  $(sel).querySelector(".icon-btn:not(.hidden), .modal-close")?.focus({ preventScroll: true });
}
/* من نافذة لنافذة من غير ما نزود خطوة رجوع */
function swapLayer(sel) {
  history.replaceState({ layer: true }, "", pageUrl());
  showLayer(sel);
}
let sitemap;
function goProduct(id) {
  const url = "#p=" + id;
  const item = data.products.find(x => x.id === id), shop = new URLSearchParams(location.search).get("shop");
  if (item && shop && !item.page) {
    const page = new URL(`s/${shop.toLowerCase()}/${id}.html`, location.href).href;
    sitemap ||= fetch("sitemap.xml").then(r => r.ok ? r.text() : "").catch(() => "");
    sitemap.then(x => { if (x.includes(`/s/${shop.toLowerCase()}/${id}.html<`)) item.page = page; });
  }
  if (history.state?.layer) history.replaceState({ layer: true }, "", url);
  else history.pushState({ layer: true }, "", url);
  openProduct(id);
  $("#modal").querySelector(".modal-close")?.focus({ preventScroll: true });
}
function hideLayers() {
  if (!layerOpen()) return;
  $("#drawer").classList.remove("open"); $("#modal").classList.remove("show"); $("#sideMenu").classList.remove("open");
  $("#menuBtn").setAttribute("aria-expanded", "false");
  behind(false);
  $("#overlay").classList.remove("show"); document.body.classList.remove("locked");
  if (buyNow && !sending) { buyNow = null; setStep("bag"); renderCart(); }
  lastFocus?.focus?.({ preventScroll: true });
}
function closeAll() {
  if (closing) return;
  const wasLayer = history.state?.layer;
  hideLayers();
  if (wasLayer) { closing = true; history.back(); setTimeout(() => closing = false, 400); }
  else if (location.hash.startsWith("#p=")) history.replaceState(null, "", pageUrl());
}
function fromUrl() {
  closing = false;
  if (location.hash.startsWith("#p=")) openProduct(location.hash.slice(3));
  else hideLayers();
  /* زر رجوع الموبايل يخرج من المفضلة */
  if (favOnly && !history.state?.fav && !history.state?.layer) setFavOnly(false);
  if (!history.state?.layer && !history.state?.fav && !favOnly && ((history.state?.cat || "") !== category || (history.state?.sub || "") !== sub)) showCategory(history.state?.cat || "", history.state?.sub || "");
  /* خرج من المفضلة لقسم: ما تسيبش خطوة رجوع قديمة */
  if (!favOnly && history.state?.fav) history.replaceState(null, "", pageUrl());
}

/* يجيب آخر تعديلات صاحب المتجر */
let loadedAt = 0, loadError = "";
async function reload(force) {
  let next;
  try {
    next = await DB.load(false, force); /* نسخة الجهاز لو عمرها أقل من 5 دقايق */
    /* رابط منتج جديد مش في النسخة: هات آخر بيانات */
    const id = !force && location.hash.startsWith("#p=") && location.hash.slice(3);
    if (id && !next.products.some(p => p.id === id)) next = await DB.load(false, true);
  } catch (e) { loadError = e.message; return false; }
  if (!loadedAt || JSON.stringify(next) !== JSON.stringify(data)) paint(next);
  loadedAt = Date.now();
  return true;
}
function paint(next) {
  data = next;
  const first = !loadedAt, before = cart.length;
  loadedAt = Date.now();
  applySettings();
  /* الاشتراك خلص: المتجر يقف برسالة واضحة */
  const off = data.status?.active === false;
  document.body.classList.toggle("failed", off);
  if (off) { data.products = []; hideLayers(); }
  renderProducts(first);
  renderCart();
  paintFavs();
  if (off) {
    $("#gridTitle").textContent = "المتجر متوقف مؤقتًا";
    $("#emptyText").textContent = "هنرجع قريب، شكرًا لصبرك.";
    $("#resetFilters").classList.add("hidden");
    return true;
  }
  if (cart.length < before) toast("فيه منتجات في الحقيبة مبقتش متاحة واتشالت");
  return true;
}

function bind() {
  addEventListener("popstate", e => {
    const z = $(".zoom");
    z?.remove();
    if (!z && history.state?.zoom) history.back(); /* زر "للأمام" على صورة اتقفلت */
    else if (!z || !history.state?.layer) return;
    e.stopImmediatePropagation(); /* ما نعيدش رسم المنتج فيضيع المقاس واللون */
  });
  document.addEventListener("click", async e => {
    const n = e.target.closest(".pay-number");
    if (!n) return;
    try { await navigator.clipboard.writeText(n.textContent.trim()); toast("اتنسخ ✓"); } catch {}
  });
  document.addEventListener("click", e => {
    const link = e.target.closest("a[href^='#'], [data-cat]");
    if (!link) return;
    const cat = link.dataset.cat, child = link.dataset.sub || "", target = link.getAttribute("href");
    /* زر فلتر */
    if (!target) return cat && setCategory(cat, child);
    /* تنقل داخل الصفحة من غير ما يملا تاريخ المتصفح */
    e.preventDefault();
    const move = () => {
      if (target === "#home") return goHome();
      if (cat) setCategory(cat, child);
      if (cat) scrollTo({ top: 0, behavior: "instant" });
      else {
        const el = $(target);
        el?.scrollIntoView();
        /* رابط التخطي لازم ينقل التركيز لمستخدم الكيبورد */
        if (link.classList.contains("skip")) el?.focus({ preventScroll: true });
      }
    };
    if (layerOpen()) { closeAll(); setTimeout(move, 120); } else move();
  });
  $("#grid").onclick = productClick;
  let typing;
  $("#search").oninput = () => {
    clearTimeout(typing);
    typing = setTimeout(() => {
      refreshList(false);
      if ($("#search").value.trim()) scrollTo({ top: 0, behavior: "instant" });
    }, 180);
  };
  $("#search").onkeydown = e => { if (e.key === "Enter") e.target.blur(); };
  $("#sort").onchange = $("#sizeFilter").onchange = () => refreshList();
  $("#searchBtn").onclick = () => {
    const open = !$(".header-row").classList.contains("search-open");
    setSearchOpen(open);
    if (open) return $("#search").focus();
    if ($("#search").value) { $("#search").value = ""; refreshList(false); }
  };
  $("#resetFilters").onclick = () => setCategory("الكل");

  const loadMore = () => {
    if ($("#loadMore").classList.contains("hidden")) return;
    shown += PAGE;
    renderProducts();
  };
  $("#loadMore").onclick = loadMore;
  if ("IntersectionObserver" in window) new IntersectionObserver(x => { if (x[0].isIntersecting) loadMore(); }, { rootMargin: "400px" }).observe($("#loadMore"));

  const showFavs = () => {
    if (favOnly) return goHome();
    setSearchOpen(false);
    $("#search").value = "";
    category = sub = "";
    $$("#filters button, #mainNav a").forEach(b => b.classList.remove("active"));
    if (!history.state?.fav) history[history.state?.cat ? "replaceState" : "pushState"]({ fav: true }, "", pageUrl());
    setFavOnly(true);
    scrollTo({ top: 0, behavior: "instant" });
  };
  const openCart = () => { buyNow = null; setStep("bag"); renderCart(); openLayer("#drawer"); };
  $("#favFilter").onclick = showFavs;
  $("#menuBtn").onclick = () => openLayer("#sideMenu");
  $("#cartOpen").onclick = openCart;
  $("#cartClose").onclick = $("#modalClose").onclick = $("#menuClose").onclick = $("#overlay").onclick = closeAll;
  $("#stepBack").onclick = () => { setStep("bag"); renderCart(); };
  $("#cartItems").onclick = e => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.shop !== undefined) { closeAll(); return setTimeout(() => $("#products").scrollIntoView(), 80); }
    if (b.dataset.remove !== undefined) {
      if (buyNow) return closeAll();
      cart.splice(Number(b.dataset.remove), 1);
    } else {
      const x = bagRows()[b.dataset.i], next = x.qty + Number(b.dataset.d);
      if (Number(b.dataset.d) > 0 && !roomFor(findProduct(x.id), x.size, x.color, bagRows())) return toast("وصلت لأقصى كمية متاحة");
      x.qty = buyNow ? Math.max(1, next) : next;
    }
    renderCart();
  };
  const form = $("#orderForm");
  form.elements.gov.onchange = renderCart;
  form.oninput = () => { clearError(); const f = Object.fromEntries(new FormData(form)); writeStore(CUSTOMER_KEY, { ...Object.fromEntries(SAVED_FIELDS.map(k => [k, f[k]])), t: Date.now() }); updatePay(); };
  form.onsubmit = e => { e.preventDefault(); checkout(); };
  form.onkeydown = e => { if (e.key === "Enter" && e.target.tagName === "INPUT") { e.preventDefault(); if (e.target.name === "coupon") $("#applyCoupon").click(); else checkout(); } };
  $("#checkout").onclick = checkout;
  $("#applyCoupon").onclick = async () => {
    const code = latinDigits(form.elements.coupon.value).trim();
    coupon = null;
    const button = $("#applyCoupon");
    button.disabled = true;
    if (code) {
      try { const percent = await DB.checkCoupon(code); if (percent) coupon = { code, percent }; toast(percent ? `تم خصم ${num(percent)}٪` : "الكود غير صحيح"); }
      catch (e) { toast(e.message.includes("محاولات") ? e.message : "تعذر التأكد من الكود"); }
    }
    button.disabled = false;
    renderCart();
  };
  form.elements.coupon.oninput = () => { if (coupon) { coupon = null; renderCart(); } };
  $("#trackForm").onsubmit = async e => {
    e.preventDefault();
    const f = e.target.elements, out = $("#trackResult");
    const no = Number(latinDigits(f.no.value).replace(/\D/g, "")), mobile = localMobile(f.mobile.value);
    if (!no || !mobile) return toast("اكتب رقم الطلب ورقم الموبايل");
    const button = e.target.querySelector("button");
    if (button.disabled) return;
    button.disabled = true;
    out.textContent = "جاري البحث...";
    try {
      const o = await DB.trackOrder(no, mobile);
      const at = ["new", "confirmed", "shipped", "done"].indexOf(o?.status);
      out.textContent = o ? `طلب #${o.no}: ${TRACK[o.status] || o.status} · ${money(o.total)}` : "مفيش طلب بالبيانات دي";
      if (o && at >= 0) out.insertAdjacentHTML("beforeend", `<ol style="list-style:none;padding:0">${["استلمنا الطلب", "اتأكد", "اتشحن", "وصل"].map((t, i) => `<li style="opacity:${i <= at ? 1 : .35}">${i <= at ? "✅" : "⬜"} ${t}</li>`).join("")}</ol>`);
      if (o?.status === "new") {
        out.insertAdjacentHTML("beforeend", '<p><button type="button" class="button">إلغاء الطلب</button></p>');
        const b = out.querySelector("button");
        b.onclick = () => cancelByBuyer(b, no, mobile, () => { out.textContent = `طلب #${no}: ملغي. ${CANCELLED_NOTE}`; });
      }
    } catch { out.textContent = "تعذر التتبع، جرّب تاني"; }
    finally { button.disabled = false; }
  };
  $("#contactBtn").onclick = () => {
    const url = waUrl("السلام عليكم، عندي استفسار عن المنتجات.");
    if (!url) return toast("التواصل عبر واتساب غير متاح حاليًا");
    window.open(url, "_blank", "noopener");
  };
  document.addEventListener("keydown", e => { if (e.key !== "Escape") return; if ($(".zoom")) history.back(); else if (layerOpen()) closeAll(); });
  document.addEventListener("visibilitychange", () => { if (!document.hidden && !sending && Date.now() - loadedAt > 180000) reload(); });
  addEventListener("popstate", fromUrl);
  /* شريط الأقسام بيلزق تحت الهيدر مهما كان ارتفاعه */
  const headerHeight = () => document.documentElement.style.setProperty("--header-h", $("#header").offsetHeight + "px");
  if ("ResizeObserver" in window) new ResizeObserver(headerHeight).observe($("#header")); else headerHeight();
  addEventListener("scroll", () => $("#header").classList.toggle("scrolled", scrollY > 8), { passive: true });
}

let usable = false; /* المتجر ظاهر وأزراره شغالة */
function showFailure(message) {
  document.body.classList.add("failed");
  $("#grid").innerHTML = "";
  $("#gridTitle").textContent = "المتجر مش متاح دلوقتي";
  $("#emptyText").textContent = message;
  $("#resetFilters").textContent = "حاول تاني";
  $("#resetFilters").classList.remove("hidden");
  $("#resetFilters").onclick = () => location.reload();
  $("#empty").classList.remove("hidden");
}

async function start() {
  $("#orderForm").elements.gov.append(...GOVS.map(g => new Option(g)));
  cart = readList(CART_KEY);
  favs = readList(FAV_KEY);
  /* بيانات الزبون بتتمسح من الجهاز بعد ١٥ يوم من آخر تعديل، ومحاولة الطلب المعلقة بعد يوم */
const dropStore = key => { try { localStorage.removeItem(key); } catch {} };
let savedCustomer = readStore(CUSTOMER_KEY, null);
if (savedCustomer && !savedCustomer.t) writeStore(CUSTOMER_KEY, savedCustomer = { ...savedCustomer, t: Date.now() });
if (savedCustomer && Date.now() - savedCustomer.t > 15 * 864e5) { dropStore(CUSTOMER_KEY); savedCustomer = null; }
if (Date.now() - (readStore(REQ_KEY, null)?.t || 0) > 864e5) dropStore(REQ_KEY);
$("#forgetMe").onclick = () => {
  dropStore(CUSTOMER_KEY); dropStore(REQ_KEY); lastReq = null;
  SAVED_FIELDS.forEach(k => { const el = $(`#orderForm [name="${k}"]`); if (el) el.value = ""; });
};
Object.entries(savedCustomer || {}).forEach(([k, v]) => { if (!SAVED_FIELDS.includes(k)) return; const el = $(`#orderForm [name="${k}"]`); if (el) el.value = v; });
  history.scrollRestoration = "manual";
  category = history.state?.cat || "";
  sub = history.state?.sub || "";
  /* لو الزبون زار قبل كده: المتجر يظهر فورًا من النسخة المحفوظة، والتحديث في الخلفية */
  let saved = !location.hash && DB.cached?.();
  const ready = () => document.documentElement.classList.remove("loading");
  /* نسخة محفوظة بايظة ما توقفش المتجر: نتجاهلها ونحمّل من جديد */
  if (saved) try { paint(saved); } catch (e) { console.error(e); saved = null; loadedAt = 0; }
  if (saved) { bind(); usable = true; ready(); }
  const ok = await reload();
  ready();
  if (!ok && !saved) return showFailure(loadError || "تعذر تحميل المنتجات.");
  if (saved) return;
  bind();
  usable = true;
  if (location.hash.startsWith("#p=")) {
    /* رابط منتج مباشر: زر الرجوع يقفل المنتج ويفضل في المتجر */
    const id = location.hash.slice(3);
    history.replaceState(null, "", pageUrl());
    goProduct(id);
  }
  else if (location.hash.length > 1) $(`[id="${CSS.escape(location.hash.slice(1))}"]`)?.scrollIntoView();
}
start().catch(e => {
  console.error(e);
  document.documentElement.classList.remove("loading");
  if (!usable) showFailure("حصلت مشكلة في عرض المتجر.");
});
