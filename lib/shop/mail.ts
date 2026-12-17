import { brandedClientEmail } from "@/lib/portal/mail-html";
import { MAIL_FONT } from "@/lib/portal/mail-text";
import { site } from "@/lib/site";
import { formatMoney } from "./quote";
import type { LineStock, Order } from "./types";

export const SHIPPED_SUBJECT = "Tu pedido en Many Makeups está confirmado.";

type LetterLine = { qty: number; name: string; color: string; stock?: LineStock; lineChargeCents?: number };

function lineLabel(stock: LineStock | undefined) {
  if (stock === "no") return "Sin stock, no se cobra";
  if (stock === "reserved") return "Reservado, se cobra cuando haya stock";
  return "Confirmado";
}

export const SHIP_CARRIERS = [
  "Correos",
  "Correos Express",
  "GLS",
  "InPost",
  "SEUR",
  "CTT",
  "UPS",
  "Otra",
] as const;

export function correosTrackingUrl(code: string) {
  return `https://www.correos.es/es/es/herramientas/localizador/envios/detalle?tracking-number=${encodeURIComponent(code.trim())}`;
}

export function resolveTrackingUrl(carrier: string, tracking: string, trackingUrl?: string) {
  const custom = (trackingUrl || "").trim();
  if (custom) return custom;
  if (carrier.trim().toLowerCase() === "correos" && tracking.trim()) return correosTrackingUrl(tracking);
  return "";
}

export function shipmentLetter(
  input: {
    firstName: string;
    number: string;
    totalCents: number;
    carrier: string;
    tracking: string;
    trackingUrl?: string;
    address?: string;
    lines: LetterLine[];
  },
  href: string,
) {
  const name = input.firstName.trim();
  const carrier = input.carrier.trim() || "Correos";
  const trackCode = input.tracking.trim();
  const trackHref = resolveTrackingUrl(carrier, trackCode, input.trackingUrl);
  const reservedCents = input.lines
    .filter((line) => line.stock === "reserved")
    .reduce((sum, line) => sum + (line.lineChargeCents || 0), 0);
  const rows = [
    ...input.lines.map((line) => ({
      icon: "service" as const,
      label: lineLabel(line.stock),
      value: `${line.qty} × ${line.name}. Color ${line.color}. ${formatMoney(line.lineChargeCents || 0)}`,
    })),
    { icon: "amount" as const, label: "Cobrado", value: formatMoney(input.totalCents) },
    ...(reservedCents > 0 ? [{ icon: "amount" as const, label: "Reservado", value: `${formatMoney(reservedCents)}. Se cobra cuando haya stock.` }] : []),
    ...(input.address ? [{ icon: "place" as const, label: "Dirección", value: input.address }] : []),
  ];
  const tracking = trackHref
    ? {
        text: `Se ha enviado a través de ${carrier}. Código de seguimiento:`,
        link: { href: trackHref, label: trackCode || "Seguir envío" },
      }
    : { text: `Se ha enviado a través de ${carrier}. Código de seguimiento: ${trackCode}` };
  return brandedClientEmail({
    blocks: [
      { text: `Hola ${name},` },
      { text: `Sólo te escribimos para confirmarte que tu pedido ${input.number} ya se ha completado y está de camino a tu dirección.` },
      { details: { title: "Detalles del pedido", rows } },
      tracking,
      ...(trackHref ? [{ href: trackHref, label: "Seguir el envío" }] : []),
      {
        text: "Recuerda que, si cuando llegue tu pedido quieres hacer cualquier reclamación, vamos a pedirte un vídeo de unboxing completo, sin cortes y abriendo el paquete desde cero.",
        quote: true,
      },
    ],
    signoff: ["Muchas gracias por tu pedido."],
    footer: { href, label: "Ver tu pedido" },
    fontFamily: `font-family:${MAIL_FONT};`,
    fontFace: "Outfit, Avenir Next, Century Gothic, Trebuchet MS, sans-serif",
  });
}

function lineNote(stock: Order["lines"][number]["stock"]) {
  if (stock === "no") return " (sin stock, no se cobra)";
  if (stock === "reserved") return " (reservado, se cobra cuando haya stock)";
  return "";
}

function lines(order: Order) {
  return order.lines
    .map((line) => `- ${line.qty} x ${line.name}, color ${line.color}${lineNote(line.stock)}`)
    .join("\n");
}

function reservedNote(order: Order) {
  const reserved = order.lines.filter((line) => line.stock === "reserved");
  if (!reserved.length) return "";
  const amount = formatMoney(reserved.reduce((sum, line) => sum + line.lineChargeCents, 0));
  return `\n\nQueda reservado ${amount}, sin cobrar todavía. Ese importe se cobra cuando haya stock.`;
}

export async function sendShopMail(to: string, subject: string, text: string, html?: string) {
  const key = (process.env.RESEND_API_KEY || "").trim();
  if (!key) {
    console.error("[shop-mail] falta RESEND_API_KEY", { to, subject });
    return false;
  }
  const from = process.env.MAIL_FROM || `Many Makeups <${site.email}>`;
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: [to],
        reply_to: site.email,
        subject,
        text,
        ...(html ? { html } : {}),
      }),
    });
    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      console.error("[shop-mail] Resend rechazó el envío", {
        status: response.status,
        to,
        subject,
        detail: detail.slice(0, 300),
      });
      return false;
    }
    return true;
  } catch (err) {
    console.error("[shop-mail] error de red", { to, subject, err });
    return false;
  }
}

export async function mailOrder(order: Order, kind: "authorized" | "confirmed" | "cancelled" | "shipped" | "refunded", origin: string) {
  const href = `${origin}/tienda/pedido/${order.id}`;
  const studio = `${origin}/privado/tienda/${order.id}`;
  const total = formatMoney(order.totalCents);
  const who = `${order.firstName} ${order.lastName}`;
  const address = [order.address.street, order.address.extra].filter(Boolean).join(", ");
  const shipped =
    kind === "shipped"
      ? shipmentLetter(
          {
            ...order,
            address: `${address}. ${order.address.postalCode} ${order.address.city}`,
          },
          href,
        )
      : null;
  const customerText = {
    authorized:
      order.paymentMode === "local"
        ? `He anotado tu pedido ${order.number} por ${total}. Estamos probando la tienda en local, así que no se ha tocado ninguna tarjeta.\n\n${lines(order)}\n\nPuedes verlo aquí: ${href}`
        : order.paymentMode === "bizum"
          ? `He recibido tu pedido ${order.number} por ${total}. Has elegido pagar con Bizum: en cuanto compruebe el stock te enviaré la solicitud de Bizum al teléfono de tu cuenta. Todavía no está cobrado.\n\n${lines(order)}\n\nPuedes verlo aquí: ${href}`
          : `He reservado ${total} de tu pedido ${order.number}. Todavía no está cobrado. En cuanto compruebe que el modelo y el color están disponibles, confirmo el cargo. Si no lo están, anulo la reserva y no se te cobra nada.\n\n${lines(order)}\n\nPuedes verlo aquí: ${href}`,
    confirmed:
      order.paymentMode === "bizum"
        ? order.paymentConfirmedAt
          ? `Ya está confirmado el pago Bizum de tu pedido ${order.number} (${total}). Preparo el envío.${reservedNote(order)}\n\n${lines(order)}\n\n${href}`
          : `He confirmado el stock de tu pedido ${order.number} (${total}). Te enviaré ahora la solicitud de Bizum; cuando la aceptes, preparo el envío.${reservedNote(order)}\n\n${lines(order)}\n\n${href}`
        : order.totalCents > 0
          ? `Ya está confirmado tu pedido ${order.number}. El importe de ${total} queda cobrado y preparo el envío.${reservedNote(order)}\n\n${lines(order)}\n\n${href}`
          : `He dejado tu pedido ${order.number} reservado, sin cobrar de momento.${reservedNote(order)}\n\n${lines(order)}\n\n${href}`,
    cancelled: `He anulado tu pedido ${order.number}. No se ha cobrado nada: si viste una retención en la tarjeta, el banco la libera solo.\n\n${href}`,
    shipped: shipped?.text || "",
    refunded: `He devuelto el importe de tu pedido ${order.number} (${total}). El abono llega a la misma tarjeta.\n\n${href}`,
  }[kind];
  const trackHref = order.tracking ? resolveTrackingUrl(order.carrier || "Correos", order.tracking, order.trackingUrl) : "";
  const tracking = order.tracking
    ? `\nSeguimiento: ${order.carrier ? `${order.carrier} ` : ""}${order.tracking}${trackHref ? `\nEnlace: ${trackHref}` : ""}`
    : "";
  const payNote =
    order.paymentMode === "bizum"
      ? order.paymentConfirmedAt
        ? " Pago: Bizum confirmado."
        : " Pago: Bizum pendiente de confirmar."
      : "";
  const studioText = `Pedido ${order.number} de ${who} (${order.email}, ${order.phone}). Estado: ${kind}. Total ${total}.${order.exempt ? " Sin IVA (Canarias, Ceuta o Melilla)." : ""}${payNote}\n\n${lines(order)}\n\n${order.address.street}, ${order.address.extra}\n${order.address.postalCode} ${order.address.city}, ${order.address.province}${tracking}\n\n${studio}`;
  const subject = kind === "shipped" ? SHIPPED_SUBJECT : `Pedido ${order.number}`;
  const [customerSent, studioSent] = await Promise.all([
    sendShopMail(order.email, subject, customerText, shipped?.html),
    sendShopMail(site.email, `Tienda · ${order.number} · ${kind}`, studioText),
  ]);
  if (!customerSent || !studioSent) {
    console.error("[shop-mail] envío incompleto", {
      order: order.number,
      kind,
      customerSent,
      studioSent,
    });
  }
  // El estudio necesita enterarse aunque falle el correo a la clienta.
  return customerSent || studioSent;
}
