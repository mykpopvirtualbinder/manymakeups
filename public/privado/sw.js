/* Many Makeups Estudio — service worker (acceso directo + push + burbuja). */
self.addEventListener("install", (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("fetch", (event) => {
  event.respondWith(
    fetch(event.request).catch(() =>
      caches.match(event.request).then((hit) => hit || Response.error()),
    ),
  );
});

async function applyBadge(count) {
  try {
    if (typeof count === "number" && count > 0 && self.registration.setAppBadge) {
      await self.registration.setAppBadge(Math.min(99, Math.floor(count)));
      return;
    }
    if (typeof count === "number" && count <= 0 && self.registration.clearAppBadge) {
      await self.registration.clearAppBadge();
      return;
    }
    if (self.registration.setAppBadge) await self.registration.setAppBadge();
  } catch {
    /* ignore */
  }
}

async function refreshBadge(hint) {
  if (typeof hint === "number") {
    await applyBadge(hint);
    return;
  }
  try {
    const res = await fetch("/api/admin/push/badge", { credentials: "include", cache: "no-store" });
    if (!res.ok) {
      await applyBadge();
      return;
    }
    const json = await res.json();
    await applyBadge(Number(json.count) || 0);
  } catch {
    await applyBadge();
  }
}

self.addEventListener("push", (event) => {
  let data = {
    title: "Many Makeups Estudio",
    body: "Tienes un aviso nuevo",
    url: "/privado/avisos",
    tag: "mm-estudio",
    count: undefined,
  };
  try {
    if (event.data) {
      const parsed = event.data.json();
      data = { ...data, ...parsed };
    }
  } catch {
    try {
      const text = event.data && event.data.text();
      if (text) data.body = text;
    } catch {
      /* ignore */
    }
  }

  event.waitUntil(
    Promise.all([
      self.registration.showNotification(String(data.title || "Many Makeups Estudio"), {
        body: String(data.body || ""),
        icon: "/privado/icons/icon-192.png",
        badge: "/privado/icons/icon-192.png",
        tag: String(data.tag || "mm-estudio"),
        data: { url: String(data.url || "/privado/avisos") },
        renotify: true,
      }),
      refreshBadge(typeof data.count === "number" ? data.count : undefined),
    ]),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = String(event.notification.data?.url || "/privado/avisos");
  const href = new URL(target, self.location.origin).href;
  event.waitUntil(
    Promise.all([
      refreshBadge(),
      self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
        for (const client of clients) {
          if ("focus" in client && client.url.startsWith(self.location.origin)) {
            client.navigate?.(href);
            return client.focus();
          }
        }
        if (self.clients.openWindow) return self.clients.openWindow(href);
        return undefined;
      }),
    ]),
  );
});
