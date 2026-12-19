import { go, requestOrigin } from "@/lib/portal/http";
import { confirmPaymentMethodChange, ShopError } from "@/lib/shop/orders";
import { getShopCustomer } from "@/lib/shop/session";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const orderId = url.searchParams.get("orderId") || "";
  const token = url.searchParams.get("cambio") || "";
  if (!orderId) return go(request, "/tienda");
  const back = `/tienda/pedido/${encodeURIComponent(orderId)}${token ? `?cambio=${encodeURIComponent(token)}` : ""}`;
  return go(request, back);
}

export async function POST(request: Request) {
  const customer = await getShopCustomer();
  const form = await request.formData();
  const orderId = String(form.get("orderId") || "").trim();
  const token = String(form.get("token") || "").trim();
  if (!orderId) return go(request, "/tienda");
  const back = `/tienda/pedido/${encodeURIComponent(orderId)}`;
  if (!customer) {
    const next = `${back}${token ? `?cambio=${encodeURIComponent(token)}` : ""}`;
    return go(request, `/tienda/cuenta?next=${encodeURIComponent(next)}`);
  }
  try {
    await confirmPaymentMethodChange(orderId, customer.id, token, requestOrigin(request));
    return go(request, `${back}?ok=pago`);
  } catch (err) {
    const message = err instanceof ShopError ? err.message : "No he podido confirmar el cambio de pago.";
    return go(request, `${back}?cambio=${encodeURIComponent(token)}&error=${encodeURIComponent(message)}`);
  }
}
