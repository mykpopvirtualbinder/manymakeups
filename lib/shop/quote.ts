/** Envío gratis en pedidos de productos superiores a 100 €. Por debajo, 2,90 €. */
export const FREE_SHIPPING_OVER_CENTS = 10_000;
export const SHIPPING_CENTS = 290;
const IVA = 1.21;

export const EXEMPT_INVOICE_NOTE =
  "Operación exenta de IVA en virtud del artículo 21 de la Ley 37/1992, del Impuesto sobre el Valor Añadido";

export const EXEMPT_CHECKOUT_NOTE =
  "Los envíos a Canarias, Ceuta o Melilla se facturan sin IVA, pero los posibles impuestos locales (IGIC/IPSI) y gastos aduaneros correrán a cargo del comprador en el momento de la entrega";

/** Recargo de pasarela sobre el total (Klarna, Sequra, Revolut Pay, PayPal). */
export const ALT_PAYMENT_FEE_RATE = 0.06;

export const FEE_PAYMENT_METHODS = new Set([
  "klarna",
  "sequra",
  "revolut_pay",
  "paypal",
]);

export type Quote = {
  exempt: boolean;
  goodsGrossCents: number;
  goodsChargeCents: number;
  shippingGrossCents: number;
  shippingChargeCents: number;
  ivaCents: number;
  totalCents: number;
  freeShipping: boolean;
  /** Recargo de pasarela (Klarna, Sequra, Revolut Pay, PayPal). */
  paymentFeeCents?: number;
  paymentMethod?: string;
};

export function isFeePaymentMethod(method?: string | null) {
  return Boolean(method && FEE_PAYMENT_METHODS.has(method));
}

export const PAYMENT_CHANGE_OPTIONS = [
  { id: "card", label: "Tarjeta" },
  { id: "klarna", label: "Klarna" },
  { id: "sequra", label: "Sequra" },
  { id: "paypal", label: "PayPal" },
  { id: "revolut_pay", label: "Revolut Pay" },
  { id: "bizum", label: "Bizum" },
] as const;

export type PaymentChangeMethod = (typeof PAYMENT_CHANGE_OPTIONS)[number]["id"];

export function isPaymentChangeMethod(value: string): value is PaymentChangeMethod {
  return PAYMENT_CHANGE_OPTIONS.some((item) => item.id === value);
}

export function paymentMethodLabel(method?: string | null) {
  const found = PAYMENT_CHANGE_OPTIONS.find((item) => item.id === method);
  if (found) return found.label;
  if (!method) return "Tarjeta / pasarela";
  return method;
}

export function paymentFeeCents(baseTotalCents: number, method?: string | null) {
  if (baseTotalCents <= 0 || !isFeePaymentMethod(method)) return 0;
  return Math.round(baseTotalCents * ALT_PAYMENT_FEE_RATE);
}

export function applyPaymentFee(quote: Quote, method?: string | null): Quote {
  const base = quote.goodsChargeCents + quote.shippingChargeCents;
  const fee = paymentFeeCents(base, method);
  return {
    ...quote,
    paymentFeeCents: fee,
    paymentMethod: method || "",
    totalCents: base + fee,
  };
}

/** Quita el 21 % de un precio con IVA incluido. */
export function baseFromGross(grossCents: number) {
  if (grossCents <= 0) return 0;
  return Math.round(grossCents / IVA);
}

export function quoteOrder(goodsGrossCents: number, exempt: boolean): Quote {
  const goodsChargeCents = exempt ? baseFromGross(goodsGrossCents) : goodsGrossCents;
  const freeShipping = goodsChargeCents > FREE_SHIPPING_OVER_CENTS;
  const shippingGrossCents = freeShipping ? 0 : SHIPPING_CENTS;
  const shippingChargeCents = exempt ? baseFromGross(shippingGrossCents) : shippingGrossCents;
  const ivaCents = exempt
    ? 0
    : goodsGrossCents -
      baseFromGross(goodsGrossCents) +
      (shippingGrossCents - baseFromGross(shippingGrossCents));
  return {
    exempt,
    goodsGrossCents,
    goodsChargeCents,
    shippingGrossCents,
    shippingChargeCents,
    ivaCents,
    totalCents: goodsChargeCents + shippingChargeCents,
    freeShipping,
  };
}

export function formatMoney(cents: number) {
  return new Intl.NumberFormat("es-ES", { style: "currency", currency: "EUR" }).format(cents / 100);
}

export function formatAmount(cents: number) {
  return new Intl.NumberFormat("es-ES", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    .format(cents / 100)
    .replace(/\u202f|\u00a0/g, " ");
}
