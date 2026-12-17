"use client";

import { reconcileAppBadgeOnForeground, syncAppBadge } from "@/lib/portal/app-badge";
import { useEffect } from "react";

/** Mantiene la burbuja del icono de la app alineada con avisos y correo pendientes. */
export function AppBadge() {
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (!window.location.pathname.startsWith("/privado")) return;

    let dead = false;

    async function refresh() {
      if (dead) return;
      await syncAppBadge();
    }

    async function onForeground() {
      if (dead) return;
      await reconcileAppBadgeOnForeground();
    }

    void onForeground();
    const onVisible = () => {
      if (document.visibilityState === "visible") void onForeground();
    };
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) void onForeground();
    };
    window.addEventListener("focus", onForeground);
    window.addEventListener("pageshow", onPageShow);
    window.addEventListener("visibilitychange", onVisible);
    window.addEventListener("mm-mail", refresh);
    window.addEventListener("mm-unseen", refresh);
    const timer = window.setInterval(() => void refresh(), 120_000);

    return () => {
      dead = true;
      window.clearInterval(timer);
      window.removeEventListener("focus", onForeground);
      window.removeEventListener("pageshow", onPageShow);
      window.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("mm-mail", refresh);
      window.removeEventListener("mm-unseen", refresh);
    };
  }, []);

  return null;
}
