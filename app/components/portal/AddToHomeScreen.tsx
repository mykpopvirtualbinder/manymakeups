"use client";

import { useEffect, useRef, useState } from "react";

const STORAGE_KEY = "mm:a2hs-dismissed";
const DISMISS_DAYS = 21;
const REQUEST_EVENT = "mm:request-a2hs";

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

declare global {
  interface Window {
    __mmDeferredInstall?: BeforeInstallPromptEvent | null;
    __mmPromptInstall?: () => Promise<boolean>;
  }
}

function isStandalone() {
  if (typeof window === "undefined") return true;
  const mq = window.matchMedia?.("(display-mode: standalone)")?.matches;
  const ios = Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
  return Boolean(mq || ios);
}

function isIosSafari() {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent || "";
  const iOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const webkit = /WebKit/i.test(ua);
  const notOther = !/CriOS|FxiOS|EdgiOS|OPiOS|DuckDuckGo/i.test(ua);
  return iOS && webkit && notOther;
}

function wasDismissedRecently() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return false;
    const at = Number(raw);
    if (!Number.isFinite(at)) return false;
    return Date.now() - at < DISMISS_DAYS * 24 * 60 * 60 * 1000;
  } catch {
    return false;
  }
}

function markDismissed() {
  try {
    localStorage.setItem(STORAGE_KEY, String(Date.now()));
  } catch {
    /* ignore */
  }
}

export function AddToHomeScreen() {
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null);
  const [showIos, setShowIos] = useState(false);
  const [visible, setVisible] = useState(false);
  const deferredRef = useRef<BeforeInstallPromptEvent | null>(null);

  const dismiss = () => {
    markDismissed();
    setVisible(false);
  };

  const runNativeInstall = async () => {
    const event = deferredRef.current || window.__mmDeferredInstall || null;
    if (!event) {
      if (isIosSafari()) {
        setShowIos(true);
        setVisible(true);
      }
      return false;
    }
    try {
      await event.prompt();
      const choice = await event.userChoice;
      deferredRef.current = null;
      window.__mmDeferredInstall = null;
      setDeferred(null);
      markDismissed();
      setVisible(false);
      return choice.outcome === "accepted";
    } catch {
      return false;
    }
  };

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (!window.location.pathname.startsWith("/privado")) return;

    if ("serviceWorker" in navigator) {
      void navigator.serviceWorker.register("/privado/sw.js", { scope: "/privado/" }).catch(() => {});
    }

    const onBeforeInstallPrompt = (event: Event) => {
      event.preventDefault();
      const bip = event as BeforeInstallPromptEvent;
      deferredRef.current = bip;
      window.__mmDeferredInstall = bip;
      setDeferred(bip);
      if (!isStandalone() && !wasDismissedRecently()) {
        setShowIos(false);
        setVisible(true);
      }
    };
    window.addEventListener("beforeinstallprompt", onBeforeInstallPrompt);

    const onInstalled = () => {
      deferredRef.current = null;
      window.__mmDeferredInstall = null;
      setDeferred(null);
      setVisible(false);
      markDismissed();
    };
    window.addEventListener("appinstalled", onInstalled);

    window.__mmPromptInstall = runNativeInstall;
    const onRequest = () => {
      void runNativeInstall().then((ok) => {
        if (!ok && isIosSafari()) {
          setShowIos(true);
          setVisible(true);
        }
      });
    };
    window.addEventListener(REQUEST_EVENT, onRequest);

    let timer = 0;
    if (!isStandalone() && isIosSafari() && !wasDismissedRecently()) {
      timer = window.setTimeout(() => {
        setShowIos(true);
        setVisible(true);
      }, 1600);
    }

    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("beforeinstallprompt", onBeforeInstallPrompt);
      window.removeEventListener("appinstalled", onInstalled);
      window.removeEventListener(REQUEST_EVENT, onRequest);
      if (window.__mmPromptInstall === runNativeInstall) delete window.__mmPromptInstall;
    };
  }, []);

  if (!visible || isStandalone()) return null;

  return (
    <div
      role="dialog"
      aria-label="Añadir a la pantalla de inicio"
      className="fixed inset-x-3 bottom-[calc(4.8rem+env(safe-area-inset-bottom))] z-[80] mx-auto max-w-md rounded-sm border border-ink/15 bg-porcelain p-4 text-ink shadow-[0_16px_40px_rgba(26,22,19,0.14)] md:bottom-4"
    >
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-sm border border-ink/10 bg-linen text-gilt" aria-hidden>
          <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
            <rect x="7" y="2" width="10" height="20" rx="2" />
            <path d="M11 18h2" />
          </svg>
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-serif text-lg leading-tight">Añadir a la pantalla de inicio</p>
          <p className="mt-1 text-sm text-ash">
            {showIos
              ? "En el iPhone o el iPad puedes dejar el estudio como una app."
              : deferred
                ? "Abre el estudio como una app: más rápido y a un toque."
                : "En el menú del navegador elige «Instalar app» o «Añadir a la pantalla de inicio»."}
          </p>
          {showIos ? (
            <p className="mt-2 flex items-center gap-2 text-sm text-ink">
              <svg viewBox="0 0 24 24" className="size-4 shrink-0 text-gilt" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M12 16V4" />
                <path d="m8 8 4-4 4 4" />
                <path d="M4 14v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4" />
              </svg>
              Toca Compartir → «Añadir a pantalla de inicio».
            </p>
          ) : null}
        </div>
        <button type="button" aria-label="Cerrar" onClick={dismiss} className="grid size-8 shrink-0 place-items-center rounded-full text-ash hover:bg-ink/5">
          <svg viewBox="0 0 24 24" className="size-[18px]" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden>
            <path d="M6 6l12 12M18 6 6 18" />
          </svg>
        </button>
      </div>
      <div className="mt-3 flex flex-wrap justify-end gap-2">
        <button type="button" onClick={dismiss} className="rounded-full border border-ink/15 px-3 py-1.5 text-sm text-ink hover:bg-ink/5">
          Ahora no
        </button>
        {deferred ? (
          <button type="button" onClick={() => void runNativeInstall()} className="rounded-full bg-ink px-3 py-1.5 text-sm text-porcelain">
            Instalar ahora
          </button>
        ) : showIos ? (
          <button type="button" onClick={dismiss} className="rounded-full bg-ink px-3 py-1.5 text-sm text-porcelain">
            Entendido
          </button>
        ) : null}
      </div>
    </div>
  );
}

export function requestAddToHomeScreen() {
  if (typeof window === "undefined") return;
  if (typeof window.__mmPromptInstall === "function") {
    void window.__mmPromptInstall();
    return;
  }
  window.dispatchEvent(new Event(REQUEST_EVENT));
}
