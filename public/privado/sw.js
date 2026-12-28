/* Many Makeups Estudio — service worker (acceso directo + push + burbuja). */
self.addEventListener("install", (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      await self.clients.claim();
      await refreshBadge();
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  // No interceptar API ni POST/PUT/… (formularios del estudio); si no, Firefox puede acabar en 405.
  if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/privado/api/") || event.request.method !== "GET") {
    return;
  }
  event.respondWith(
    fetch(event.request).catch(() =>
      caches.match(event.request).then((hit) => hit || Response.error()),
    ),
  );
});

function badgeApis() {
  const setBadge =
    self.registration.setAppBadge?.bind(self.registration) ||
    self.navigator?.setAppBadge?.bind(self.navigator) ||
    null;
  const clearBadge =
    self.registration.clearAppBadge?.bind(self.registration) ||
    self.navigator?.clearAppBadge?.bind(self.navigator) ||
    null;
  return { setBadge, clearBadge };
}

/** Solo número > 0 o limpiar. Nunca setAppBadge() sin args (deja marca pegada). */
async function applyBadge(count) {
  try {
    const { setBadge, clearBadge } = badgeApis();
    if (typeof count === "number" && count > 0 && setBadge) {
      await setBadge(Math.min(99, Math.floor(count)));
      return;
    }
    if (clearBadge) await clearBadge();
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
      // No inventar marca indefinida si falla la sesión/red.
      return;
    }
    const json = await res.json();
    await applyBadge(Number(json.count) || 0);
  } catch {
    /* dejar el valor anterior; no setAppBadge() a ciegas */
  }
}

async function dismissTrayNotifications() {
  try {
    const list = await self.registration.getNotifications({ includeTriggered: true });
    await Promise.all((list || []).map((note) => note.close()));
  } catch {
    try {
      const list = await self.registration.getNotifications();
      await Promise.all((list || []).map((note) => note.close()));
    } catch {
      /* ignore */
    }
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
    (async () => {
      await dismissTrayNotifications();
      await refreshBadge();
      const clients = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const client of clients) {
        if ("focus" in client && client.url.startsWith(self.location.origin)) {
          client.navigate?.(href);
          return client.focus();
        }
      }
      if (self.clients.openWindow) return self.clients.openWindow(href);
      return undefined;
    })(),
  );
});

self.addEventListener("notificationclose", (event) => {
  event.waitUntil(refreshBadge());
});

self.addEventListener("message", (event) => {
  const type = event.data && event.data.type;
  if (type === "sync-app-badge") {
    const hint = typeof event.data.count === "number" ? event.data.count : undefined;
    event.waitUntil(refreshBadge(hint));
  } else if (type === "app-visible") {
    event.waitUntil(
      (async () => {
        await dismissTrayNotifications();
        await refreshBadge();
      })(),
    );
  } else if (type === "clear-app-badge") {
    event.waitUntil(applyBadge(0));
  }
});
