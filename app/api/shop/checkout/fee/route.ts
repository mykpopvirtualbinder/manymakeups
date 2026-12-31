import { setOrderPaymentMethod, ShopError } from "@/lib/shop/orders";
import { getShopCustomer } from "@/lib/shop/session";
import { customerEmailConfirmed } from "@/lib/shop/types";

export async function POST(request: Request) {
  const customer = await getShopCustomer();
  if (!customer) return Response.json({ error: "Entra en tu cuenta para comprar." }, { status: 401 });
  if (!customerEmailConfirmed(customer)) {
    return Response.json({ error: "Confirma tu correo antes de comprar." }, { status: 403 });
  }
  const body = (await request.json().catch(() => null)) as { orderId?: string; method?: string } | null;
  const orderId = String(body?.orderId || "").trim();
  const method = String(body?.method || "").trim().toLowerCase();
  if (!orderId) return Response.json({ error: "Falta el pedido." }, { status: 400 });
  try {
    const result = await setOrderPaymentMethod(orderId, customer.id, method);
    return Response.json({
      totalCents: result.totalCents,
      paymentFeeCents: result.paymentFeeCents,
      paymentMethod: result.paymentMethod,
    });
  } catch (err) {
    const message = err instanceof ShopError ? err.message : "No he podido actualizar el pago.";
    return Response.json({ error: message }, { status: 400 });
  }
}
