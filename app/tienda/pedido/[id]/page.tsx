import { ClearCart } from "@/app/components/shop/ClearCart";
import { GoogleCustomerReviewsOptIn } from "@/app/components/shop/GoogleCustomerReviewsOptIn";
import { PayBox } from "@/app/components/shop/PayBox";
import { ShopFrame } from "@/app/components/shop/ShopFrame";
import { getLocale } from "@/lib/i18n";
import { estimatedDeliveryDate, googleReviewsLang } from "@/lib/shop/google-reviews";
import { confirmedCharge, pendingPaymentChange, resumePendingPayment, statusLabel, syncOrder } from "@/lib/shop/orders";
import { resolveTrackingUrl } from "@/lib/shop/mail";
import { EXEMPT_CHECKOUT_NOTE, EXEMPT_INVOICE_NOTE, formatMoney, paymentMethodLabel } from "@/lib/shop/quote";
import { getShopCustomer } from "@/lib/shop/session";
import { getOrder } from "@/lib/shop/store";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Pedido",
  robots: { index: false, follow: false },
};

export default async function OrderPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ cambio?: string; error?: string; ok?: string }>;
}) {
  const { id } = await params;
  const query = await searchParams;
  const changeToken = typeof query.cambio === "string" ? query.cambio.trim() : "";
  const customer = await getShopCustomer();
  if (!customer) {
    const next = `/tienda/pedido/${id}${changeToken ? `?cambio=${encodeURIComponent(changeToken)}` : ""}`;
    redirect(`/tienda/cuenta?next=${encodeURIComponent(next)}`);
  }
  let order = await getOrder(id);
  if (!order || order.customerId !== customer.id) notFound();
  if (order.status === "pending_payment" && order.paymentMode === "stripe") {
    try {
      order = (await syncOrder(order.id)) || order;
    } catch {
      /* La consulta al banco puede reintentarse al recargar. */
    }
  }

  const awaitingChange = pendingPaymentChange(order);
  const tokenOk = Boolean(changeToken && order.paymentChangeToken && changeToken === order.paymentChangeToken);

  let resumeSecret: string | null = null;
  if (!awaitingChange && order.status === "pending_payment" && order.paymentMode === "stripe") {
    try {
      const resumed = await resumePendingPayment(order.id, customer.id);
      order = resumed.order;
      resumeSecret = resumed.clientSecret;
    } catch {
      /* Si Stripe no deja retomar ahora, se muestra el aviso y el enlace. */
    }
  }

  const kept = order.status === "authorized" || order.status === "confirmed" || order.status === "shipped";
  const locale = await getLocale();
  const charge = confirmedCharge(order);
  const open = order.status === "authorized" || order.status === "pending_payment";
  const payable = open && !charge.pending ? charge.captureCents : order.totalCents;
  const publishableKey = process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY || "";
  const baseTotalCents = order.goodsChargeCents + order.shippingChargeCents;

  return (
    <ShopFrame kicker="Pedido" title={order.number} lead={statusLabel(order.status, order)}>
      <ClearCart when={kept} />
      {kept ? (
        <GoogleCustomerReviewsOptIn
          orderId={order.number}
          email={order.email}
          deliveryCountry="ES"
          estimatedDeliveryDate={estimatedDeliveryDate(order)}
          lang={googleReviewsLang(locale)}
        />
      ) : null}
      <div className="max-w-2xl space-y-4 text-sm leading-relaxed text-ash">
        {query.error ? <p className="border border-ink/15 bg-linen/70 px-4 py-3 text-ink">{query.error}</p> : null}
        {query.ok === "pago" ? (
          <p className="border border-gilt/40 bg-linen/70 px-4 py-3 text-ink">
            Cambio de pago confirmado. Puedes continuar con {paymentMethodLabel(order.paymentMethod)}.
          </p>
        ) : null}
        {awaitingChange ? (
          <div className="border border-gilt/40 bg-linen/60 px-4 py-4 text-ink">
            <p>
              Te he propuesto cambiar el pago de este pedido a {paymentMethodLabel(order.paymentChangeTo)}. Si te parece
              bien, confírmalo aquí y seguimos.
            </p>
            {tokenOk ? (
              <form action="/api/shop/pago-cambio" method="post" className="mt-4">
                <input type="hidden" name="orderId" value={order.id} />
                <input type="hidden" name="token" value={changeToken} />
                <button className="btn-atelier-solid btn-atelier" type="submit">
                  Confirmar cambio a {paymentMethodLabel(order.paymentChangeTo)}
                </button>
              </form>
            ) : (
              <p className="mt-3">Abre el enlace del correo para confirmar el cambio. Si no te ha llegado, responde y lo reenvío.</p>
            )}
          </div>
        ) : null}
        {!awaitingChange && order.status === "pending_payment" && order.paymentMode === "stripe" ? (
          <p>
            El pago todavía no está reservado. Si elegiste Sequra, hay que terminar el proceso en su página. Puedes
            completarlo aquí abajo; no hace falta hacer otro pedido.
          </p>
        ) : null}
        {order.paymentMode === "local" && order.status === "authorized" ? (
          <p>Reserva de prueba en local. No se ha cargado ninguna tarjeta.</p>
        ) : null}
        {order.paymentMode === "bizum" && order.status === "authorized" ? (
          <p>
            Pedido con Bizum. Estoy revisando el stock; cuando esté listo te enviaré la solicitud de Bizum al {order.phone}. Todavía no
            hay cobro.
          </p>
        ) : null}
        {order.paymentMode !== "bizum" && order.status === "authorized" ? (
          <p>El importe queda apartado hasta que confirme el stock. Si no hay, anulo la reserva y no se cobra.</p>
        ) : null}
        {order.paymentMode === "bizum" && order.status === "confirmed" && !order.paymentConfirmedAt ? (
          <p>
            Stock confirmado. Te envío la solicitud de Bizum; cuando la aceptes, preparo el envío
            {charge.reservedCents > 0 ? ". Lo reservado se cobra con otro Bizum cuando haya stock" : ""}.
          </p>
        ) : null}
        {order.paymentMode === "bizum" && order.status === "confirmed" && order.paymentConfirmedAt ? (
          <p>
            {charge.reservedCents > 0
              ? "Bizum recibido. Lo reservado se cobra cuando haya stock. Preparo el envío de lo confirmado."
              : "Bizum recibido. Preparo el envío y te aviso con el seguimiento."}
          </p>
        ) : null}
        {order.paymentMode !== "bizum" && order.status === "confirmed" ? (
          <p>
            {charge.reservedCents > 0
              ? "Lo confirmado ya está cobrado. Lo reservado se cobra cuando haya stock."
              : "El pago ya está cobrado. Preparo el envío y te aviso con el seguimiento."}
          </p>
        ) : null}
        {order.status === "shipped" ? (
          <p>
            Enviado{order.carrier ? ` con ${order.carrier}` : ""}. Seguimiento:{" "}
            {(() => {
              const href = resolveTrackingUrl(order.carrier || "Correos", order.tracking, order.trackingUrl);
              return href ? (
                <a className="underline" href={href} target="_blank" rel="noreferrer">
                  {order.tracking}
                </a>
              ) : (
                order.tracking
              );
            })()}
            .
          </p>
        ) : null}
        {order.status === "cancelled" ? <p>Pedido anulado. No se ha cobrado.</p> : null}
        {order.status === "refunded" ? <p>El importe vuelve a la misma tarjeta.</p> : null}
        {order.exempt ? <p className="border border-gilt/50 bg-linen/70 px-4 py-3 text-ink">{EXEMPT_CHECKOUT_NOTE}</p> : null}
        {order.exempt && order.invoiceNumber ? <p>{EXEMPT_INVOICE_NOTE}</p> : null}
      </div>
      <ul className="mt-8 max-w-2xl divide-y divide-ink/10 border-y border-ink/10">
        {order.lines.map((line) => (
          <li key={`${line.productId}-${line.color}`} className="flex justify-between gap-6 py-4">
            <span>
              <span className={line.stock === "no" ? "text-ash line-through" : undefined}>
                {line.qty} × {line.name}
              </span>
              <span className="mt-1 block text-sm text-ash">
                Color {line.color}
                {line.stock === "no" ? " · sin stock, no se cobra" : line.stock === "reserved" ? " · reservado, se cobra cuando haya stock" : ""}
              </span>
            </span>
            <span className={line.stock === "no" ? "text-ash line-through" : undefined}>{formatMoney(line.lineChargeCents)}</span>
          </li>
        ))}
      </ul>
      {open && !charge.pending && (charge.droppedCents > 0 || charge.reservedCents > 0) ? (
        <p className="mt-6 text-sm text-ash">
          {charge.droppedCents > 0 ? `Sin stock ${formatMoney(charge.droppedCents)}. ` : ""}
          {charge.reservedCents > 0 ? `Reservado ${formatMoney(charge.reservedCents)}, se cobra cuando haya stock. ` : ""}
          Se cobra ahora {formatMoney(payable)}.
        </p>
      ) : null}
      {!open && charge.reservedCents > 0 ? (
        <p className="mt-6 text-sm text-ash">Reservado {formatMoney(charge.reservedCents)}. Se cobra cuando haya stock.</p>
      ) : null}
      {!awaitingChange && order.status === "pending_payment" && resumeSecret && publishableKey ? (
        <div className="mt-8">
          <PayBox
            clientSecret={resumeSecret}
            publishableKey={publishableKey}
            orderId={order.id}
            baseTotalCents={baseTotalCents}
            exempt={order.exempt}
            lockedMethod={order.paymentChangeConfirmedAt ? order.paymentMethod : undefined}
          />
        </div>
      ) : (
        <p className="mt-2 font-serif text-3xl">{formatMoney(payable)}</p>
      )}
      <p className="mt-4 text-sm text-ash">
        {order.address.street}, {order.address.extra}. {order.address.postalCode} {order.address.city}, {order.address.province}.
      </p>
      <div className="mt-6 flex flex-wrap gap-6 text-sm">
        {order.invoiceNumber ? (
          <a className="underline" href={`/api/shop/invoice?id=${order.id}`}>
            Descargar factura {order.invoiceNumber}
          </a>
        ) : null}
        {order.creditNumber ? (
          <a className="underline" href={`/api/shop/invoice?id=${order.id}&tipo=rectificativa`}>
            Descargar rectificativa {order.creditNumber}
          </a>
        ) : null}
      </div>
    </ShopFrame>
  );
}
