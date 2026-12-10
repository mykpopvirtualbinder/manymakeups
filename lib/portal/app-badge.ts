"use client";

export async function syncAppBadge(count?: number) {
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;
  try {
    let next = count;
    if (typeof next !== "number") {
      const res = await fetch("/api/admin/push/badge", { cache: "no-store" });
      if (!res.ok) return;
      const json = (await res.json()) as { count?: number };
      next = Number(json.count) || 0;
    }
    next = Math.max(0, Math.min(99, Math.floor(next)));
    if (navigator.setAppBadge) {
      if (next > 0) await navigator.setAppBadge(next);
      else if (navigator.clearAppBadge) await navigator.clearAppBadge();
    }
  } catch {
    /* el badge no está en todos los navegadores */
  }
}

export async function clearAppBadge() {
  if (typeof window === "undefined") return;
  try {
    if (navigator.clearAppBadge) await navigator.clearAppBadge();
  } catch {
    /* ignore */
  }
}
