"use strict";
document.getElementById("pushOn").onclick = async () => {
  try {
    if (!("serviceWorker" in navigator && "PushManager" in window)) throw new Error("المتصفح مش بيدعم الإشعارات. على الآيفون ضيف اللوحة للشاشة الرئيسية الأول");
    if (!DB.savePush) throw new Error("لازم المتجر يكون متوصل بقاعدة البيانات");
    if (await Notification.requestPermission() !== "granted") throw new Error("اسمح بالإشعارات من إعدادات المتصفح");
    await navigator.serviceWorker.register("sw.js" + location.search);
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: "BCGYs-EwIyBe7rsQngTp3Zza56aFBxvbwbEMblvS8mC7rTu5GM_2oXNVKYa8y5iLTOyZ7e53O8QHpI3rw-mzApY" });
    await DB.savePush(sub.toJSON());
    toast("الإشعارات اتفعّلت على الموبايل ده ✅");
  } catch (e) { toast(e.message); }
};
