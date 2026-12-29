"use strict";
const PRIVATE = ["notify_phone", "notify_key", "coupons", "tg_token", "tg_chat"];
let settingsDirty = false, saving = false, secret = null, formDirty = false, busyImages = 0;
const CLOSED_PAGE = 300;
let closedLimit = CLOSED_PAGE, closedTotal = { done: 0, cancelled: 0 }, loadedAll = false, lastFull = 0;
let shownOrders = 50, onlyOut = false, orderFilter = "", ordersLoaded = false, wanted = [];
const SWATCHES = ["#8a5a3b","#141312","#b23a48","#e0576b","#d9480f","#e8890c","#b08900","#2f7d4f","#0f766e","#0e7490","#1d4ed8","#4338ca","#7c3aed","#a21caf","#be185d","#475569"];
let data, orders = [], images = [], custLog = null, blocked = null, editId = "", editBase = null, pictures = { logo: "", heroImage: "" };
const STATUS = { new: "جديد", confirmed: "تم التأكيد", shipped: "في الشحن", done: "تم التسليم", cancelled: "ملغي" };
/* نفس قواعد guard_status في قاعدة البيانات */
const MOVES = { new: ["confirmed", "shipped", "done", "cancelled"], confirmed: ["new", "shipped", "done", "cancelled"], shipped: ["confirmed", "done", "cancelled"], done: ["shipped"], cancelled: [] };
const TEXT_FIELDS = ["codHold", "name", "phone", "accent", "announcement", "heroTitle", "heroText", "delivery", "zones", "freeOver", "freeQty", "shipTime", "accent2", "facebook", "instagram", "tiktok", "hours", "address", "policy", "vodafoneCash", "cardLink", "transferInfo", "cod", "deposit", "depositWallet", "depositInsta", "depositLink", "theme", "shape", "eyebrow", "helpTitle", "helpText", "benefit", "proof", "holdHours", "fbPixel", "ttPixel"];
const split = v => [...new Set(v.split(/[,،]/).map(x => x.trim()).filter(Boolean))];
const subsOf = c => data.settings.subcategories?.[c] || [];
/* كارت لكل قسم رئيسي: فرعياته شرايح، والقيمة متخزنة في خانة مخفية. اللي مكتوب مايضيعش لو الأقسام اتغيرت */
function subFields(saved) {
  const box = $("#subCats"), cats = split($("#settingsForm").elements.categories.value).filter(c => c !== "الكل");
  const old = [...box.querySelectorAll("input[data-sub]")].map(i => [i.dataset.sub, i.value]), typed = new Map(old);
  box.innerHTML = (cats.length ? '<div class="sub-head"><b>الأقسام الفرعية</b><small>اكتب الاسم ودوس إضافة. دوس على أي اسم علشان تعدّله.</small></div>' : "") + cats.map((c, n) => {
    /* قسم اتغير اسمه في مكانه: فرعياته تروح معاه */
    const renamed = old.length === cats.length && !cats.includes(old[n][0]) ? old[n][1] : "";
    const v = saved ? (saved[c] || []).join("، ") : typed.get(c) ?? renamed;
    return `<div class="sub-card"><div class="sub-title"><b>${esc(c)}</b><small></small></div><input type="hidden" data-sub="${esc(c)}" value="${esc(v)}"><div class="sub-chips"></div><div class="sub-new"><input class="sub-add" aria-label="قسم فرعي جديد في ${esc(c)}" placeholder="قسم فرعي جديد" maxlength="30" autocomplete="off" enterkeyhint="done"><button type="button" class="sub-plus">إضافة</button></div></div>`;
  }).join("");
  box.querySelectorAll(".sub-card").forEach(subChips);
}
function subChips(card) {
  const list = split(card.querySelector("[data-sub]").value);
  card.querySelector(".sub-title small").textContent = list.length || "";
  card.querySelector(".sub-chips").innerHTML = list.map((x, i) => `<span><button type="button" data-edit="${i}">${esc(x)}</button><button type="button" data-del="${i}" aria-label="حذف ${esc(x)}">×</button></span>`).join("");
}
function subSave(card, list) {
  const store = card.querySelector("[data-sub]");
  store.value = [...new Set(list)].join("، ");
  subChips(card);
  store.dispatchEvent(new Event("input", { bubbles: true }));
}
/* يضيف المكتوب، أو يحطه مكان الاسم اللي بيتعدّل (علشان منتجاته تتنقل معاه) */
function subCommit(card) {
  const add = card.querySelector(".sub-add"), names = split(add.value), at = add.dataset.at;
  if (!names.length) return;
  const list = split(card.querySelector("[data-sub]").value);
  list.splice(at === undefined ? list.length : Number(at), at === undefined ? 0 : 1, ...names);
  add.value = ""; delete add.dataset.at;
  card.querySelector(".sub-plus").textContent = "إضافة";
  subSave(card, list);
}
$("#subCats").addEventListener("keydown", e => {
  if (e.key === "Enter" && e.target.matches(".sub-add")) { e.preventDefault(); subCommit(e.target.closest(".sub-card")); }
});
$("#subCats").addEventListener("focusout", e => { if (e.target.matches(".sub-add")) subCommit(e.target.closest(".sub-card")); });
$("#subCats").addEventListener("click", e => {
  const b = e.target.closest("button"), card = b?.closest(".sub-card");
  if (!card) return;
  if (b.matches(".sub-plus")) return subCommit(card);
  const list = split(card.querySelector("[data-sub]").value), add = card.querySelector(".sub-add");
  if (b.dataset.del !== undefined) {
    list.splice(Number(b.dataset.del), 1);
    add.value = ""; delete add.dataset.at;
    card.querySelector(".sub-plus").textContent = "إضافة";
    return subSave(card, list);
  }
  add.dataset.at = b.dataset.edit; add.value = list[b.dataset.edit];
  card.querySelector(".sub-plus").textContent = "تعديل";
  add.focus();
});
function subOptions(value = "") {
  const f = $("#productForm").elements, subs = subsOf(f.category.value);
  f.subcategory.innerHTML = '<option value="">بدون</option>' + subs.map(c => `<option>${esc(c)}</option>`).join("");
  f.subcategory.value = subs.includes(value) ? value : "";
  $("#subField").classList.toggle("hidden", !subs.length);
}
const show = id => {
  ["auth", "welcome", "app"].forEach(x => $("#" + x).classList.toggle("hidden", x !== id));
  if (id !== "app") $("#savebar").classList.add("hidden");
};

const validPhone = v => /^[1-9]\d{10,14}$/.test(waNumber(v));

/* تصغير الصور حتى يظل الموقع سريعًا */
/* WebP أصغر من JPG بنفس الجودة تقريبًا، ولو المتصفح ما بيعرفش يعمله بنرجع لـ JPG */
function shrink(file, max, type = "image/webp", frame = false) {
  return new Promise((resolve, reject) => {
    const img = new Image(), url = URL.createObjectURL(file);
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement("canvas");
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      const g = c.getContext("2d");
      if (type !== "image/png") { g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); }
      if (frame) { // مقاس موحد 3:4 بخلفية بيضا من غير قص
        const h = Math.round(Math.min(max, Math.max(img.height, img.width * 4 / 3)));
        c.height = h; c.width = Math.round(h * 3 / 4);
        const r = Math.min(c.width / img.width, c.height / img.height), w = img.width * r, t = img.height * r;
        g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
        g.drawImage(img, (c.width - w) / 2, (c.height - t) / 2, w, t);
      } else g.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      const out = c.toDataURL(type, 0.82);
      resolve(out.startsWith(`data:${type}`) ? out : c.toDataURL("image/jpeg", 0.82));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("bad image")); };
    img.src = url;
  });
}
async function readImages(files, max, type, frame) {
  const out = [];
  for (const f of files) {
    try { out.push(await shrink(f, max, type, frame)); }
    catch { toast("تعذر قراءة الصورة، جرّب صورة JPG أو PNG"); }
  }
  return out;
}

/* ينفذ العملية مع تعطيل الزر وإظهار أي خطأ */
async function run(button, task) {
  if (button) button.disabled = true;
  try { await task(); return true; }
  catch (e) {
    toast(e.name === "QuotaExceededError" ? "مساحة المتصفح ممتلئة" : e.message || "حصل خطأ");
    /* الجلسة انتهت: ارجع للدخول، والتغييرات اللي متحفظتش تفضل زي ما هي */
    if (e.expired) show("auth");
    return false;
  }
  finally { if (button) button.disabled = false; }
}

/* شريط الحفظ للإعدادات بس */
function updateBar() {
  const here = !$('[data-section="settings"]').classList.contains("hidden");
  $("#savebar").classList.toggle("hidden", !(settingsDirty && here));
  $("#saveCount").textContent = "الإعدادات اتغيرت ولسه متحفظتش";
}
function rememberLook() {
  const slug = (new URLSearchParams(location.search).get("shop") || "").toLowerCase();
  const { theme, shape, accent } = data.settings;
  try { localStorage.setItem("shop_look:" + slug, JSON.stringify({ theme, shape, accent })); } catch {}
}

function render() {
  applyBrand(data.settings);
  rememberLook();
  renderGuide();
  if (settingsDirty) markSwatch();
  const fresh = orders.filter(o => o.status === "new").length, all = data.products;
  $("#stats").innerHTML = [["منتج", all.length], ["منتج خلص", all.filter(p => p.soldOut).length], ["طلب جديد", fresh]]
    .map(([t, n]) => `<div><b>${num(n)}</b><span>${t}</span></div>`).join("");
  const q = normalizeText($("#adminSearch").value);
  if (!all.some(p => p.soldOut)) onlyOut = false;
  const items = all.filter(p => (!onlyOut || p.soldOut) && normalizeText(`${p.name} ${p.category} ${p.subcategory}`).includes(q)).sort((a, b) => b.soldOut - a.soldOut);
  const waiting = id => orders.some(o => o.status === "new" && o.items.some(x => x.id === id));
  $("#list").innerHTML = items.map(p => {
    const tags = [
      p.soldOut ? ["bad", waiting(p.id) ? "خلص، وفيه طلب لسه متأكدش" : "خلص (زوّد الكمية لما يتوفر)"] : p.stock !== "" ? [p.stock <= 3 ? "warn" : "", `متاح ${num(p.stock)}`] : null,
      p.hidden ? ["warn", "مخفي"] : null,
      data.settings.categories.includes(p.category) ? null : ["warn", "قسمه اتشال، عدّله"],
      p.subcategory && !subsOf(p.category).includes(p.subcategory) ? ["warn", "قسمه الفرعي اتشال، عدّله"] : null
    ].filter(Boolean);
    return `<div class="item${p.hidden ? " off" : ""}" data-id="${p.id}">
    <span class="pic">${p.images[0] ? `<img src="${esc(thumbOf(p.images[0]))}" alt="" loading="lazy">` : art(p.category)}</span>
    <div><b>${esc(p.name)}</b><small>${esc([p.category, p.subcategory].filter(Boolean).join(" ‹ "))} · ${money(p.price)}</small><span class="tags">${tags.map(([c, t]) => `<i class="${c}">${t}</i>`).join("")}</span></div>
    <div class="btns"><button data-act="edit">تعديل</button><button data-act="copy">نسخ</button><button data-act="hide">${p.hidden ? "إظهار" : "إخفاء"}</button><button data-act="link">رابط</button><button data-act="delete">حذف</button></div>
  </div>`; }).join("") || '<p class="empty">لا توجد منتجات. اضغط «منتج جديد».</p>';
  $("#newBadge").textContent = num(fresh);
  $("#newBadge").classList.toggle("hidden", !fresh);
  updateBar();
}

function readSettings() {
  const f = $("#settingsForm").elements, next = { ...data.settings, ...pictures };
  for (const k of TEXT_FIELDS) next[k] = f[k]?.value.trim() ?? data.settings[k];
  /* خانة اللون مابتقبلش قيمة فاضية (بتبقى أسود): لو صاحب المتجر ماختارش لون تاني، نحفظه فاضي */
  if (f.accent2.dataset.unset) next.accent2 = "";
  next.categories = split(f.categories.value).filter(c => c !== "الكل");
  subFields();
  next.subcategories = Object.fromEntries([...$("#subCats").querySelectorAll("input[data-sub]")].map(i => [i.dataset.sub, split(i.value).filter(c => c !== "الكل")]).filter(x => x[1].length));
  const bad = next.zones.split("\n").map(l => l.trim()).filter(Boolean).find(l => { const [g, v] = l.split("=").map(x => x.trim()); return !GOVS.includes(g) || !/^\d+$/.test(latinDigits(v)); });
  if (bad) throw new Error(`راجع السطر: ${bad}`);
  next.zones = latinDigits(next.zones);
  next.vodafoneCash = latinDigits(next.vodafoneCash).replace(/[\s-]/g, "");
  next.deposit = latinDigits(next.deposit).replace(/[\s%٪]/g, "");
  if (next.deposit && !/^[1-9]\d?$/.test(next.deposit)) throw new Error("العربون: اكتب نسبة من 1 لـ 99");
  if (next.deposit) next.deposit += "%";
  next.freeQty = latinDigits(next.freeQty).trim();
  if (next.freeQty && !/^[1-9]\d{0,3}$/.test(next.freeQty)) throw new Error("عدد القطع لازم رقم صحيح");
  const over = Number(latinDigits(next.freeOver));
  if (over > 0 && over <= 20) throw new Error("خانة المبلغ بالجنيه. لو قصدك عدد قطع اكتبه في «عدد القطع»");
  next.depositWallet = latinDigits(next.depositWallet).replace(/[\s-]/g, "");
  if (next.depositWallet && !/^01[0125]\d{8}$/.test(next.depositWallet)) throw new Error("رقم محفظة العربون لازم 11 رقم");
  next.depositLink = next.depositLink.replace(/^https:/i, "https:");
  if (next.depositLink && !/^https:\/\/\S+$/.test(next.depositLink)) throw new Error("رابط فيزا العربون لازم يبدأ بـ https://");
  if (next.deposit && !next.depositWallet && !next.depositInsta && !next.depositLink) throw new Error("العربون محتاج محفظة أو إنستاباي أو رابط فيزا خاص بيه");
  if (!next.name) throw new Error("اكتب اسم المتجر");
  if (!validPhone(next.phone)) throw new Error("رقم الواتساب غير صحيح (11 رقم)");
  if (next.vodafoneCash && !/^010\d{8}$/.test(next.vodafoneCash)) throw new Error("رقم فودافون كاش لازم 11 رقم ويبدأ بـ 010");
  next.cardLink = next.cardLink.replace(/^https:/i, "https:");
  if (next.cardLink && !/^https:\/\/\S+$/.test(next.cardLink)) throw new Error("رابط الفيزا لازم يبدأ بـ https://");
  for (const k of ["delivery", "freeOver"]) {
    if (next[k] === "") continue;
    const n = toNumber(next[k]);
    if (Number.isNaN(n)) throw new Error(k === "delivery" ? "سعر التوصيل لازم يكون رقم صفر أو أكبر" : "مبلغ التوصيل المجاني لازم يكون رقم صفر أو أكبر");
    next[k] = String(n);
  }
  if (next.fbPixel && !/^\d{5,20}$/.test(next.fbPixel)) throw new Error("رقم Facebook Pixel أرقام بس");
  if (next.ttPixel && !/^[A-Z0-9]{10,30}$/i.test(next.ttPixel)) throw new Error("كود TikTok Pixel غير صحيح");
  if (!next.categories.length) throw new Error("اكتب قسم واحد على الأقل");
  if (f.password.value && f.password.value.length < 8) throw new Error("كلمة السر 8 حروف على الأقل");
  return next;
}

function readPrivate() {
  const f = $("#settingsForm").elements;
  const v = { notify_phone: latinDigits(f.notify_phone.value).replace(/[\s-]/g, "").replace(/^00/, "+"), notify_key: f.notify_key.value.trim(), coupons: latinDigits(f.coupons.value).trim().toUpperCase() };
  if (v.notify_phone && !validPhone(v.notify_phone)) throw new Error("رقم الإشعار غير صحيح");
  const bad = v.coupons.split("\n").map(l => l.trim()).filter(Boolean).find(l => !/^[^=\s]{2,20}\s*=\s*([1-9]|[1-8]\d|90)(\s*=\s*(\d{4}-\d{2}-\d{2})?(\s*=\s*\d{1,6})?)?$/.test(l));
  if (bad) throw new Error(`راجع كود الخصم: ${bad}`);
  const tg_token = f.tg_token.value.trim(), tg_chat = latinDigits(f.tg_chat.value).trim();
  if (tg_token && !/^\d+:[\w-]+$/.test(tg_token)) throw new Error("توكن تليجرام غير صحيح، انسخه كله من BotFather");
  if (tg_chat && !/^-?\d+$/.test(tg_chat)) throw new Error("رقم المحادثة أرقام بس");
  if (!tg_token !== !tg_chat) throw new Error("تليجرام محتاج التوكن ورقم المحادثة مع بعض");
  /* لو عمود تليجرام لسه مش موجود: ملف الهيكل لسه متشغلش، باقي الإعدادات تتحفظ عادي */
  if (tg_token || "tg_token" in (secret || {})) Object.assign(v, { tg_token, tg_chat });
  return v;
}

async function loadReport() {
  await run(null, async () => {
    const r = await DB.report();
    const log = await DB.customerLog().catch(() => null);
    const rows = log || (await DB.listOrders()).filter(o => ["done", "cancelled"].includes(o.status)).map(o => ({ mobile: o.customer.mobile, name: o.customer.name, result: o.status === "done" ? "done" : "refused" }));
    const people = {};
    rows.forEach(x => { const c = people[x.mobile] ||= { name: x.name, mobile: x.mobile, done: 0, refused: 0 }; c[x.result]++; });
    const shown = Object.values(people).filter(c => c.done > 1 || c.refused).sort((a, b) => b.refused - a.refused || b.done - a.done);
    $("#report").innerHTML = `<div class="stats report">${r.periods.map(p => `<div><b>${money(p.total)}</b><span>${p.name} · ${num(p.count)} طلب</span></div>`).join("")}</div>
      <p class="hint">المبيعات للطلبات اللي اتسلّمت بس، من غير مصاريف التوصيل.</p><div class="note"><h3>الأكتر مبيعًا</h3>${r.top.map(t => `<p>${esc(t.name)} × ${num(t.qty)}</p>`).join("") || "<p>لسه مفيش مبيعات مؤكدة.</p>"}</div>
      <div class="note"><h3>الزباين</h3>${shown.map(c => `<p>${esc(c.name)} · <a dir="ltr" href="tel:${esc(c.mobile)}">${esc(c.mobile)}</a> · استلم ${num(c.done)}${c.refused ? ` · <b>رفض ${num(c.refused)}</b>` : ""}</p>`).join("") || "<p>لسه مفيش زبون اشترى أكتر من مرة أو رفض الاستلام.</p>"}</div>`;
  });
}

async function loadReviews() {
  await run(null, async () => {
    const [list, requests] = await Promise.all([DB.listReviews(), DB.listRequests()]);
    const cards = list.map(r => `<div class="order" data-id="${esc(r.id)}">
      <header><b>${esc(r.name)} · ${num(r.stars)} من 5</b><span>${esc(data.products.find(p => p.id === r.product_id)?.name || "")}</span></header>
      <p>${esc(r.comment)}</p><button class="button">حذف</button></div>`).join("") || '<p class="empty">لسه مفيش تقييمات.</p>';
    wanted = requests;
    $("#reviewList").innerHTML = cards + ("<h3>مستنيين المنتج يتوفر</h3>" + (wanted.map((w, i) => `<p>${esc(data.products.find(p => p.id === w.product_id)?.name || "")} ${esc(w.want)} · <a href="https://wa.me/${waNumber(w.mobile)}" target="_blank" rel="noopener">${esc(w.mobile)}</a> <button type="button" class="button" data-w="${i}">تم، امسحه</button></p>`).join("") || "<p>مفيش طلبات.</p>"));
  });
}

function askMove(lines) {
  return new Promise(done => {
    const d = document.createElement("dialog");
    d.innerHTML = '<p style="white-space:pre-line"></p><form method="dialog"><button class="button dark" value="move">انقل المنتجات</button> <button class="button" value="keep">احفظ من غير نقل</button> <button class="button" value="back">تراجع</button></form>';
    d.querySelector("p").textContent = `غيّرت اسم قسم:\n${lines}`;
    d.onclose = () => { d.remove(); done(d.returnValue || "back"); };
    document.body.append(d); d.showModal();
  });
}

async function saveSettingsForm() {
  const next = readSettings();
  const f = $("#settingsForm").elements;
  const moves = sectionMoves(data.settings, next, data.products);
  let move = false;
  if (moves.length) {
    const answer = await askMove(moves.map(m => `• ${num(m.count)} منتج من «${m.sub ?? m.cat}» إلى «${m.to}»`).join("\n"));
    if (answer === "back") throw new Error("ماتحفظش حاجة");
    move = answer === "move";
  }
  /* لو الأكواد والإشعارات متحملتش، ما نقولش «تم الحفظ» وهي ما اتحفظتش */
  if (!secret && PRIVATE.some(k => f[k].value.trim())) throw new Error("أكواد الخصم والإشعارات متحملتش، حدّث الصفحة وجرّب تاني");
  const hidden = secret ? readPrivate() : null;
  /* كلمة السر الأول: لو الحالية غلط مفيش حاجة بتتحفظ. وبتتغير حتى لو الأكواد متحملتش */
  const changed = !!f.password.value;
  if (changed) { await DB.changePassword(f.password.value, f.currentPassword.value); f.password.value = f.currentPassword.value = ""; }
  try { await DB.saveSettings(next, hidden, move ? moves.map(({ count, ...m }) => m) : null); }
  catch (e) { if (changed) throw new Error("كلمة السر اتغيرت، لكن باقي الإعدادات ماتحفظتش: " + e.message); throw e; }
  if (hidden) secret = hidden;
  settingsDirty = false;
}

/* حفظ أو حذف فوري: اللوحة تتقفل لحظة علشان مفيش ضغطتين فوق بعض */
/* تحديث محلي بدل إعادة تحميل كل حاجة من السيرفر */
const remote = () => DB.mode !== "local";
const isClosed = s => s === "done" || s === "cancelled";
const byDate = (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt);
function putProduct(row) {
  const p = normalizeProduct(row), i = data.products.findIndex(x => x.id === p.id);
  if (i < 0) data.products.unshift(p); else data.products[i] = p;
}
async function syncStock(list) {
  const ids = [...new Set(list.flatMap(o => o.items.map(x => x.id)))];
  if (ids.length) (await DB.productsByIds(ids)).forEach(r => putProduct({ ...r.data, id: r.id }));
}
function recount(before, after) {
  if (before && isClosed(before.status)) closedTotal[before.status]--;
  if (after && isClosed(after.status)) closedTotal[after.status]++;
}
async function syncLog(id) {
  if (!custLog) return;
  const rows = await DB.customerRows(id).catch(() => null);
  if (rows) custLog = [...rows, ...custLog.filter(x => x.order_id !== id)];
}

async function apply(button, task, message) {
  if (saving) return false;
  saving = true;
  $("#app").inert = true;
  $("#app").classList.add("busy");
  let patch;
  const ok = await run(button, async () => { patch = await task(); });
  if (ok) {
    try { if (typeof patch === "function") patch(); else data = await DB.load(true); render(); if (message) toast(message); }
    catch { toast("اتحفظ، حدّث الصفحة علشان تشوف آخر البيانات"); }
  }
  saving = false;
  $("#app").inert = false;
  $("#app").classList.remove("busy");
  return ok;
}

const shopUrl = () => new URL("index.html?shop=" + encodeURIComponent(new URLSearchParams(location.search).get("shop") || ""), location.href).href;
async function copyText(text, done) {
  try { await navigator.clipboard.writeText(text); toast(done); } catch { prompt("انسخ:", text); }
}
/* ملف للإكسل. العلامة ' بتمنع أي نص من الزبون إنه يتنفذ كمعادلة */
async function exportOrders() {
  /* الملف لازم يبقى فيه كل الطلبات، مش المعروض بس */
  let all = orders;
  if (!loadedAll) try { all = await DB.listOrders(); } catch (e) { return toast(e.message); }
  if (!all.length) return toast("مفيش طلبات");
  const cell = v => `"${String(v ?? "").replace(/^(\s*[=+\-@])/, "'$1").replace(/"/g, '""')}"`;
  const phone = v => /^\d+$/.test(v || "") ? { raw: `"=""${v}"""` } : v;
  const rows = [["رقم الطلب", "التاريخ", "الاسم", "الموبايل", "المحافظة", "العنوان", "المنتجات", "الإجمالي", "الحالة"],
    ...all.map(o => [o.no, new Date(o.createdAt).toLocaleDateString("en-GB"), o.customer.name, phone(o.customer.mobile), o.customer.gov, o.customer.address,
      o.items.map(x => `${x.name} ${[x.size, x.color].filter(Boolean).join("/")} × ${x.qty}`).join(" | "), o.total, STATUS[o.status] || o.status])];
  const url = URL.createObjectURL(new Blob(["\ufeff" + rows.map(r => r.map(v => v?.raw || cell(v)).join(",")).join("\r\n")], { type: "text/csv" }));
  Object.assign(document.createElement("a"), { href: url, download: `orders-${new Date().toISOString().slice(0, 10)}.csv` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function statusMessage(o) {
  const text = { new: "استلمنا طلبك، تأكد معانا البيانات؟", confirmed: "طلبك اتأكد ✅", shipped: "طلبك اتشحن 🚚", done: "طلبك وصل، شكرًا ليك 🌟", cancelled: "طلبك اتلغى. لو محتاج حاجة ابعتلنا." }[o.status] || "";
  return `أهلًا ${o.customer.name}، معاك ${data.settings.name}.\nطلب رقم ${o.no}: ${text}\nالإجمالي: ${money(o.total)}${o.fee === null ? " + التوصيل" : ""}`;
}

const CANCEL_ASK = "تلغي الطلب؟ الإلغاء نهائي، ولو الكمية محجوزة هترجع للمخزون.";
const NEXT = { new: ["confirmed", "✓ أكد الطلب"], confirmed: ["shipped", "🚚 ابعته للشحن"], shipped: ["done", "✅ اتسلّم"] };
function renderOrders() {
  const day = new Date().toDateString(), todays = orders.filter(o => new Date(o.createdAt).toDateString() === day), today = todays.filter(o => ["confirmed", "shipped", "done"].includes(o.status)), pending = todays.filter(o => o.status === "new").length;
  $("#today").textContent = `طلبات النهارده المؤكدة: ${num(today.length)} طلب · ${money(today.reduce((a, o) => a + o.total - (o.fee || 0), 0))} من غير التوصيل${""}${pending ? ` (ومستني التأكيد: ${num(pending)})` : ""}`;
  /* الزبون المتكرر = استلم قبل كده. السجل بيفضل حتى بعد مسح الطلبات القديمة */
  const got = new Map();
  (custLog || []).filter(x => x.result === "done").forEach(x => got.set(x.order_id, x.mobile));
  orders.forEach(o => o.status === "done" ? got.set(o.id, o.customer.mobile) : got.delete(o.id));
  const before = o => [...got].filter(([id, mobile]) => mobile === o.customer.mobile && id !== o.id).length;
  renderPurge();
  const q = normalizeText($("#orderSearch").value);
  const visible = orders.filter(o => (!orderFilter || o.status === orderFilter) && (!q || normalizeText(`${o.no} ${o.customer.name} ${o.customer.mobile}`).includes(q)));
  /* المنتهية ممكن ماتكونش كلها متحملة، فعددها بييجي من القاعدة */
  const countOf = k => Math.max(orders.filter(o => o.status === k).length, closedTotal[k] || 0);
  const totalAll = Object.keys(STATUS).reduce((a, k) => a + countOf(k), 0), older = totalAll - orders.length;
  $("#orderFilters").innerHTML = [["", "الكل"], ...Object.entries(STATUS)].map(([k, v]) =>
    `<button class="filter${k === orderFilter ? " active" : ""}" data-status="${k}">${v} (${num(k ? countOf(k) : totalAll)})</button>`).join("");
  $("#orders").innerHTML = visible.slice(0, shownOrders).map(o => `<div class="order" data-id="${esc(o.id)}" data-status="${esc(o.status)}">
    <header><b>#${esc(o.no || "")} ${esc(o.customer.name)} <em>${STATUS[o.status] || ""}</em></b><span>${new Date(o.createdAt).toLocaleString("ar-EG-u-nu-latn", { dateStyle: "medium", timeStyle: "short" })}</span></header>
    ${o.status === "new" && orders.filter(x => x.status === "new" && x.customer.mobile === o.customer.mobile).length > 2 ? `<p class="paid">⚠️ أكتر من طلبين من نفس الرقم، اتأكد قبل التأكيد</p>` : ""}
    <p><a class="phone" dir="ltr" href="tel:${esc(o.customer.mobile)}">${esc(o.customer.mobile)}</a></p><p>${esc([o.customer.gov, o.customer.address].filter(Boolean).join(" - "))}</p>
    ${o.status === "cancelled" && o.customer.cancelledBy === "customer" ? '<p class="held">❌ الزبون هو اللي لغى الطلب</p>' : ""}
    ${o.status !== "cancelled" && before(o) ? `<p class="paid">⭐ زبون متكرر: استلم ${num(before(o))} قبل كده</p>` : ""}
    ${blocked?.includes(o.customer.mobile) ? '<p class="held">🚫 الرقم ده محظور</p>' : o.status === "new" && o.customer.review ? `<p class="held">⚠️ مراجعة: ${esc(o.customer.review)}</p>` : ""}
    ${o.customer.notes ? `<p>ملاحظات: ${esc(o.customer.notes)}</p>` : ""}
    <ul>${o.items.map(x => `<li>${esc(x.name)} × ${num(x.qty)} ${[x.size, x.color].filter(Boolean).map(esc).join(" · ")}</li>`).join("")}</ul>
    ${o.discount ? `<p>خصم ${esc(o.coupon)}: ${money(o.discount)}</p>` : ""}
    <p class="total"><span>الإجمالي</span><span>${money(o.total)}${o.fee === null ? " + التوصيل" : ""}</span></p>
    ${o.status === "new" && o.stockHeld === false ? `<p class="held">${o.customer.payment === "cod" ? "⚠️ الكمية مش محجوزة للطلب ده، وهتتخصم لما تأكد." : o.customer.noHold ? "الكمية مش محجوزة وهتتخصم لما تأكد. راجع التحويل قبل التأكيد." : "⏰ مدة الحجز خلصت والكمية رجعت للمخزون. راجع التحويل قبل ما تأكد."}</p>` : ""}
    ${o.customer.payment === "cod" ? '<p class="paid">الدفع عند الاستلام</p>' : o.customer.payment === "deposit" ? `<p class="paid">عربون ${money(o.customer.deposit)} · الباقي ${money(o.total - o.customer.deposit)} · راجع صورة التحويل على واتساب</p>` : o.customer.payment === "vodafone" ? `<p class="paid">فودافون كاش من ${esc(o.customer.payFrom)} · راجع التحويل قبل التأكيد</p>` : o.customer.payment === "transfer" ? '<p class="paid">تحويل · راجع صورة التحويل على واتساب والفلوس قبل التأكيد</p>' : o.customer.payment === "card" ? '<p class="paid">فيزا · راجع الدفع في حساب شركة الدفع قبل التأكيد</p>' : ""}
    
    <div class="actions">
      <select aria-label="حالة الطلب"${MOVES[o.status]?.length ? "" : " disabled"}>${[o.status, ...(MOVES[o.status] || [])].map(k => `<option value="${k}"${k === o.status ? " selected" : ""}>${STATUS[k]}</option>`).join("")}</select>
      <a class="button" href="https://wa.me/${waNumber(o.customer.mobile)}?text=${encodeURIComponent(statusMessage(o))}" target="_blank" rel="noopener">واتساب</a>
      <a class="button" href="tel:${esc(o.customer.mobile)}">اتصال</a>
      ${NEXT[o.status] ? `<button class="button dark next" data-next="${NEXT[o.status][0]}">${NEXT[o.status][1]}</button>` : ""}
      ${o.status === "shipped" ? '<button class="button danger" data-act="refuse">رفض الاستلام</button>' : ""}
      ${["new", "confirmed"].includes(o.status) ? '<button class="button danger" data-act="cancel">إلغاء الطلب</button>' : ""}
      ${blocked ? `<button class="button" data-act="block">${blocked.includes(o.customer.mobile) ? "فك الحظر" : "حظر الرقم"}</button>` : ""}
      <button class="button" data-act="print">طباعة الفاتورة</button>
      <button class="button danger" data-act="delete">حذف</button>
    </div></div>`).join("") || `<p class="empty">${q && !loadedAll ? "بندوّر في الطلبات القديمة..." : totalAll ? "مفيش طلبات مطابقة." : "لسه مفيش طلبات."}</p>`;
  if (blocked?.length) $("#orders").insertAdjacentHTML("beforeend", `<details><summary>الأرقام المحظورة (${num(blocked.length)})</summary>${blocked.map(m => `<button class="button" data-unblock="${esc(m)}">فك حظر ${esc(m)}</button>`).join(" ")}</details>`);
  if (visible.length > shownOrders) $("#orders").insertAdjacentHTML("beforeend", `<button type="button" class="button full" data-more>عرض المزيد (${num(visible.length - shownOrders)} طلب)</button>`);
  else if (!q && !loadedAll && older > 0 && ["", "done", "cancelled"].includes(orderFilter)) $("#orders").insertAdjacentHTML("beforeend", `<button type="button" class="button full" data-older>تحميل طلبات أقدم (${num(older)} طلب)</button>`);
}

/* منع فتح اللوحة جوه صفحة تانية */
if (window.top !== window.self) document.documentElement.replaceChildren();

/* المسح التلقائي متوقف: الطلبات بتفضل محفوظة لحد ما صاحب المتجر يمسحها */
function renderPurge() {
  $("#purgeNote").innerHTML = "<b>المسح التلقائي متوقف.</b><span>الطلبات بتفضل محفوظة لحد ما تمسحها بإيدك.</span>";
  $("#purgeNote").classList.toggle("hidden", orderFilter !== "done");
}

function printInvoice(o) {
  const s = data.settings, c = o.customer, deposit = Number(c.deposit) || 0;
  const pay = { cod: "الدفع عند الاستلام", deposit: "عربون والباقي عند الاستلام", vodafone: "فودافون كاش", transfer: "تحويل", card: "فيزا" }[c.payment] || "";
  const checked = !["new", "cancelled"].includes(o.status); // التحويل بيتراجع قبل تأكيد الطلب
  const due = c.payment === "cod" ? money(o.total) : c.payment === "deposit" ? money(o.total - deposit) : checked ? "مدفوع مقدمًا" : `${money(o.total)} (التحويل لسه ما اتأكدش)`;
  const sub = o.sub ?? o.items.reduce((a, x) => a + x.price * x.qty, 0);
  const row = (label, value) => `<p><span>${label}</span><b>${value}</b></p>`;
  $("#invoice").innerHTML = `<header><h1>${esc(s.name)}</h1><p dir="ltr">${esc(s.phone)}</p>${s.address ? `<p>${esc(s.address)}</p>` : ""}</header>
    <h2>فاتورة طلب رقم ${esc(o.no)}</h2><p>${new Date(o.createdAt).toLocaleDateString("ar-EG-u-nu-latn", { dateStyle: "long" })}</p>
    <div class="to"><b>${esc(c.name)}</b><p dir="ltr">${esc(c.mobile)}</p><p>${esc([c.gov, c.address].filter(Boolean).join(" - "))}</p>${c.notes ? `<p>ملاحظات: ${esc(c.notes)}</p>` : ""}</div>
    <table><thead><tr><th>الصنف</th><th>الكمية</th><th>السعر</th><th>الإجمالي</th></tr></thead><tbody>
    ${o.items.map(x => `<tr><td>${esc(x.name)} <small>${[x.size, x.color].filter(Boolean).map(esc).join(" · ")}</small></td><td>${num(x.qty)}</td><td>${money(x.price)}</td><td>${money(x.price * x.qty)}</td></tr>`).join("")}</tbody></table>
    <div class="sum">${row("المنتجات", money(sub))}${o.discount ? row("الخصم", "- " + money(o.discount)) : ""}${row("التوصيل", o.fee === null ? "يتحدد" : money(o.fee))}${row("الإجمالي", money(o.total))}${row("طريقة الدفع", pay)}${deposit ? row(checked ? "العربون" : "العربون (لسه ما اتأكدش)", money(deposit)) : ""}${row("المطلوب تحصيله", due + (o.fee === null ? " + التوصيل" : ""))}</div>`;
  window.print();
}

/* البحث بيحتاج كل الطلبات، غير كده بنحمّل المفتوحة وأحدث المنتهية بس */
let orderRequest = 0;
async function fetchOrders() {
  const request = ++orderRequest, limit = $("#orderSearch").value.trim() ? Infinity : closedLimit;
  const [list, counts] = await Promise.all([DB.listOrders(limit), DB.closedCounts()]);
  if (request !== orderRequest) return false; /* رد قديم وصل متأخر */
  orders = list; closedTotal = counts;
  loadedAll = orders.filter(o => ["done", "cancelled"].includes(o.status)).length >= counts.done + counts.cancelled;
  return true;
}

async function loadOrders(button) {
  await run(button, async () => {
    [, custLog] = await Promise.all([fetchOrders(), DB.customerLog().catch(() => null)]);
    /* null = ملف v54-antifake.sql لسه متشغلش */
    blocked = await DB.listBlocked().then(r => r && r.map(x => x.mobile)).catch(() => null);
    ordersLoaded = true; lastFull = Date.now();
    renderOrders(); render();
  });
}

/* يشوف الطلبات الجديدة كل دقيقة من غير ما يزعج صاحب المتجر */
async function changeStatus(id, status) {
  const old = orders.find(o => String(o.id) === String(id));
  const next = await DB.setOrderStatus(id, status);
  if (remote() && old) {
    /* طلب واحد للحالة، والمنتجات المتأثرة بس لو المخزون ممكن يتغير */
    orders = orders.map(o => o === old ? next : o);
    recount(old, next);
    if (status === "cancelled" || old.status === "new" || old.status === "cancelled") await syncStock([next]).catch(() => {});
    if (isClosed(status) || isClosed(old.status)) await syncLog(next.id);
    renderOrders(); render();
    return;
  }
  /* المنتجات بتتحمل تاني بس لو المخزون اتغير */
  if (status === "cancelled" || !old || (old.status === "new" && old.customer.noHold)) data = await DB.load(true);
  await fetchOrders();
  if (status === "done" || status === "cancelled" || old?.status === "done") custLog = await DB.customerLog().catch(() => custLog);
  renderOrders(); render();
}

async function pollOrders() {
  if (!ordersLoaded || saving || document.hidden || $("#app").classList.contains("hidden") || document.activeElement?.closest("#orders")) return;
  try {
    if (remote()) {
      const ids = await DB.newIds(), mine = orders.filter(o => o.status === "new").map(o => o.id);
      const fresh = ids.filter(x => !mine.includes(x)), left = mine.filter(x => !ids.includes(x));
      if (!fresh.length && !left.length) return false;
      const rows = await DB.ordersById([...fresh, ...left]);
      orders.filter(o => left.includes(o.id)).forEach(o => recount(o, rows.find(r => r.id === o.id)));
      orders = [...rows, ...orders.filter(o => !fresh.includes(o.id) && !left.includes(o.id))].sort(byDate);
      const cancelled = rows.filter(o => left.includes(o.id) && o.status === "cancelled");
      await syncStock(cancelled).catch(() => {});
      for (const o of cancelled) await syncLog(o.id);
      renderOrders(); render();
      const gone = cancelled.filter(o => o.customer.cancelledBy === "customer").length;
      if (gone) toast(`❌ الزبون لغى ${num(gone)} طلب`);
      if (fresh.length) toast(`🔔 وصلك ${num(fresh.length)} طلب جديد`);
      return true;
    }
    const before = orders, known = new Set(before.map(o => o.id));
    if (!await fetchOrders()) return;
    const added = orders.filter(o => o.status === "new" && !known.has(o.id)).length;
    const gone = orders.filter(o => o.customer.cancelledBy === "customer" && before.some(x => x.id === o.id && x.status === "new")).length;
    if (gone) data = await DB.load(true).catch(() => data); /* الكمية رجعت للمخزون */
    custLog = await DB.customerLog().catch(() => custLog);
    renderOrders(); render();
    if (gone) toast(`❌ الزبون لغى ${num(gone)} طلب`);
    if (added) toast(`🔔 وصلك ${num(added)} طلب جديد`);
  } catch {}
}

function previewImages() {
  $("#preview").innerHTML = images.map((src, i) => `<figure><img src="${esc(src)}" alt="">
    <button type="button" data-i="${i}" data-act="remove" aria-label="حذف الصورة">×</button>
    <label class="check main-pick"><input type="checkbox" data-i="${i}" ${i === 0 ? "checked" : ""}> رئيسية</label></figure>`).join("");
}
function previewPictures() {
  for (const k in pictures) $(`[data-preview="${k}"]`).innerHTML = pictures[k]
    ? `<figure><img src="${esc(pictures[k])}" alt=""><button type="button" aria-label="حذف الصورة">×</button></figure>` : "";
}

/* خانة كمية لكل تركيبة مقاس ولون */
let variantValues = {};
function renderVariants() {
  const f = $("#productForm").elements, on = f.perVariant.checked;
  const sizes = split(f.sizes.value), colors = split(f.colors.value);
  $("#stockField").classList.toggle("hidden", on);
  $("#variantGrid").classList.toggle("hidden", !on);
  if (!on) return;
  $("#variantGrid").innerHTML = sizes.length || colors.length ? variantKeys(sizes, colors).map(k =>
    `<label>${esc(k.split("|").filter(Boolean).join(" · "))}<input data-variant="${esc(k)}" inputmode="numeric" placeholder="0" value="${esc(variantValues[k] ?? "")}"></label>`).join("")
    : '<p class="hint">اكتب المقاسات أو الألوان الأول.</p>';
}

/* الكمية اتغيرت في السيرفر: نحط الرقم الحالي في الخانات اللي ملمستهاش أو اللي اتغيرت من تحتك */
async function refreshStock(server) {
  const f = $("#productForm").elements, cur = normalizeProduct({ ...server, id: editId });
  if (hasVariants(cur) && f.perVariant.checked) {
    for (const k in cur.variants) {
      const was = editBase?.variants?.[k], typed = String(variantValues[k] ?? "").trim(), mine = typed ? toNumber(typed) : 0;
      if (mine === was || cur.variants[k] !== was) variantValues[k] = cur.variants[k];
    }
    renderVariants();
  } else f.stock.value = cur.stock;
  editBase = { stock: cur.stock, soldOut: cur.soldOut, variants: { ...cur.variants } };
  data = await DB.load(true).catch(() => data);
}

function openForm(p) {
  const f = $("#productForm");
  f.reset();
  editId = p?.id || "";
  editBase = p ? p.base || { stock: p.stock, soldOut: p.soldOut, variants: { ...p.variants } } : null;
  images = [...(p?.images || [])];
  formDirty = false;
  const cats = data.settings.categories.includes(p?.category) || !p?.category ? data.settings.categories : [p.category, ...data.settings.categories];
  f.elements.category.innerHTML = cats.map(c => `<option>${esc(c)}</option>`).join("");
  f.elements.category.onchange = () => subOptions();
  $("#formTitle").textContent = p ? "تعديل المنتج" : "منتج جديد";
  if (p) {
    for (const k of ["name", "category", "price", "description", "sizeChart"]) f.elements[k].value = p[k];
    f.elements.oldPrice.value = p.oldPrice || "";
    f.elements.stock.value = p.stock;
    f.elements.sizes.value = p.sizes.join("، ");
    f.elements.colors.value = p.colors.join("، ");
    for (const k of ["isNew", "hidden"]) f.elements[k].checked = p[k];
  }
  subOptions(p?.subcategory);
  f.elements.perVariant.checked = !!p && hasVariants(p);
  variantValues = { ...p?.variants };
  renderVariants();
  previewImages();
  f.classList.remove("hidden");
  f.scrollIntoView({ behavior: "smooth" });
}

function fillSettings() {
  const f = $("#settingsForm");
  for (const k of TEXT_FIELDS) if (f.elements[k]) f.elements[k].value = data.settings[k];
  f.elements.categories.value = data.settings.categories.join("، ");
  f.elements.accent2.dataset.unset = data.settings.accent2 ? "" : "1";
  f.elements.categories.onchange = () => subFields();
  subFields(data.settings.subcategories || {});
  if (secret) for (const k of PRIVATE) f.elements[k].value = secret[k] ?? "";
  pictures = { logo: data.settings.logo, heroImage: data.settings.heroImage };
  previewPictures();
  markSwatch();
}
function markSwatch() {
  const v = $("#settingsForm").elements.accent.value.toLowerCase();
  const second = $("#settingsForm").elements.accent2;
  if (second.dataset.unset) second.value = v;
  $("#accentHex").textContent = v.toUpperCase();
  $$("#swatches button").forEach(b => b.classList.toggle("on", b.dataset.color === v));
  const f = $("#settingsForm").elements;
  applyBrand({ ...data.settings, theme: f.theme.value, accent: v, accent2: f.accent2.value });
}
function setColors(one, two) {
  const f = $("#settingsForm").elements;
  f.accent.value = one; f.accent2.value = two; f.accent2.dataset.unset = "";
  markSwatch(); touchSettings();
  applyBrand({ ...data.settings, theme: f.theme.value, accent: one, accent2: two });
}
/* أقوى لونين في اللوجو */
async function logoColors() {
  if (!pictures.logo) throw new Error("ارفع اللوجو الأول");
  const img = new Image(); img.crossOrigin = "anonymous"; img.src = pictures.logo;
  await img.decode();
  const c = Object.assign(document.createElement("canvas"), { width: 48, height: 48 }), x = c.getContext("2d");
  x.drawImage(img, 0, 0, 48, 48);
  const d = x.getImageData(0, 0, 48, 48).data, found = new Map();
  for (let i = 0; i < d.length; i += 4) {
    const [r, g, b] = d.slice(i, i + 3), max = Math.max(r, g, b), min = Math.min(r, g, b);
    if (d[i + 3] < 200 || max < 45 || max - min < 40) continue;
    const key = [r, g, b].map(v => v >> 5).join(), item = found.get(key) || [0, 0, 0, 0];
    found.set(key, [item[0] + r, item[1] + g, item[2] + b, item[3] + 1]);
  }
  const colors = [...found.values()].sort((a, b) => b[3] - a[3]).map(v => v.slice(0, 3).map(n => Math.round(n / v[3])));
  if (!colors.length) throw new Error("اللوجو مفيهوش ألوان واضحة، اختار لون بإيدك");
  const hex = v => "#" + v.map(n => Math.round(n).toString(16).padStart(2, "0")).join("");
  const first = colors[0], other = colors.find(v => v.reduce((t, n, i) => t + Math.abs(n - first[i]), 0) > 120);
  setColors(hex(first.map(n => n * .75)), hex(other || first));
 
}
/* الإعدادات: قايمة منظمة، وكل قسم بيفتح لوحده */
const GROUPS = [["متجرك", [["store", "🏪", "الاسم واللوجو والألوان"], ["home", "🖼️", "العنوان وصورة الغلاف"], ["ads", "📣", "Facebook وTikTok Pixel"], ["contact", "📍", "السوشيال والمواعيد والعنوان"]]],
  ["البيع", [["pay", "💳", "فودافون كاش وفيزا وتحويل وعربون"], ["delivery", "🚚", "الأسعار والتوصيل المجاني"], ["coupons", "🏷️", "خصومات للزبائن"]]],
  ["الحساب", [["notify", "🔔", "واتساب وتليجرام"], ["security", "🔑", "كلمة السر"]]]];
function openSet(id) {
  $("#setMenu").classList.toggle("hidden", !!id);
  $("#setBack").classList.toggle("hidden", !id);
  $$("#settingsForm fieldset").forEach(f => f.classList.toggle("shut", f.id !== "s-" + id));
}
function buildSettingsMenu() {
  if (!$("#setMenu")) $("#settingsForm").insertAdjacentHTML("beforebegin", '<nav id="setMenu"></nav><button type="button" class="button hidden" id="setBack">→ كل الإعدادات</button>');
  $("#setMenu").innerHTML = GROUPS.map(([name, rows]) => `<h4>${name}</h4><div>${rows.map(([id, icon, about]) =>
    `<button type="button" data-set="${id}"><i>${icon}</i><span><b>${$("#s-" + id + " h3").textContent}</b><small>${about}</small></span></button>`).join("")}</div>`).join("");
  $("#setMenu").onclick = e => { const b = e.target.closest("[data-set]"); if (b) { history.pushState({ set: b.dataset.set }, ""); openSet(b.dataset.set); scrollTo(0, 0); } };
  $("#setBack").onclick = () => history.state?.set ? history.back() : openSet("");
  addEventListener("popstate", e => openSet(e.state?.set || ""));
  openSet("");
}
/* دليل البداية: بيختفي لما المتجر يكمل */
function renderGuide() {
  const s = data.settings;
  const steps = [["ارفع اللوجو", !!s.logo, "store"], ["ضيف أول منتج", data.products.length > 0, ""], ["حدد سعر التوصيل", s.delivery !== "" || !!s.zones, "delivery"],
    ["ضيف طريقة دفع", !!(s.vodafoneCash || s.cardLink || s.transferInfo || s.cod || (s.deposit && (s.depositWallet || s.depositInsta || s.depositLink))), "pay"]];
  const done = steps.filter(x => x[1]).length;
  if (!$("#guide")) $("#productForm").insertAdjacentHTML("beforebegin", '<div id="guide"></div>');
  $("#guide").classList.toggle("hidden", done === steps.length);
  $("#guide").innerHTML = `<b>جهّز متجرك (${num(done)} من ${num(steps.length)})</b><progress max="${steps.length}" value="${done}"></progress>` +
    steps.filter(x => !x[1]).map(([label, , set]) => `<button type="button" class="button" data-go="${set}">${label} ←</button>`).join("");
  $("#guide").onclick = e => {
    const b = e.target.closest("[data-go]");
    if (!b) return;
    if (!b.dataset.go) return $("#newProduct").click();
    $('.tabs [data-tab="settings"]').click(); openSet(b.dataset.go);
  };
}

function touchSettings() { settingsDirty = true; updateBar(); }

async function enter() {
  data = await DB.load(true);
  if (!data.settings.name) return show("welcome");
  show("app");
  const st = data.status || {}, left = st.daysLeft;
  const note = st.active === false ? "⛔ اشتراك المتجر انتهى: المتجر مقفول قدام الزبائن ومش هتقدر تعدل لحد ما تجدد."
    : typeof left === "number" && left <= 7 ? `⏳ الاشتراك هينتهي ${left === 0 ? "النهارده" : `بعد ${num(left)} يوم`}، جدد علشان المتجر ما يقفش.` : "";
  $("#subNotice").textContent = note;
  $("#subNotice").classList.toggle("hidden", !note);
  try { secret = await DB.getPrivate(); } catch (e) { secret = null; toast("تعذر تحميل أكواد الخصم والإشعارات: " + e.message); }
  $("#demo").classList.toggle("hidden", DB.mode !== "local");
  render();
  if (!settingsDirty) fillSettings();
  await loadOrders();
  /* تذكير بالنسخة الاحتياطية: مفيش أي طلب للقاعدة */
  try { if (secret && DB.backup && Date.now() - Number(localStorage.getItem(BACKUP_KEY())) > 7 * 86400000) toast("بقالك أكتر من أسبوع من غير نسخة احتياطية، نزّلها من الإعدادات"); } catch {}
}
const BACKUP_KEY = () => "backup_at:" + (new URLSearchParams(location.search).get("shop") || "");

async function start() {
  const shopSlug = new URLSearchParams(location.search).get("shop") || "";
  if ($("#openStore")) $("#openStore").href = "index.html?shop=" + encodeURIComponent(shopSlug);
  const isLocal = DB.mode === "local", registered = await DB.hasAccount();
  $("#email").classList.toggle("hidden", isLocal);
  if (!registered) {
    $("#authTitle").textContent = "إنشاء كلمة سر";
    $("#authHint").textContent = "اختار كلمة سر للوحة التحكم (8 حروف على الأقل).";
    $("#authBtn").textContent = "إنشاء";
  }
  $("#auth").onsubmit = e => {
    e.preventDefault();
    run($("#authBtn"), async () => {
      const password = $("#password").value;
      if (await DB.hasAccount()) await DB.login($("#email").value.trim(), password);
      else {
        if (password.length < 8) throw new Error("كلمة السر 8 حروف على الأقل");
        await DB.register(password);
      }
      $("#password").value = "";
      await enter();
    });
  };
  $("#forgot").onclick = e => {
    const email = $("#email").value.trim();
    if (!email) return toast("اكتب الإيميل الأول");
    run(e.target, async () => { await DB.recover(email); toast("لو الإيميل مسجل هيوصلك رابط"); });
  };
  const link = new URLSearchParams(location.hash.slice(1));
  if (link.get("error")) {
    history.replaceState(null, "", location.pathname + location.search);
    toast("الرابط انتهى أو اتستخدم قبل كده، اطلب رابط جديد");
  }
  if (link.get("type") === "recovery") {
    const d = document.body.appendChild(document.createElement("dialog"));
    d.innerHTML = `<form method="dialog"><label>كلمة السر الجديدة (8 حروف على الأقل)<input type="password" minlength="8" required autocomplete="new-password"></label><button class="button" value="ok">حفظ</button> <button class="button" value="no" formnovalidate>إلغاء</button></form>`;
    d.onclose = () => { const password = d.returnValue === "ok" ? d.querySelector("input").value : null; d.remove();
    history.replaceState(null, "", location.pathname + location.search);
    if (password?.length >= 8) run(null, async () => { await DB.resetPassword(link.get("access_token"), password); toast("اتغيرت، سجّل الدخول"); });
    else if (password !== null) toast("كلمة السر قصيرة، اطلب رابط جديد"); };
    d.showModal();
  }
  $("#welcome").onsubmit = e => {
    e.preventDefault();
    const f = e.target.elements;
    if (!validPhone(f.phone.value)) return toast("رقم الواتساب غير صحيح (11 رقم)");
    if (!f.name.value.trim()) return toast("اكتب اسم المتجر");
    run(e.submitter, async () => {
      await DB.saveSettings({ ...data.settings, name: f.name.value.trim(), phone: f.phone.value.trim() });
      await enter();
    });
  };
  const logout = async () => {
    if ((settingsDirty || formDirty) && !confirm("فيه تغييرات متحفظتش، تخرج؟")) return;
    settingsDirty = false; formDirty = false;
    try {
      const sub = await (await navigator.serviceWorker?.getRegistration())?.pushManager.getSubscription();
      if (sub && DB.removePush) { await DB.removePush(sub.endpoint); await sub.unsubscribe(); }
    } catch {}
    await DB.logout(); location.reload();
  };
  $("#logout").onclick = $("#welcomeLogout").onclick = logout;
  addEventListener("beforeunload", e => { if (settingsDirty || formDirty) e.preventDefault(); });
  $("#saveAll").onclick = async e => {
    if (await apply(e.target, saveSettingsForm, "تم الحفظ ✅")) { fillSettings(); updateBar(); }
  };
  $("#discard").onclick = () => {
    settingsDirty = false;
    $("#settingsForm").elements.password.value = "";
    fillSettings(); render();
  };
  $("#testNotify").onclick = e => {
    if (settingsDirty) return toast("دوس «حفظ التغييرات» الأول");
    run(e.target, async () => toast(await DB.testNotify() ? "اتبعتت رسالة التجربة. لو موصلتش خلال دقيقتين راجع البيانات" : "اكمل بيانات واتساب أو تليجرام واحفظ الأول"));
  };
  $("#tgFind").onclick = e => run(e.target, async () => {
    const f = $("#settingsForm").elements, token = f.tg_token.value.trim();
    if (!/^\d+:[\w-]+$/.test(token)) throw new Error("الصق توكن البوت الأول");
    let r;
    try { r = await (await fetch(`https://api.telegram.org/bot${token}/getUpdates`)).json(); }
    catch { throw new Error("تعذر الاتصال بتليجرام، اتأكد من النت"); }
    if (!r.ok) throw new Error("التوكن غير صحيح");
    const chat = r.result.map(u => u.message?.chat).filter(c => c?.type === "private").pop();
    if (!chat) throw new Error("افتح البوت بتاعك ودوس Start وبعدها جرّب تاني");
    f.tg_chat.value = chat.id;
    touchSettings();
   
  });
  $("#reviewList").onclick = e => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.w !== undefined) {
      if (!confirm("تمسح الطلب ده من قايمة الانتظار؟")) return;
      return run(b, async () => { await DB.deleteRequest(wanted[b.dataset.w]); await loadReviews(); });
    }
    if (!confirm("حذف التقييم؟")) return;
    run(b, async () => { await DB.deleteReview(b.closest(".order").dataset.id); await loadReviews(); });
  };
  $("#swatches").innerHTML = SWATCHES.map(c => `<button type="button" data-color="${c}" style="background:${c}" aria-label="${c}"></button>`).join("");
  $("#fromLogo").onclick = e => run(e.target, logoColors);
  $("#swatches").onclick = e => {
    const b = e.target.closest("button");
    if (!b) return;
    $("#settingsForm").elements.accent.value = b.dataset.color;
    markSwatch(); touchSettings();
  };
  $("#settingsForm").oninput = e => {
    if (e.target.type === "file") return;
    if (e.target.name === "accent2") e.target.dataset.unset = "";
    if (["accent", "accent2", "theme"].includes(e.target.name)) markSwatch();
    touchSettings();
  };
  $("#settingsForm").onsubmit = e => e.preventDefault();
  $("#copyLink").onclick = () => copyText(shopUrl(), "تم نسخ الرابط");
  buildSettingsMenu();
  $$(".tabs button").forEach(b => b.onclick = () => {
    $$(".tabs button").forEach(x => x.classList.toggle("active", x === b));
    $$("[data-section]").forEach(s => s.classList.toggle("hidden", s.dataset.section !== b.dataset.tab));
    updateBar();
    if (b.dataset.tab === "settings") openSet("");
    if (b.dataset.tab === "orders") ordersLoaded && Date.now() - lastFull < 300000 ? pollOrders() : loadOrders();
    if (b.dataset.tab === "report") loadReport();
    if (b.dataset.tab === "reviews") loadReviews();
  });

  const discardForm = () => !formDirty || confirm("المنتج المفتوح فيه تعديلات، تسيبها؟");
  $("#newProduct").onclick = () => { if (discardForm()) openForm(); };
  $("#cancel").onclick = () => { formDirty = false; $("#productForm").classList.add("hidden"); };
  $("#productForm").oninput = e => {
    formDirty = true;
    const t = e.target;
    if (t.dataset.variant !== undefined) variantValues[t.dataset.variant] = t.value;
    else if (["sizes", "colors", "perVariant"].includes(t.name)) renderVariants();
  };
  $("#adminSearch").oninput = render;
  $("#exportOrders").onclick = () => exportOrders();
  $("#stats").onclick = e => {
    const i = [...$("#stats").children].indexOf(e.target.closest("#stats > div"));
    if (i < 0) return;
    if (i === 2) { orderFilter = "new"; $('.tabs [data-tab="orders"]').click(); return renderOrders(); }
    if (i === 1 && !data.products.some(p => p.soldOut)) return toast("مفيش منتجات خلصانة");
    onlyOut = i === 1;
    $('.tabs [data-tab="products"]').click(); render();
    if (i === 1) toast("بتشوف اللي خلص بس. دوس «منتج» للكل");
  };
  $("#images").onchange = async e => {
    const input = e.target, target = images;
    formDirty = true;
    busyImages++;
    const added = await readImages(input.files, 1100, undefined, true);
    busyImages--;
    input.value = "";
    if (images !== target) return; // اتفتح منتج تاني وقت التحميل
    images.push(...added);
    previewImages();
  };
  $("#preview").onclick = e => {
    const b = e.target.closest("button");
    if (!b) return;
    const [src] = images.splice(Number(b.dataset.i), 1);
    formDirty = true;
    previewImages();
  };
  /* علامة «رئيسية»: الصورة المتعلّمة تبقى الأولى */
  $("#preview").onchange = e => {
    images.unshift(...images.splice(Number(e.target.dataset.i), 1));
    formDirty = true;
    previewImages();
  };
  $("#productForm").onsubmit = async e => {
    e.preventDefault();
    const f = e.target.elements;
    if (busyImages) return toast("استنى ثانية، الصور لسه بتتحمل");
    const price = toNumber(f.price.value), oldPrice = f.oldPrice.value.trim() ? toNumber(f.oldPrice.value) : 0;
    let stock = f.stock.value.trim() ? toNumber(f.stock.value) : "";
    const variants = {};
    if (f.perVariant.checked) {
      const sizes = split(f.sizes.value), colors = split(f.colors.value);
      if (!sizes.length && !colors.length) return toast("اكتب المقاسات أو الألوان الأول");
      for (const k of variantKeys(sizes, colors)) {
        const raw = String(variantValues[k] ?? "").trim(), n = raw ? toNumber(raw) : 0;
        if (!Number.isInteger(n)) return toast("كل الكميات لازم تكون أرقام صحيحة");
        variants[k] = n;
      }
      stock = Object.values(variants).reduce((a, n) => a + n, 0);
    }
    if (!(price > 0)) return toast("اكتب سعر صحيح أكبر من صفر");
    if (Number.isNaN(oldPrice)) return toast("السعر قبل الخصم لازم يكون رقم");
    if (stock !== "" && !Number.isInteger(stock)) return toast("الكمية لازم تكون رقم صحيح");
    const p = {
      id: editId || "p" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7), name: f.name.value.trim(), category: f.category.value, subcategory: f.subcategory.value,
      price, oldPrice, stock,
      sizes: split(f.sizes.value), colors: split(f.colors.value), variants, description: f.description.value.trim(), sizeChart: f.sizeChart.value.trim(),
      base: editBase, images: [...images], isNew: f.isNew.checked, soldOut: stock !== "" && stock <= 0, hidden: f.hidden.checked
    };
    if (!p.name) return toast("اكتب اسم المنتج");
    if (p.oldPrice && p.oldPrice <= p.price) return toast("السعر قبل الخصم لازم يكون أكبر من السعر");
    editId = p.id; /* لو النت قطع وجرّب تاني مايتعملش منتج مكرر */
    if (await apply(e.submitter, () => DB.saveProduct({ ...p }).then(saved => remote() ? () => putProduct(saved) : null).catch(async err => { if (err.current) await refreshStock(err.current); throw err; }), "تم الحفظ ✅")) {
      formDirty = false;
      $("#productForm").classList.add("hidden");
    }
  };
  $("#list").onclick = e => {
    const b = e.target.closest("button");
    if (!b) return;
    const id = b.closest(".item").dataset.id, p = data.products.find(x => x.id === id);
    if (b.dataset.act === "edit") return discardForm() && openForm(p);
    if (b.dataset.act === "copy") {
      if (!discardForm()) return;
      openForm({ ...p, name: `${p.name} (نسخة)`.slice(0, 120) });
      /* منتج جديد: من غير الصور، علشان حذف واحد ما يمسحش صور التاني */
      editId = ""; editBase = null; images = []; previewImages();
      formDirty = true;
      $("#formTitle").textContent = "نسخة من منتج";
      return;
    }
    /* base: علشان الكمية اللي اتباعت من ساعة فتح اللوحة ما ترجعش تاني */
    if (b.dataset.act === "hide") return apply(b, async () => { const saved = await DB.saveProduct({ ...p, hidden: !p.hidden, base: { stock: p.stock, soldOut: p.soldOut, variants: { ...p.variants } } }); if (remote()) return () => putProduct(saved); });
    if (b.dataset.act === "link") {
      /* صفحة المنتج الثابتة (ليها صورة في واتساب) لو اتعملت، وإلا الرابط العادي */
      const slug = (new URLSearchParams(location.search).get("shop") || "").toLowerCase();
      const page = new URL(`s/${slug}/${p.id}.html`, location.href).href;
      return fetch(page, { method: "HEAD" }).then(r => r.ok ? page : null, () => null)
        .then(url => copyText(url || shopUrl() + "#p=" + p.id, "تم نسخ رابط المنتج"));
    }
    if (!confirm(`حذف «${p.name}» نهائيًا؟`)) return;
    apply(b, async () => { await DB.deleteProduct(p); if (remote()) return () => { data.products = data.products.filter(x => x.id !== p.id); }; });
  };

  $("#refreshOrders").onclick = e => loadOrders(e.target);
  let searchTimer;
  $("#orderSearch").oninput = () => {
    shownOrders = 50; renderOrders();
    clearTimeout(searchTimer);
    if ($("#orderSearch").value.trim() && !loadedAll) searchTimer = setTimeout(() => loadOrders(), 400);
  };
  $("#orderFilters").onclick = e => {
    const b = e.target.closest("button");
    if (b) { orderFilter = b.dataset.status; shownOrders = 50; renderOrders(); }
  };
  /* فحص متدرّج: كل دقيقتين، ولو مفيش جديد يوصل لـ 8 دقايق. ويقف والصفحة مخفية */
  let wait = 120000, lastPoll = Date.now(), timer;
  const tick = async () => {
    clearTimeout(timer);
    if (!document.hidden) { lastPoll = Date.now(); wait = await pollOrders() ? 120000 : Math.min(wait * 2, 480000); }
    timer = setTimeout(tick, wait);
  };
  timer = setTimeout(tick, wait);
  document.addEventListener("visibilitychange", () => { if (!document.hidden && Date.now() - lastPoll > 60000) { wait = 120000; tick(); } });
  const save = (parts, name) => {
    const url = URL.createObjectURL(new Blob(parts, { type: "application/json" }));
    Object.assign(document.createElement("a"), { href: url, download: `${name}-${new Date().toISOString().slice(0, 10)}.json` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const needDb = () => { if (!DB.backup) throw Error("النسخة الاحتياطية محتاجة قاعدة البيانات"); };
  $("#backupBtn").onclick = e => run(e.target, async () => {
    needDb();
    save([JSON.stringify(await DB.backup())], "backup");
    try { localStorage.setItem(BACKUP_KEY(), Date.now()); } catch {}
  });
  $("#imagesBtn").onclick = e => run(e.target, async () => {
    needDb();
    const names = await DB.imageNames();
    if (!names.length) return toast("مفيش صور تتحفظ");
    if (!confirm(`هيتم تنزيل ${num(names.length)} ملف صورة (بيستهلك من باقة التحميل). تكمّل؟`)) return;
    const parts = ["{"];
    let failed = 0;
    for (const name of names) {
      try {
        const blob = await DB.getImage(name);
        const data = await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(blob); });
        parts.push(`${parts.length > 1 ? "," : ""}${JSON.stringify(name)}:${JSON.stringify(data)}`);
      } catch { failed++; }
    }
    if (parts.length === 1) throw Error("تعذر تنزيل الصور");
    save([...parts, "}"], "images");
    toast(failed ? `اتحفظت النسخة، وفيه ${num(failed)} صورة تعذر تنزيلها` : "اتحفظت نسخة الصور ✅");
  });
  $("#imagesFile").onchange = e => run($("#imagesRestoreBtn"), async () => {
    needDb();
    const file = e.target.files[0];
    e.target.value = "";
    if (!file) return;
    const files = {};
    for (const [name, data] of Object.entries(JSON.parse(await file.text())))
      if (/^data:image\/(jpeg|png|webp);base64,/.test(data)) files[name] = await (await fetch(data)).blob();
    const r = await DB.restoreImages(files);
    data = await DB.load(true); render(); fillSettings();
    toast(`اترفع ${num(r.done)} ملف${r.failed ? `، وتعذر ${num(r.failed)}` : ""}`);
  });
  $("#imagesRestoreBtn").onclick = () => $("#imagesFile").click();
  $("#orders").addEventListener("click", e => {
    const b = e.target.closest("[data-next]");
    if (!b) return;
    b.disabled = true;
    const select = b.closest(".order").querySelector("select");
    select.value = b.dataset.next;
    select.dispatchEvent(new Event("change", { bubbles: true }));
  });
  $("#orders").onchange = e => {
    const id = e.target.closest(".order").dataset.id;
    const select = e.target;
    if (select.value === "cancelled" && !confirm(CANCEL_ASK)) return renderOrders();
    run(select, async () => { await changeStatus(id, select.value);
    })
      .then(ok => { if (!ok) renderOrders(); });
  };
  $("#orders").onclick = e => {
    const b = e.target.closest("button");
    if (!b) return;
    if ("more" in b.dataset) { shownOrders += 50; return renderOrders(); }
    if ("older" in b.dataset) { closedLimit += CLOSED_PAGE; shownOrders += CLOSED_PAGE; return loadOrders(b); }
    if (b.dataset.act === "block" || b.dataset.unblock) {
      const mobile = b.dataset.unblock || orders.find(o => o.id === b.closest(".order").dataset.id).customer.mobile;
      const on = !blocked.includes(mobile);
      if (on && !confirm(`تحظر الرقم ${mobile}؟ مش هيقدر يطلب تاني.`)) return;
      return run(b, async () => { await DB.setBlocked(mobile, on); if (blocked) blocked = on ? [...blocked, mobile] : blocked.filter(x => x !== mobile); renderOrders(); toast(on ? "اتحظر الرقم" : "اتفك الحظر"); });
    }
    if (b.dataset.act === "print") return printInvoice(orders.find(o => o.id === b.closest(".order").dataset.id));
    if (b.dataset.act === "cancel") {
      if (!confirm(CANCEL_ASK)) return;
      const orderId = b.closest(".order").dataset.id;
      return run(b, async () => { await changeStatus(orderId, "cancelled"); toast("اتلغى الطلب"); });
    }
    if (b.dataset.act === "refuse") {
      if (!confirm("الزبون رفض الاستلام؟ الطلب هيتلغى والكمية هترجع للمخزون.")) return;
      const orderId = b.closest(".order").dataset.id;
      return run(b, async () => { await changeStatus(orderId, "cancelled"); toast("اتسجل إنه رفض الاستلام"); });
    }
    if (b.dataset.act !== "delete") return;
    const id = b.closest(".order").dataset.id;
    const order = orders.find(o => o.id === id);
    let back = order?.stockHeld && ["new", "confirmed"].includes(order.status);
    const note = [order?.status === "done" ? "مبيعاته هتفضل في التقارير." : "", back ? "الكمية هترجع للمخزون." : ""].filter(Boolean).join(" ");
    if (!confirm(`تمسح الطلب رقم ${order?.no || ""}؟ ${note}`)) return;
    const giveBack = order?.status === "shipped" && order.stockHeld && confirm("ترجع الكمية للمخزون؟\nموافق: ترجع. إلغاء: يتمسح من غير ما ترجع.");
  run(b, async () => { await DB.deleteOrder(id, giveBack); if (giveBack) back = true;
      if (!remote() || !order || order.status === "done") { if (back) data = await DB.load(true); return loadOrders(); }
      orders = orders.filter(o => o !== order); recount(order);
      if (back) await syncStock([order]).catch(() => {});
      renderOrders(); render(); });
  };

  $$("[data-image]").forEach(input => input.onchange = async () => {
    const key = input.dataset.image;
    const [src] = await readImages(input.files, key === "logo" ? 300 : 1600, key === "logo" ? "image/png" : "image/webp");
    input.value = "";
    if (src) { pictures[key] = src; previewPictures(); touchSettings(); }
  });
  $$("[data-preview]").forEach(box => box.onclick = e => { if (e.target.closest("button")) { pictures[box.dataset.preview] = ""; previewPictures(); touchSettings(); } });
  if (await DB.isLoggedIn()) await enter();
  else show("auth");
}
const ready = () => document.documentElement.classList.remove("loading");
start().then(ready, e => { ready(); show("auth"); toast("تعذر الاتصال بقاعدة البيانات: " + e.message); });
