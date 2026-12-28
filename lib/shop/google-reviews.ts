import { isExemptProvince } from "./places";

/** ID de Merchant Center de Many Makeups. */
export const GOOGLE_MERCHANT_ID = 5940438614;

export function googleReviewsLang(locale: string) {
  if (locale === "en") return "en-GB";
  if (locale === "fr") return "fr";
  return "es";
}

function madridYmd(iso: string) {
  const date = new Date(iso);
  const source = Number.isNaN(date.getTime()) ? new Date() : date;
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Madrid",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(source);
}

function weekday(ymd: string) {
  const [year, month, day] = ymd.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

function nextYmd(ymd: string) {
  const [year, month, day] = ymd.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day + 1)).toISOString().slice(0, 10);
}

function addBusinessDays(start: string, days: number) {
  let current = start;
  let left = days;
  while (left > 0) {
    current = nextYmd(current);
    const day = weekday(current);
    if (day !== 0 && day !== 6) left -= 1;
  }
  return current;
}

/**
 * Fecha estimada para la encuesta de Google.
 * Usa el máximo publicado: preparación en días laborables y el plazo alto de Correos.
 */
export function estimatedDeliveryDate(order: {
  createdAt: string;
  shippedAt?: string;
  address: { province: string };
}) {
  const remote = isExemptProvince(order.address.province);
  if (order.shippedAt) {
    return addBusinessDays(madridYmd(order.shippedAt), remote ? 10 : 4);
  }
  return addBusinessDays(madridYmd(order.createdAt), remote ? 12 : 6);
}
