"use client";

import { useEffect, useRef, useState } from "react";
import { useI18n } from "@/lib/i18n/context";
import type { Locale } from "@/lib/i18n/config";
import { localePath } from "@/lib/i18n/path";
import { getProduct, productSummary, productTitle } from "@/lib/shop/catalog";
import { colorSample, getColor } from "@/lib/shop/colors";
import { formatMoney, quoteOrder } from "@/lib/shop/quote";
import { readCart, writeCart, type CartLine } from "./cart-store";

const copy: Record<
  Locale,
  { empty: string; continue: string; keep: string; total: string; shipping: string; free: string; close: string; qty: string; remove: string }
> = {
  es: {
    empty: "La cesta está vacía.",
    continue: "Continuar",
    keep: "Seguir comprando",
    total: "Total",
    shipping: "Envío",
    free: "Envío gratis",
    close: "Cerrar la cesta",
    qty: "Cant.",
    remove: "Quitar",
  },
  en: {
    empty: "Your basket is empty.",
    continue: "Continue",
    keep: "Continue shopping",
    total: "Total",
    shipping: "Delivery",
    free: "Free delivery",
    close: "Close basket",
    qty: "Qty",
    remove: "Remove",
  },
  fr: {
    empty: "Le panier est vide.",
    continue: "Continuer",
    keep: "Continuer les achats",
    total: "Total",
    shipping: "Livraison",
    free: "Livraison offerte",
    close: "Fermer le panier",
    qty: "Qté",
    remove: "Retirer",
  },
};

function finePointer() {
  return window.matchMedia("(hover: hover) and (pointer: fine)").matches;
}

export function CartLink({ label }: { label: string }) {
  const { locale } = useI18n();
  const labels = copy[locale];
  const [lines, setLines] = useState<CartLine[]>([]);
  const [open, setOpen] = useState(false);
  const pinned = useRef(false);

  useEffect(() => {
    const sync = () => setLines(readCart());
    const reveal = () => {
      pinned.current = true;
      sync();
      setOpen(true);
    };
    sync();
    window.addEventListener("mm-cart", sync);
    window.addEventListener("mm-cart-open", reveal);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener("mm-cart", sync);
      window.removeEventListener("mm-cart-open", reveal);
      window.removeEventListener("storage", sync);
    };
  }, []);

  function update(next: CartLine[]) {
    setLines(next);
    writeCart(next);
  }

  const detailed = lines.flatMap((line) => {
    const product = getProduct(line.productId);
    const color = getColor(line.color);
    if (!product || !color) return [];
    return [{ ...line, product, color }];
  });
  const count = detailed.reduce((sum, line) => sum + line.qty, 0);
  const goods = detailed.reduce((sum, line) => sum + line.product.priceCents * line.qty, 0);
  const quote = quoteOrder(goods, false);
  const cartHref = localePath(locale, "/tienda/carrito");
  const checkoutHref = localePath(locale, "/tienda/pedido");
  const shopHref = localePath(locale, "/tienda");

  function close() {
    pinned.current = false;
    setOpen(false);
  }

  return (
    <div
      className="relative"
      onMouseEnter={() => {
        if (finePointer()) setOpen(true);
      }}
      onMouseLeave={() => {
        if (finePointer() && !pinned.current) setOpen(false);
      }}
    >
      {open && pinned.current ? (
        <button type="button" className="fixed inset-0 z-40 cursor-default" aria-label={labels.close} onClick={close} />
      ) : null}
      <a
        className="relative z-50 inline-flex size-10 items-center justify-center text-ink"
        href={cartHref}
        aria-label={count > 0 ? `${label}, ${count}` : label}
        aria-expanded={open}
        onClick={(event) => {
          if (finePointer()) return;
          event.preventDefault();
          pinned.current = true;
          setOpen((value) => !value);
        }}
      >
        <svg viewBox="0 0 24 24" className="size-[1.15rem]" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden>
          <path d="M6.5 8h11l-1 12h-9l-1-12z" />
          <path d="M9 8V7a3 3 0 0 1 6 0v1" />
        </svg>
        {count > 0 ? (
          <span className="absolute right-0.5 top-0.5 flex min-w-4 items-center justify-center rounded-full bg-ink px-1 text-[0.6rem] leading-4 text-porcelain">
            {count}
          </span>
        ) : null}
      </a>
      {open ? (
        <div className="absolute right-0 top-full z-50 pt-2">
          <div className="w-[min(22rem,calc(100vw-2rem))] border border-ink/10 bg-porcelain p-4 shadow-[0_16px_40px_rgba(26,22,19,0.08)]">
            {detailed.length === 0 ? (
              <p className="text-sm text-ash">{labels.empty}</p>
            ) : (
              <>
                <ul className="max-h-80 space-y-3 overflow-auto">
                  {detailed.map((line) => (
                    <li key={`${line.productId}-${line.color.code}`} className="flex gap-3">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={colorSample(line.color.code)} alt="" className="h-16 w-16 shrink-0 object-cover" />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="truncate font-serif text-lg leading-tight text-ink">{productTitle(line.product, locale)}</p>
                            <p className="truncate text-xs text-ash">{productSummary(line.product, locale)}</p>
                            <p className="mt-1 truncate text-xs text-ash">
                              {line.color.code} · {line.color.name}
                            </p>
                          </div>
                          <div className="flex shrink-0 flex-col items-end gap-1">
                            <button
                              type="button"
                              className="inline-flex size-5 items-center justify-center text-sm leading-none text-ash hover:text-ink"
                              aria-label={labels.remove}
                              onClick={() =>
                                update(lines.filter((item) => !(item.productId === line.productId && item.color === line.color.code)))
                              }
                            >
                              ×
                            </button>
                            <p className="text-sm text-ink">{formatMoney(line.product.priceCents * line.qty)}</p>
                          </div>
                        </div>
                        <label className="mt-1.5 inline-flex flex-col gap-0.5 text-[0.58rem] uppercase tracking-[0.12em] text-ash">
                          {labels.qty}
                          <input
                            className="field h-6 w-10 px-1 py-0 text-center text-xs normal-case tracking-normal"
                            type="number"
                            min={1}
                            max={5}
                            value={line.qty}
                            onChange={(event) => {
                              const qty = Math.min(5, Math.max(1, Number(event.target.value) || 1));
                              update(
                                lines.map((item) =>
                                  item.productId === line.productId && item.color === line.color.code ? { ...item, qty } : item,
                                ),
                              );
                            }}
                          />
                        </label>
                      </div>
                    </li>
                  ))}
                </ul>
                <div className="mt-3 flex items-baseline justify-between gap-4 border-t border-ink/10 pt-3">
                  <span>
                    <span className="block text-[0.68rem] uppercase tracking-[0.16em] text-ash">{labels.total}</span>
                    <span className="mt-1 block text-xs text-ash">
                      {quote.freeShipping ? labels.free : `${labels.shipping} ${formatMoney(quote.shippingChargeCents)}`}
                    </span>
                  </span>
                  <span className="font-serif text-2xl text-ink">{formatMoney(quote.totalCents)}</span>
                </div>
                <a className="btn-atelier-solid btn-atelier mt-4 w-full" href={checkoutHref}>
                  {labels.continue}
                </a>
                <a className="mt-3 block text-center text-[0.68rem] uppercase tracking-[0.16em] text-ash hover:text-ink" href={shopHref}>
                  {labels.keep}
                </a>
              </>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
