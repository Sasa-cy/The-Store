"use strict";
document.getElementById("pushOn").onclick = async () => {
  try {
    if (!("serviceWorker" in navigator && "PushManager" in window)) throw new Error("المتصفح مش بيدعم الإشعارات. على الآيفون ضيف اللوحة للشاشة الرئيسية الأول");
    if (!DB.savePush) throw new Error("لازم المتجر يكون متوصل بقاعدة البيانات");
    if (await Notification.requestPermission() !== "granted") throw new Error("اسمح بالإشعارات من إعدادات المتصفح");
    await navigator.serviceWorker.register("sw.js" + location.search);
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: "BA6i16fOpF3zE7zYoWdYeSjv4YLlzQOB2kR13gFOHJKAHqnDy-6mhdfnRPolZObCh0fosvbV1pMNAoLGHheAAVs" });
    await DB.savePush(sub.toJSON());
    toast("الإشعارات اتفعّلت على الموبايل ده ✅");
  } catch (e) { toast(e.message); }
};
