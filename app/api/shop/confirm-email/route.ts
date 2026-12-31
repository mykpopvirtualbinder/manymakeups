import { hashToken } from "@/lib/portal/crypto";
import { confirmTokenExpired } from "@/lib/shop/confirm";
import { setShopCookie } from "@/lib/shop/session";
import { getCustomerByConfirmTokenHash, saveCustomer } from "@/lib/shop/store";
import { customerEmailConfirmed } from "@/lib/shop/types";

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { token?: string } | null;
  const token = String(body?.token || "").trim();
  if (!token) return Response.json({ error: "Falta el enlace de confirmación." }, { status: 400 });

  const customer = await getCustomerByConfirmTokenHash(hashToken(token));
  if (!customer) {
    return Response.json({ error: "Este enlace ya no vale. Pide uno nuevo desde tu cuenta." }, { status: 400 });
  }
  if (customerEmailConfirmed(customer) && customer.emailVerifiedAt) {
    return Response.json({ ok: true, already: true });
  }
  if (confirmTokenExpired(customer.emailConfirmSentAt)) {
    return Response.json({ error: "El enlace ha caducado. Pide uno nuevo desde tu cuenta." }, { status: 400 });
  }

  customer.emailVerifiedAt = new Date().toISOString();
  delete customer.emailConfirmTokenHash;
  await saveCustomer(customer);
  await setShopCookie({
    sub: customer.id,
    email: customer.email,
    name: `${customer.firstName} ${customer.lastName}`,
  });
  return Response.json({ ok: true });
}
