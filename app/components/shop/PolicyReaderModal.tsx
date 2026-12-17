"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useI18n } from "@/lib/i18n/context";
import { returnsPolicy } from "@/lib/shop/policy-returns";
import { shippingPolicy } from "@/lib/shop/policy-shipping";
import { PolicyBody } from "./PolicyBody";
import { markPolicyRead, type PolicyKey } from "./policy-ack";
import { SaleTermsBody } from "./SaleTermsBody";

const STEPS: Array<{ key: PolicyKey; title: string }> = [
  { key: "sale", title: "Condiciones de venta" },
  { key: "shipping", title: "Envíos" },
  { key: "returns", title: "Devoluciones" },
];

export function PolicyReaderModal({
  open,
  startAt = 0,
  onClose,
}: {
  open: boolean;
  startAt?: number;
  onClose: () => void;
}) {
  const { locale } = useI18n();
  const titleId = useId();
  const bodyRef = useRef<HTMLDivElement>(null);
  const [step, setStep] = useState(0);
  const last = step >= STEPS.length - 1;
  const current = STEPS[step];

  useEffect(() => {
    if (!open) return;
    setStep(Math.min(STEPS.length - 1, Math.max(0, startAt)));
  }, [open, startAt]);

  useEffect(() => {
    if (!open) return;
    bodyRef.current?.scrollTo({ top: 0 });
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener("keydown", onKey);
    };
  }, [open, step, onClose]);

  if (!open || !current) return null;

  let body: ReactNode = null;
  if (current.key === "sale") body = <SaleTermsBody />;
  else if (current.key === "shipping") body = <PolicyBody doc={shippingPolicy(locale)} locale={locale} />;
  else body = <PolicyBody doc={returnsPolicy(locale)} locale={locale} />;

  function advance() {
    markPolicyRead(current.key);
    if (last) {
      onClose();
      return;
    }
    setStep((value) => value + 1);
  }

  return (
    <div className="fixed inset-0 z-[90] flex items-end justify-center bg-ink/40 p-3 sm:items-center sm:p-6" role="presentation">
      <button type="button" className="absolute inset-0 cursor-default" aria-label="Cerrar" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="relative flex max-h-[min(92dvh,52rem)] w-full max-w-2xl flex-col border border-ink/10 bg-porcelain text-ink shadow-[0_24px_60px_rgba(26,22,19,0.18)]"
      >
        <header className="flex items-start justify-between gap-4 border-b border-ink/10 px-5 py-4">
          <div>
            <p className="text-[0.62rem] uppercase tracking-[0.18em] text-gilt">
              Documento {step + 1} de {STEPS.length}
            </p>
            <h2 id={titleId} className="mt-2 font-serif text-2xl leading-tight md:text-3xl">
              {current.title}
            </h2>
          </div>
          <button
            type="button"
            className="inline-flex size-8 shrink-0 items-center justify-center text-lg leading-none text-ash hover:text-ink"
            aria-label="Cerrar"
            onClick={onClose}
          >
            ×
          </button>
        </header>
        <div ref={bodyRef} className="legal-doc min-h-0 flex-1 overflow-y-auto px-5 py-5 text-sm leading-relaxed text-ash [&_h2]:mt-6 [&_h2]:font-serif [&_h2]:text-xl [&_h2]:text-ink [&_h2]:first:mt-0 [&_li]:mt-1 [&_p]:mt-3 [&_ul]:mt-3 [&_ul]:list-disc [&_ul]:pl-5">
          {body}
        </div>
        <footer className="flex items-center justify-between gap-3 border-t border-ink/10 px-5 py-4">
          <p className="text-[0.68rem] uppercase tracking-[0.14em] text-ash">
            {STEPS.map((item, index) => (
              <span key={item.key} className={index === step ? "text-ink" : ""}>
                {index > 0 ? " · " : ""}
                {item.title}
              </span>
            ))}
          </p>
          <button type="button" className="btn-atelier-solid btn-atelier shrink-0" onClick={advance}>
            {last ? "Finalizar" : "Siguiente"}
          </button>
        </footer>
      </div>
    </div>
  );
}
