/* إشعارات الطلبات الجديدة */
self.addEventListener("push", e => {
  const d = e.data ? e.data.json() : {};
  e.waitUntil(self.registration.showNotification(d.title || "طلب جديد", { body: d.body, data: d.shop, dir: "rtl", lang: "ar", vibrate: [200, 100, 200] }));
});
self.addEventListener("notificationclick", e => {
  e.notification.close();
  e.waitUntil(clients.openWindow("admin.html" + (e.notification.data ? "?shop=" + encodeURIComponent(e.notification.data) : self.location.search)));
});
