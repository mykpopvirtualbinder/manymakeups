import { NextResponse } from "next/server";
import {
  SHIPPED_SUBJECT,
  bizumLetter,
  sendShopMail,
  shipmentLetter,
} from "@/lib/shop/mail";
import { formatMoney } from "@/lib/shop/quote";
import type { Order } from "@/lib/shop/types";

export const runtime = "nodejs";

const ONE_SHOT = "mm-sample-customer-mail-20261231-hotmail";
const TO = "anabmtnez78@hotmail.com";
const ORIGIN = "https://www.manymakeups.com";

function greetName(firstName: string) {
  const name = firstName.trim();
  return name ? `Hola, ${name},` : "Hola,";
}

function lines(order: Order) {
  return order.lines.map((line) => `- ${line.qty} x ${line.name}, color ${line.color}`).join("\n");
}

function sampleOrder(partial: Pick<Order, "id" | "number" | "paymentMode" | "status"> & Partial<Order>): Order {
  return {
    customerId: "muestra",
    email: TO,
    phone: "645800760",
    firstName: "Ana",
    lastName: "Martínez",
    dni: "",
    address: {
      street: "Carrer Major 12",
      extra: "2º B",
      postalCode: "12520",
      city: "Nules",
      province: "Castellón",
    },
    lines: [
      {
        productId: "uniforme-40-120-8",
        name: "Color uniforme, 40 cm · 120 g · 8 capas",
        color: "04",
        qty: 1,
        unitGrossCents: 10599,
        unitChargeCents: 10599,
        lineChargeCents: 10599,
        stock: "yes",
      },
    ],
    exempt: false,
    wantsInvoice: false,
    goodsGrossCents: 10599,
    goodsChargeCents: 10599,
    shippingGrossCents: 0,
    shippingChargeCents: 0,
    ivaCents: 1839,
    totalCents: 10599,
    paymentMethod: partial.paymentMode === "bizum" ? "bizum" : "card",
    stripePaymentIntentId: "",
    invoiceNumber: "",
    invoiceIssuedAt: "",
    creditNumber: "",
    creditIssuedAt: "",
    tracking: "",
    carrier: "",
    createdAt: "2026-12-31T15:00:00.000Z",
    authorizedAt: "2026-12-31T15:00:00.000Z",
    confirmedAt: "",
    shippedAt: "",
    cancelledAt: "",
    refundedAt: "",
    ...partial,
  };
}

async function pause() {
  await new Promise((resolve) => setTimeout(resolve, 400));
}

/** Envío temporal de las cartas de clienta. Se quita en cuanto salen. */
export async function POST(request: Request) {
  if ((request.headers.get("x-one-shot") || "").trim() !== ONE_SHOT) {
    return NextResponse.json({ error: "No autorizado." }, { status: 401 });
  }

  const card = sampleOrder({
    id: "muestra-tarjeta",
    number: "P-MUESTRA-T",
    paymentMode: "stripe",
    status: "authorized",
  });
  const bizum = sampleOrder({
    id: "muestra-bizum",
    number: "P-MUESTRA-B",
    paymentMode: "bizum",
    status: "authorized",
  });
  const shipped = sampleOrder({
    id: "muestra-tarjeta",
    number: "P-MUESTRA-T",
    paymentMode: "stripe",
    status: "shipped",
    tracking: "PQ123456789ES",
    carrier: "Correos",
    confirmedAt: "2026-12-31T15:10:00.000Z",
    shippedAt: "2026-12-31T15:20:00.000Z",
  });

  const cardHref = `${ORIGIN}/tienda/pedido/${card.id}`;
  const bizumHref = `${ORIGIN}/tienda/pedido/${bizum.id}`;
  const hello = greetName(card.firstName);
  const total = formatMoney(card.totalCents);
  const address = [shipped.address.street, shipped.address.extra].filter(Boolean).join(", ");
  const shippedLetter = shipmentLetter(
    {
      ...shipped,
      address: `${address}. ${shipped.address.postalCode} ${shipped.address.city}`,
    },
    cardHref,
  );

  const letters: { id: string; subject: string; text: string; html?: string }[] = [
    {
      id: "tarjeta-pedido",
      subject: `Pedido ${card.number}`,
      text: `${hello}\n\nHe reservado ${total} de tu pedido ${card.number}. Todavía no está cobrado. En cuanto compruebe que el modelo y el color están disponibles, confirmo el cargo. Si no lo están, anulo la reserva y no se te cobra nada.\n\n${lines(card)}\n\nPuedes verlo aquí: ${cardHref}`,
    },
    {
      id: "tarjeta-confirmado",
      subject: `Pedido ${card.number}`,
      text: `${hello}\n\nYa está confirmado tu pedido ${card.number}. El importe de ${total} queda cobrado y preparo el envío.\n\n${lines(card)}\n\n${cardHref}`,
    },
    {
      id: "bizum-recibido",
      subject: `Hemos recibido tu pedido ${bizum.number}`,
      ...bizumLetter(bizum, bizumHref, "received"),
    },
    {
      id: "bizum-solicitud",
      subject: `Tu pedido ${bizum.number}: te envío el Bizum`,
      ...bizumLetter({ ...bizum, status: "confirmed" }, bizumHref, "request"),
    },
    {
      id: "bizum-pagado",
      subject: `Bizum recibido · pedido ${bizum.number}`,
      ...bizumLetter(
        { ...bizum, status: "confirmed", paymentConfirmedAt: "2026-12-31T15:15:00.000Z" },
        bizumHref,
        "paid",
      ),
    },
    {
      id: "enviado",
      subject: SHIPPED_SUBJECT,
      text: shippedLetter.text,
      html: shippedLetter.html,
    },
  ];

  const sent: Record<string, boolean> = {};
  for (const letter of letters) {
    sent[letter.id] = await sendShopMail(TO, letter.subject, letter.text, letter.html);
    await pause();
  }

  const ok = Object.values(sent).every(Boolean);
  return NextResponse.json({ ok, to: TO, sent }, { status: ok ? 200 : 502 });
}
