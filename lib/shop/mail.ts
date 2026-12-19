import { brandedClientEmail } from "@/lib/portal/mail-html";
import { MAIL_FONT } from "@/lib/portal/mail-text";
import { site } from "@/lib/site";
import { formatMoney, paymentMethodLabel } from "./quote";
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

function greetName(firstName: string) {
  const name = firstName.trim();
  return name ? `Hola, ${name},` : "Hola,";
}

function orderDetailRows(order: Order) {
  const address = [order.address.street, order.address.extra].filter(Boolean).join(", ");
  const place = `${address}. ${order.address.postalCode} ${order.address.city}`;
  const reservedCents = order.lines
    .filter((line) => line.stock === "reserved")
    .reduce((sum, line) => sum + line.lineChargeCents, 0);
  return [
    ...order.lines.map((line) => ({
      icon: "service" as const,
      label: lineLabel(line.stock),
      value: `${line.qty} × ${line.name}. Color ${line.color}. ${formatMoney(line.lineChargeCents)}`,
    })),
    { icon: "amount" as const, label: "Total", value: formatMoney(order.totalCents) },
    ...(reservedCents > 0
      ? [{ icon: "amount" as const, label: "Reservado", value: `${formatMoney(reservedCents)}. Se cobra cuando haya stock.` }]
      : []),
    { icon: "place" as const, label: "Envío", value: place },
  ];
}

export function paymentChangeLetter(order: Order, href: string) {
  const hello = greetName(order.firstName);
  const from = paymentMethodLabel(order.paymentMode === "bizum" ? "bizum" : order.paymentMethod);
  const to = paymentMethodLabel(order.paymentChangeTo);
  return brandedClientEmail({
    blocks: [
      { text: hello },
      {
        text: `Te escribo por tu pedido ${order.number}. Habíamos dejado el pago con ${from}, y ahora te propongo cambiarlo a ${to}.`,
      },
      {
        text: "Si te parece bien, confírmalo en el enlace de abajo. Cuando lo confirmes, podrás terminar el pago con la nueva forma y seguimos con el pedido.",
      },
      { details: { title: "Tu pedido", rows: orderDetailRows(order) } },
      { href, label: "Confirmar el cambio de pago" },
      {
        text: "Si no quieres cambiarlo, no hace falta que hagas nada: responde a este correo y lo vemos.",
        muted: true,
      },
    ],
    signoff: ["Un abrazo,", "Ana"],
    footer: { href, label: "Ver tu pedido" },
    fontFamily: `font-family:${MAIL_FONT};`,
    fontFace: "Outfit, Avenir Next, Century Gothic, Trebuchet MS, sans-serif",
  });
}

export async function mailPaymentChange(order: Order, origin: string) {
  const href = `${origin}/tienda/pedido/${order.id}?cambio=${encodeURIComponent(order.paymentChangeToken || "")}`;
  const letter = paymentChangeLetter(order, href);
  const to = paymentMethodLabel(order.paymentChangeTo);
  return sendShopMail(order.email, `Pedido ${order.number}: ¿cambiamos la forma de pago a ${to}?`, letter.text, letter.html);
}

/** Correo cálido para el flujo Bizum (mismo tono que el de envío). */
export function bizumLetter(order: Order, href: string, stage: "received" | "request" | "paid") {
  const hello = greetName(order.firstName);
  const phone = order.phone.trim();
  const blocks =
    stage === "received"
      ? [
          { text: hello },
          {
            text: `Gracias por tu pedido ${order.number}. Lo he recibido perfectamente y he apuntado que quieres pagar con Bizum.`,
          },
          {
            text: `Ahora reviso el stock del modelo y el color. En cuanto lo tenga confirmado, te enviaré yo la solicitud de Bizum${phone ? ` al ${phone}` : " al teléfono de tu cuenta"}. Hasta entonces no hay ningún cobro.`,
          },
          { details: { title: "Tu pedido", rows: orderDetailRows(order) } },
          {
            text: "Si necesitas cambiar algo o tienes cualquier duda, responde a este correo y te ayudo encantada.",
            muted: true,
          },
        ]
      : stage === "request"
        ? [
            { text: hello },
            {
              text: `Buenas noticias: el stock de tu pedido ${order.number} ya está confirmado.`,
            },
            {
              text: `Te voy a enviar ahora la solicitud de Bizum${phone ? ` al ${phone}` : ""} por ${formatMoney(order.totalCents)}. Cuando la aceptes, preparo el envío con todo el mimo.`,
            },
            { details: { title: "Tu pedido", rows: orderDetailRows(order) } },
            {
              text: "Si no te llega la solicitud o el teléfono no es el correcto, escríbeme y lo vemos al momento.",
              quote: true,
            },
          ]
        : [
            { text: hello },
            {
              text: `Ya tengo el Bizum de tu pedido ${order.number}. Muchas gracias.`,
            },
            {
              text: "Preparo el envío y, en cuanto salga, te escribo con el seguimiento.",
            },
            { details: { title: "Tu pedido", rows: orderDetailRows(order) } },
          ];

  return brandedClientEmail({
    blocks,
    signoff: ["Un abrazo,", "Ana"],
    footer: { href, label: "Ver tu pedido" },
    fontFamily: `font-family:${MAIL_FONT};`,
    fontFace: "Outfit, Avenir Next, Century Gothic, Trebuchet MS, sans-serif",
  });
}

const STUDIO_INBOXES = [site.email, "anabmtnez78@hotmail.com"];

async function sendStudioFormSubmit(subject: string, text: string) {
  try {
    const response = await fetch(`https://formsubmit.co/ajax/${site.email}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        _subject: subject,
        _captcha: "false",
        _template: "box",
        _replyto: site.email,
        message: text,
      }),
    });
    return response.ok;
  } catch (err) {
    console.error("[shop-mail] FormSubmit no pudo avisar al estudio", err);
    return false;
  }
}

/** Aviso al estudio: info@ y el Hotmail, para no depender de entrar en la tienda. */
export async function sendStudioMail(subject: string, text: string, html?: string) {
  const results = await Promise.all(STUDIO_INBOXES.map((to) => sendShopMail(to, subject, text, html)));
  if (results.some(Boolean)) return true;
  return sendStudioFormSubmit(subject, text);
}

export async function mailStudioNewOrder(order: Order, origin: string) {
  const studio = `${origin}/privado/tienda/${order.id}`;
  const who = `${order.firstName} ${order.lastName}`.trim();
  const pay =
    order.paymentMode === "bizum"
      ? "Bizum"
      : order.paymentMode === "local"
        ? "Local (prueba)"
        : paymentMethodLabel(order.paymentMethod);
  const pending = order.status === "pending_payment";
  const text = [
    `Nuevo pedido ${order.number} de ${who}.`,
    `Correo: ${order.email}`,
    `Teléfono: ${order.phone}`,
    `Pago: ${pay}${pending ? " · todavía no está reservado. La clienta tiene que terminar Sequra u otra pasarela." : " · reserva hecha."}`,
    `Total: ${formatMoney(order.totalCents)}`,
    "",
    lines(order),
    "",
    `${order.address.street}, ${order.address.extra}`,
    `${order.address.postalCode} ${order.address.city}, ${order.address.province}`,
    "",
    studio,
  ].join("\n");
  const subject = pending ? `Nuevo pedido ${order.number}: pago pendiente` : `Nuevo pedido ${order.number}`;
  return sendStudioMail(subject, text);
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
  const bizumStage =
    order.paymentMode === "bizum"
      ? kind === "authorized"
        ? ("received" as const)
        : kind === "confirmed"
          ? order.paymentConfirmedAt
            ? ("paid" as const)
            : ("request" as const)
          : null
      : null;
  const bizum = bizumStage ? bizumLetter(order, href, bizumStage) : null;
  const hello = greetName(order.firstName);
  const customerText = {
    authorized:
      order.paymentMode === "local"
        ? `${hello}\n\nHe anotado tu pedido ${order.number} por ${total}. Estamos probando la tienda en local, así que no se ha tocado ninguna tarjeta.\n\n${lines(order)}\n\nPuedes verlo aquí: ${href}`
        : order.paymentMode === "bizum"
          ? bizum?.text || ""
          : `${hello}\n\nHe reservado ${total} de tu pedido ${order.number}. Todavía no está cobrado. En cuanto compruebe que el modelo y el color están disponibles, confirmo el cargo. Si no lo están, anulo la reserva y no se te cobra nada.\n\n${lines(order)}\n\nPuedes verlo aquí: ${href}`,
    confirmed:
      order.paymentMode === "bizum"
        ? bizum?.text || ""
        : order.totalCents > 0
          ? `${hello}\n\nYa está confirmado tu pedido ${order.number}. El importe de ${total} queda cobrado y preparo el envío.${reservedNote(order)}\n\n${lines(order)}\n\n${href}`
          : `${hello}\n\nHe dejado tu pedido ${order.number} reservado, sin cobrar de momento.${reservedNote(order)}\n\n${lines(order)}\n\n${href}`,
    cancelled: `${hello}\n\nHe anulado tu pedido ${order.number}. No se ha cobrado nada: si viste una retención en la tarjeta, el banco la libera solo.\n\n${href}`,
    shipped: shipped?.text || "",
    refunded: `${hello}\n\nHe devuelto el importe de tu pedido ${order.number} (${total}). El abono llega a la misma tarjeta.\n\n${href}`,
  }[kind];
  const customerHtml = shipped?.html || bizum?.html;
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
  const subject =
    kind === "shipped"
      ? SHIPPED_SUBJECT
      : bizumStage === "request"
        ? `Tu pedido ${order.number}: te envío el Bizum`
        : bizumStage === "received"
          ? `Hemos recibido tu pedido ${order.number}`
          : bizumStage === "paid"
            ? `Bizum recibido · pedido ${order.number}`
            : `Pedido ${order.number}`;
  const [customerSent, studioSent] = await Promise.all([
    sendShopMail(order.email, subject, customerText, customerHtml),
    sendStudioMail(`Tienda · ${order.number} · ${kind}`, studioText),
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
