"use strict";
document.getElementById("pushOn").onclick = async () => {
  try {
    if (!("serviceWorker" in navigator && "PushManager" in window)) throw new Error("المتصفح مش بيدعم الإشعارات. على الآيفون ضيف اللوحة للشاشة الرئيسية الأول");
    if (!DB.savePush) throw new Error("لازم المتجر يكون متوصل بقاعدة البيانات");
    if (await Notification.requestPermission() !== "granted") throw new Error("اسمح بالإشعارات من إعدادات المتصفح");
    await navigator.serviceWorker.register("sw.js" + location.search);
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: "BHXqR0KYp0VL82eZzEC_FmMDHgnlrARE7Hchxr84bGC2yRjj76d9OgAX4uqJn1RW2wOcFD1S6_qzCtFmA65P7jY" });
    await DB.savePush(sub.toJSON());
    toast("الإشعارات اتفعّلت على الموبايل ده ✅");
  } catch (e) { toast(e.message); }
};
