import { NextResponse } from "next/server";
import { bizumLetter, sendShopMail } from "@/lib/shop/mail";
import type { Order } from "@/lib/shop/types";

export const runtime = "nodejs";

/** Endpoint temporal para previsualizar el correo Bizum. */
export async function POST(request: Request) {
  const expected = (process.env.PORTAL_ADMIN_PASSWORD || "").trim();
  const got = (request.headers.get("x-admin-password") || "").trim();
  if (!expected || got !== expected) {
    return NextResponse.json({ error: "No autorizado." }, { status: 401 });
  }

  const body = (await request.json().catch(() => null)) as {
    to?: string;
    stage?: "received" | "request" | "paid";
  } | null;
  const to = (body?.to || "").trim().toLowerCase();
  if (!to || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) {
    return NextResponse.json({ error: "Email no válido." }, { status: 400 });
  }
  const stage = body?.stage === "received" || body?.stage === "paid" ? body.stage : "request";

  const order = {
    id: "ejemplo-bizum",
    number: "P-EJEMPLO",
    firstName: "Ana",
    lastName: "Martínez",
    email: to,
    phone: "600000000",
    address: {
      street: "Calle Ejemplo 12",
      extra: "3º B",
      postalCode: "11100",
      city: "San Fernando",
      province: "Cádiz",
    },
    lines: [
      {
        productId: "demo",
        name: "Extensiones clip 50 cm",
        color: "18/613",
        qty: 1,
        unitGrossCents: 11235,
        unitChargeCents: 11235,
        lineChargeCents: 11235,
        stock: "yes" as const,
      },
    ],
    totalCents: 11235,
    paymentMode: "bizum" as const,
    paymentConfirmedAt: stage === "paid" ? new Date().toISOString() : "",
  } as Order;

  const letter = bizumLetter(order, "https://www.manymakeups.com/tienda/pedido/ejemplo", stage);
  const subject =
    stage === "request"
      ? `[Ejemplo] Tu pedido ${order.number}: te envío el Bizum`
      : stage === "received"
        ? `[Ejemplo] Hemos recibido tu pedido ${order.number}`
        : `[Ejemplo] Bizum recibido · pedido ${order.number}`;

  const ok = await sendShopMail(to, subject, letter.text, letter.html);
  if (!ok) return NextResponse.json({ error: "Resend no envió el correo." }, { status: 502 });
  return NextResponse.json({ ok: true, to, stage });
}
