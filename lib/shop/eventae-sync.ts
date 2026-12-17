import type { Order } from "./types";

const EVENTAE_URL = (
  process.env.EVENTAE_BRIDGE_URL ||
  process.env.EVENTAE_SHOP_WEBHOOK_URL ||
  process.env.NEXT_PUBLIC_EVENTAE_URL ||
  "https://eventaeapp.com"
).replace(/\/$/, "").replace(/\/api\/mm-shop-sync$/, "");

/** True cuando el cobro ya está cerrado (Stripe al confirmar; Bizum al marcar el check). */
export function paymentSettled(order: Order) {
  if (order.paymentMode === "bizum") return Boolean(order.paymentConfirmedAt);
  if (order.paymentMode === "local") return order.status === "confirmed" || order.status === "shipped";
  return order.status === "confirmed" || order.status === "shipped" || Boolean(order.paymentConfirmedAt);
}

function bridgeSecret() {
  return (
    process.env.MM_EVENTAE_BRIDGE_SECRET ||
    process.env.EVENTAE_SHOP_WEBHOOK_SECRET ||
    ""
  ).trim();
}

async function postEventae(event: "order_paid" | "refunded", order: Order) {
  const secret = bridgeSecret();
  if (!secret) {
    console.info("[eventae-sync] sin secreto de puente", order.number);
    return { ok: true, reason: "no_secret" as const };
  }
  const url = `${EVENTAE_URL}/api/mm-shop-sync`;
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-mm-bridge-secret": secret,
        Authorization: `Bearer ${secret}`,
      },
      body: JSON.stringify({
        source: "manymakeups-shop",
        event,
        order,
      }),
    });
    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      console.error("[eventae-sync] fallo", event, order.number, response.status, detail.slice(0, 200));
      return { ok: false, reason: "webhook_failed" as const };
    }
    return { ok: true as const };
  } catch (err) {
    console.error("[eventae-sync] error", event, order.number, err);
    return { ok: false, reason: "webhook_error" as const };
  }
}

/**
 * Empuja el pedido a Eventae cuando el pago está cerrado.
 * Emite simplificada u ordinaria (grupo 3110) en Eventae.
 */
export async function syncOrderToEventae(order: Order): Promise<{ ok: boolean; reason?: string }> {
  if (order.eventaeSyncedAt) return { ok: true, reason: "already" };
  if (!paymentSettled(order)) return { ok: false, reason: "payment_pending" };
  return postEventae("order_paid", order);
}

/** Rectificativa en Eventae al reembolso. */
export async function syncRefundToEventae(order: Order): Promise<{ ok: boolean; reason?: string }> {
  return postEventae("refunded", order);
}
