import { requestOrigin } from "@/lib/portal/http";
import { hashToken, randomToken } from "@/lib/portal/crypto";
import { confirmResendWaitMs } from "@/lib/shop/confirm";
import { mailConfirmEmail } from "@/lib/shop/mail";
import { getShopCustomer } from "@/lib/shop/session";
import { saveCustomer } from "@/lib/shop/store";
import { customerEmailConfirmed } from "@/lib/shop/types";

export async function POST(request: Request) {
  const customer = await getShopCustomer();
  if (!customer) return Response.json({ error: "Entra en tu cuenta." }, { status: 401 });
  if (customerEmailConfirmed(customer)) {
    return Response.json({ ok: true, already: true });
  }
  const wait = confirmResendWaitMs(customer.emailConfirmSentAt);
  if (wait > 0) {
    return Response.json({ error: "Espera un momento antes de pedir otro correo." }, { status: 429 });
  }

  const token = randomToken();
  customer.emailConfirmTokenHash = hashToken(token);
  customer.emailConfirmSentAt = new Date().toISOString();
  await saveCustomer(customer);
  const mailed = await mailConfirmEmail(customer, requestOrigin(request), token);
  if (!mailed) {
    return Response.json({ error: "No he podido enviar el correo. Inténtalo de nuevo en un minuto." }, { status: 502 });
  }
  return Response.json({ ok: true });
}
