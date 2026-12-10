"use client";

import { syncAppBadge } from "@/lib/portal/app-badge";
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

    void refresh();
    const onVisible = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    window.addEventListener("focus", refresh);
    window.addEventListener("visibilitychange", onVisible);
    window.addEventListener("mm-mail", refresh);
    window.addEventListener("mm-unseen", refresh);
    const timer = window.setInterval(() => void refresh(), 120_000);

    return () => {
      dead = true;
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("mm-mail", refresh);
      window.removeEventListener("mm-unseen", refresh);
    };
  }, []);

  return null;
}
