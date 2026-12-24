// Network-only. Never put staff responses, tickets or receipts in Cache Storage.
self.addEventListener("fetch", (event) => {
  if (event.request.mode === "navigate")
    event.respondWith(
      fetch(event.request).catch(
        () =>
          new Response(
            '<meta name="viewport" content="width=device-width"><h2>Wht d Fork · Offline</h2>Reconnect and reload to check your shift.',
            {
              headers: {
                "Content-Type": "text/html;charset=utf-8",
                "Cache-Control": "no-store",
              },
            },
          ),
      ),
    );
});
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(
    (async () => {
      const [tab] = await clients.matchAll({ type: "window" });
      return tab ? tab.focus() : clients.openWindow("./index.html");
    })(),
  );
});
self.addEventListener("push", (event) => {
  if (event.data?.json()?.data?.kind !== "ticket") return;
  event.waitUntil(
    self.registration.showNotification("Wht d Fork · Check tickets", {
      tag: "ticket",
      icon: "../images/icon-192.png",
    }),
  );
});
