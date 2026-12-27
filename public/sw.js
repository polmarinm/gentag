/* Only for reminders: it keeps nothing and touches no request. */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

self.addEventListener("push", (e) => {
  let said = {};
  try {
    said = e.data.json();
  } catch {}
  // A phone takes the permission away from whoever wakes it up and shows nothing.
  e.waitUntil(self.registration.showNotification(said.title || "Gentag", {
    body: said.body || "",
    icon: "/icon-192.png",
    badge: "/badge.png",
    tag: "gentag-today",
    data: { url: said.url || "/" },
  }));
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = new URL(e.notification.data?.url || "/", self.location.origin).href;
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((open) => {
    const mine = open.find((c) => new URL(c.url).origin === self.location.origin);
    // If it is already open, whatever you were doing stays as it was.
    return mine ? mine.focus() : self.clients.openWindow(url);
  }));
});
