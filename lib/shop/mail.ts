import { brandedClientEmail } from "@/lib/portal/mail-html";
import { MAIL_FONT } from "@/lib/portal/mail-text";
import { site } from "@/lib/site";
import { formatMoney, paymentMethodLabel } from "./quote";
import { claimOrderMail, releaseOrderMail, type OrderMailKey } from "./store";
import type { Customer, LineStock, Order } from "./types";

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

function brandedLetter(
  blocks: Parameters<typeof brandedClientEmail>[0]["blocks"],
  href: string,
  signoff: string[] = ["Un abrazo,", "Ana"],
) {
  return brandedClientEmail({
    blocks,
    signoff,
    footer: { href, label: "Ver tu pedido" },
    fontFamily: `font-family:${MAIL_FONT};`,
    fontFace: "Outfit, Avenir Next, Century Gothic, Trebuchet MS, sans-serif",
  });
}

export function confirmEmailLetter(customer: Pick<Customer, "firstName">, href: string) {
  const hello = greetName(customer.firstName);
  return brandedClientEmail({
    blocks: [
      { text: hello },
      { text: "Gracias por crear tu cuenta en Many Makeups. Para activarla, confirma este correo." },
      { href, label: "Confirmar mi correo" },
      {
        text: "Si no has creado tú esta cuenta, puedes ignorar este mensaje.",
        muted: true,
      },
    ],
    signoff: ["Un abrazo,", "Ana"],
    footer: { href: `${site.url}/tienda`, label: "Ir a la tienda" },
    fontFamily: `font-family:${MAIL_FONT};`,
    fontFace: "Outfit, Avenir Next, Century Gothic, Trebuchet MS, sans-serif",
  });
}

export async function mailConfirmEmail(customer: Customer, origin: string, token: string) {
  const href = `${origin}/tienda/cuenta/confirmar?token=${encodeURIComponent(token)}`;
  const letter = confirmEmailLetter(customer, href);
  const sent = await sendShopMail(customer.email, "Confirma tu correo en Many Makeups", letter.text, letter.html);
  if (!sent && process.env.NODE_ENV !== "production") {
    console.info("[shop-mail] confirmación local", href);
  }
  return sent;
}

function cardOrderLetter(order: Order, href: string, kind: "authorized" | "confirmed" | "cancelled" | "refunded") {
  const hello = greetName(order.firstName);
  const total = formatMoney(order.totalCents);
  if (kind === "cancelled") {
    return brandedLetter(
      [
        { text: hello },
        {
          text:
            order.paymentMode === "bizum"
              ? `He anulado tu pedido ${order.number}. No hay ningún cobro.`
              : `He anulado tu pedido ${order.number}. No se ha cobrado nada: si viste una retención en la tarjeta, el banco la libera solo.`,
        },
        { details: { title: "Tu pedido", rows: orderDetailRows(order) } },
      ],
      href,
    );
  }
  if (kind === "refunded") {
    return brandedLetter(
      [
        { text: hello },
        { text: `He devuelto el importe de tu pedido ${order.number} (${total}). El abono llega a la misma tarjeta.` },
        { details: { title: "Tu pedido", rows: orderDetailRows(order) } },
      ],
      href,
    );
  }
  if (kind === "authorized") {
    const local = order.paymentMode === "local";
    return brandedLetter(
      [
        { text: hello },
        {
          text: local
            ? `He anotado tu pedido ${order.number} por ${total}.`
            : `Gracias por tu pedido ${order.number}. He reservado ${total}. Todavía no está cobrado.`,
        },
        {
          text: local
            ? "Estamos probando la tienda en local, así que no se ha tocado ninguna tarjeta."
            : "En cuanto compruebe que el modelo y el color están disponibles, confirmo el cargo. Si no lo están, anulo la reserva y no se te cobra nada.",
        },
        { details: { title: "Tu pedido", rows: orderDetailRows(order) } },
        {
          text: "Si necesitas cambiar algo o tienes cualquier duda, responde a este correo y te ayudo encantada.",
          muted: true,
        },
      ],
      href,
    );
  }
  const reserved = reservedNote(order).trim();
  return brandedLetter(
    [
      { text: hello },
      {
        text:
          order.totalCents > 0
            ? `Ya está confirmado tu pedido ${order.number}. El importe de ${total} queda cobrado y preparo el envío.`
            : `He dejado tu pedido ${order.number} reservado, sin cobrar de momento.`,
      },
      ...(reserved ? [{ text: reserved }] : []),
      { details: { title: "Tu pedido", rows: orderDetailRows(order) } },
    ],
    href,
  );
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

const STUDIO_INBOX = site.email.trim().toLowerCase();

function isStudioNotice(subject: string) {
  return (
    /^Tienda · /.test(subject) ||
    /^Nuevo pedido /.test(subject) ||
    /^Pago confirmado/.test(subject) ||
    /^Pedido confirmado/.test(subject) ||
    /^Pedido .+pago cambiado a Bizum/.test(subject)
  );
}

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

async function storeStudioCopy(subject: string, text: string) {
  try {
    const { storeStudioNotice } = await import("@/lib/portal/mail-store");
    await storeStudioNotice(subject, text);
    return true;
  } catch (err) {
    console.error("[shop-mail] no se guardó el aviso en info@", err);
    return false;
  }
}

/** Aviso interno: solo a info@. La clienta no recibe estas copias. */
export async function sendStudioMail(subject: string, text: string) {
  const [stored, submitted] = await Promise.all([storeStudioCopy(subject, text), sendStudioFormSubmit(subject, text)]);
  if (stored || submitted) return true;
  return sendShopMail(site.email, subject, text);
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

function isStudioInbox(email: string) {
  return email.trim().toLowerCase() === STUDIO_INBOX;
}

export async function sendShopMail(to: string, subject: string, text: string, html?: string) {
  const recipient = to.trim();
  if (!recipient) {
    console.error("[shop-mail] falta destinatario", { subject });
    return false;
  }
  if (isStudioNotice(subject) && !isStudioInbox(recipient)) {
    console.error("[shop-mail] aviso interno dirigido a una clienta", { to: recipient, subject });
    return false;
  }
  if (!isStudioInbox(recipient) && !html) {
    console.error("[shop-mail] carta de clienta sin diseño", { to: recipient, subject });
    return false;
  }
  const key = (process.env.RESEND_API_KEY || "").trim();
  if (!key) {
    console.error("[shop-mail] falta RESEND_API_KEY", { to: recipient, subject });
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
        to: [recipient],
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
        to: recipient,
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
  const card =
    !shipped && !bizum && (kind === "authorized" || kind === "confirmed" || kind === "cancelled" || kind === "refunded")
      ? cardOrderLetter(order, href, kind)
      : null;
  const customerLetter = shipped || bizum || card;
  const customerText = customerLetter?.text || "";
  const customerHtml = customerLetter?.html;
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
  const studioSubject =
    kind === "authorized" && order.paymentMode === "stripe"
      ? `Pago confirmado · ${order.number}`
      : kind === "authorized"
        ? `Nuevo pedido ${order.number}`
        : kind === "confirmed" && order.paymentMode === "bizum" && order.paymentConfirmedAt
          ? `Pago confirmado · ${order.number}`
          : kind === "confirmed" && order.paymentMode !== "bizum"
            ? `Pedido confirmado · ${order.number}`
            : `Tienda · ${order.number} · ${kind}`;
  const subject =
    kind === "shipped"
      ? SHIPPED_SUBJECT
      : kind === "cancelled"
        ? `Pedido ${order.number} anulado`
        : kind === "refunded"
          ? `Devolución del pedido ${order.number}`
          : kind === "confirmed" && order.paymentMode !== "bizum"
            ? `Tu pedido ${order.number} está confirmado`
            : kind === "authorized" && order.paymentMode !== "bizum"
              ? `Hemos recibido tu pedido ${order.number}`
              : bizumStage === "request"
                ? `Tu pedido ${order.number}: te envío el Bizum`
                : bizumStage === "received"
                  ? `Hemos recibido tu pedido ${order.number}`
                  : bizumStage === "paid"
                    ? `Bizum recibido · pedido ${order.number}`
                    : `Pedido ${order.number}`;
  const mailKey: OrderMailKey =
    kind === "confirmed" && order.paymentMode === "bizum" && order.paymentConfirmedAt ? "bizum-paid" : kind;
  // El pedido nuevo ya avisó al estudio. En Bizum/local el alta del pedido no es un pago confirmado.
  const notifyStudio = !(kind === "authorized" && order.paymentMode !== "stripe");
  if (!customerHtml || !customerText) {
    console.error("[shop-mail] falta la carta de la clienta", { order: order.number, kind });
    return notifyStudio ? sendStudioMail(studioSubject, studioText) : false;
  }
  const claimed = await claimOrderMail(order.id, mailKey);
  if (!claimed) return true;
  const [customerSent, studioSent] = await Promise.all([
    sendShopMail(order.email, subject, customerText, customerHtml),
    notifyStudio ? sendStudioMail(studioSubject, studioText) : Promise.resolve(true),
  ]);
  if (!customerSent) await releaseOrderMail(order.id, mailKey);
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
