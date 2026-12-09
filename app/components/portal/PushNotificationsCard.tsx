"use client";

import { disableWebPush, enableWebPush, getPushSubscription, notificationPermission, testWebPush } from "@/lib/portal/push-client";
import { requestAddToHomeScreen } from "@/app/components/portal/AddToHomeScreen";
import { useEffect, useState } from "react";

function isStandalone() {
  if (typeof window === "undefined") return false;
  const mq = window.matchMedia?.("(display-mode: standalone)")?.matches;
  const ios = Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
  return Boolean(mq || ios);
}

function isIos() {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent || "";
  return /iPad|iPhone|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

export function PushNotificationsCard() {
  const [enabled, setEnabled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [standalone, setStandalone] = useState(false);
  const [ios, setIos] = useState(false);

  useEffect(() => {
    setStandalone(isStandalone());
    setIos(isIos());
    void getPushSubscription().then((sub) => setEnabled(Boolean(sub) && notificationPermission() === "granted"));
  }, []);

  async function toggle() {
    setBusy(true);
    setMsg("");
    try {
      if (enabled) {
        await disableWebPush();
        setEnabled(false);
        setMsg("Notificaciones desactivadas en este dispositivo.");
        return;
      }
      if (ios && !standalone) {
        requestAddToHomeScreen();
        setMsg("En el iPhone, añade primero el estudio a la pantalla de inicio.");
        return;
      }
      const res = await enableWebPush();
      if (!res.ok) {
        setMsg(
          res.error === "denied"
            ? "Has bloqueado las notificaciones en el navegador. Actívalas en Ajustes."
            : res.error === "unsupported"
              ? "Este navegador no admite notificaciones push."
              : res.error === "missing_vapid"
                ? "Faltan las claves de notificación en el servidor."
                : "No se han podido activar. Prueba otra vez.",
        );
        return;
      }
      setEnabled(true);
      const ping = await testWebPush();
      setMsg(ping.ok ? "Notificaciones activadas. Te hemos enviado una de prueba." : "Notificaciones activadas.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="rounded-sm border border-ink/10 bg-linen/60 px-4 py-4">
      <p className="font-serif text-lg text-ink">Notificaciones</p>
      <p className="mt-1 text-sm text-ash">
        Avisos de clientas y correo nuevo, aunque tengas la web cerrada. En el iPhone hace falta el acceso directo del estudio.
      </p>
      {msg ? <p className="mt-2 text-sm text-ink">{msg}</p> : null}
      <button
        type="button"
        disabled={busy}
        onClick={() => void toggle()}
        className="mt-3 rounded-full bg-ink px-4 py-2 text-sm text-porcelain disabled:opacity-40"
      >
        {busy ? "Un momento…" : enabled ? "Desactivar notificaciones" : "Activar notificaciones"}
      </button>
    </div>
  );
}
