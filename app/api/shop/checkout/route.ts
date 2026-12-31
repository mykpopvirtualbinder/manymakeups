import { requestOrigin } from "@/lib/portal/http";
import { ShopError, placeOrder, type CheckoutInput } from "@/lib/shop/orders";
import { getShopCustomer } from "@/lib/shop/session";
import { customerEmailConfirmed } from "@/lib/shop/types";

export async function POST(request: Request) {
  const customer = await getShopCustomer();
  if (!customer) return Response.json({ error: "Entra en tu cuenta para comprar." }, { status: 401 });
  if (!customerEmailConfirmed(customer)) {
    return Response.json({ error: "Confirma tu correo antes de comprar." }, { status: 403 });
  }
  const body = (await request.json().catch(() => null)) as (CheckoutInput & { accepted?: boolean }) | null;
  if (!body) return Response.json({ error: "Datos incompletos." }, { status: 400 });
  if (!body.accepted) return Response.json({ error: "Acepta las condiciones de venta para continuar." }, { status: 400 });
  try {
    const result = await placeOrder(customer, body, requestOrigin(request));
    return Response.json({
      mode: result.order.paymentMode,
      orderId: result.order.id,
      clientSecret: result.clientSecret,
      totalCents: result.order.goodsChargeCents + result.order.shippingChargeCents,
      publishableKey: process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY || "",
    });
  } catch (err) {
    const message = err instanceof ShopError ? err.message : "No he podido crear el pedido.";
    return Response.json({ error: message }, { status: 400 });
  }
}
