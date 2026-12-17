"use client";

async function readyWorker() {
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) return null;
  try {
    return (await navigator.serviceWorker.ready.catch(() => null)) || null;
  } catch {
    return null;
  }
}

async function applyNavigatorBadge(count: number) {
  const next = Math.max(0, Math.min(99, Math.floor(count)));
  if (next > 0) {
    if (navigator.setAppBadge) await navigator.setAppBadge(next);
    return;
  }
  if (navigator.clearAppBadge) await navigator.clearAppBadge();
}

/** Alinea la burbuja del icono con avisos + correo pendientes. */
export async function syncAppBadge(count?: number) {
  if (typeof window === "undefined") return;
  try {
    let next = count;
    if (typeof next !== "number") {
      const res = await fetch("/api/admin/push/badge", { cache: "no-store" });
      if (!res.ok) return;
      const json = (await res.json()) as { count?: number };
      next = Number(json.count) || 0;
    }
    next = Math.max(0, Math.min(99, Math.floor(next)));
    await applyNavigatorBadge(next);
    const reg = await readyWorker();
    reg?.active?.postMessage({ type: "sync-app-badge", count: next });
  } catch {
    /* el badge no está en todos los navegadores */
  }
}

/** Al abrir la app: limpia bandeja del sistema y resincroniza con el servidor. */
export async function reconcileAppBadgeOnForeground() {
  if (typeof window === "undefined") return;
  try {
    const reg = await readyWorker();
    reg?.active?.postMessage({ type: "app-visible" });
    try {
      const notes = reg ? await reg.getNotifications() : [];
      await Promise.all(notes.map((note) => note.close()));
    } catch {
      /* ignore */
    }
    await syncAppBadge();
  } catch {
    /* ignore */
  }
}

export async function clearAppBadge() {
  if (typeof window === "undefined") return;
  try {
    if (navigator.clearAppBadge) await navigator.clearAppBadge();
    const reg = await readyWorker();
    reg?.active?.postMessage({ type: "clear-app-badge" });
  } catch {
    /* ignore */
  }
}
