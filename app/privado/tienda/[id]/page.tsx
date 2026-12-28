import { PortalFrame, PortalNotice } from "@/app/components/portal/PortalFrame";
import { StudioAside } from "@/app/components/portal/StudioAside";
import { confirmedCharge, pendingPaymentChange, statusLabel, syncOrder } from "@/lib/shop/orders";
import { EXEMPT_INVOICE_NOTE, formatMoney, PAYMENT_CHANGE_OPTIONS, paymentMethodLabel } from "@/lib/shop/quote";
import { SHIP_CARRIERS, resolveTrackingUrl } from "@/lib/shop/mail";
import { getOrder } from "@/lib/shop/store";
import { ShopAdminNav } from "@/app/components/shop/ShopAdminNav";
import { requireShopStaff } from "@/lib/shop/access";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Pedido de la tienda",
  robots: { index: false, follow: false },
};

export default async function StudioOrderPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string; ok?: string; cobro?: string }>;
}) {
  const admin = await requireShopStaff();
  if (!admin) redirect("/privado");
  const { id } = await params;
  const query = await searchParams;
  const cobro = query.cobro && /^https?:\/\//.test(query.cobro) ? query.cobro : "";
  let order = await getOrder(id);
  if (!order) notFound();
  if (order.status === "pending_payment" && order.paymentMode === "stripe") {
    try {
      order = (await syncOrder(order.id)) || order;
    } catch {
      /* Stripe puede reintentarse al recargar. */
    }
  }
  const carrier = order.carrier || "Correos";
  const charge = confirmedCharge(order);
  const note = chargeNote(charge);
  const open = order.status === "authorized" || order.status === "pending_payment";
  const isBizum = order.paymentMode === "bizum";
  const bizumPaid = Boolean(order.paymentConfirmedAt);
  const canShip = order.status === "confirmed" && (!isBizum || bizumPaid);

  return (
    <PortalFrame
      pinned
      studio
      wide
      kicker={order.number}
      title={statusLabel(order.status, order)}
      aside={<StudioAside />}
    >
      <div data-portal-scroll className="min-h-0 flex-1 overflow-y-auto overscroll-contain pb-16">
        <a className="mb-2 inline-flex size-11 items-center justify-center text-ink" href="/privado/tienda" aria-label="Volver a pedidos">
          <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden>
            <path d="M15 5 8 12l7 7" />
          </svg>
        </a>
        <ShopAdminNav current="pedidos" />
        {query.error ? <PortalNotice>{query.error}</PortalNotice> : null}
        {query.ok === "pago" ? (
          <PortalNotice>Correo enviado. La clienta tiene que confirmar el cambio de pago antes de seguir.</PortalNotice>
        ) : query.ok ? (
          <PortalNotice>Pedido actualizado.</PortalNotice>
        ) : null}
        {cobro ? (
          <p className="mt-4 max-w-xl text-sm leading-relaxed text-ink">
            Enlace para la clienta:{" "}
            <a className="break-all underline" href={cobro}>
              {cobro}
            </a>
          </p>
        ) : null}
        <div className="grid max-w-3xl gap-6 sm:grid-cols-2">
          <section>
            <p className="text-[0.68rem] uppercase tracking-[0.18em] text-ash">Envío</p>
            <p className="mt-2 text-sm leading-relaxed text-ink">
              {order.firstName} {order.lastName}
              <br />
              {order.phone}
              <br />
              {order.email}
              <br />
              {order.address.street}
              {order.address.extra ? (
                <>
                  <br />
                  {order.address.extra}
                </>
              ) : null}
              <br />
              {order.address.postalCode} {order.address.city}
              <br />
              {order.address.province}
            </p>
          </section>
          <section>
            <p className="text-[0.68rem] uppercase tracking-[0.18em] text-ash">Facturación</p>
            <p className="mt-2 text-sm leading-relaxed text-ink">
              {order.exempt ? "Factura obligatoria por aduana." : order.wantsInvoice ? "Ha pedido factura." : "No ha pedido factura."}
              {order.dni ? ` DNI ${order.dni}.` : " Sin DNI."}
            </p>
            <p className="mt-3 text-sm leading-relaxed text-ink">
              Pago:{" "}
              {isBizum
                ? bizumPaid
                  ? "Bizum confirmado."
                  : order.status === "confirmed"
                    ? "Bizum — pide la solicitud a la clienta y marca el check cuando entre."
                    : "Bizum — primero confirma el stock; luego envías tú el Bizum."
                : order.paymentMode === "local"
                  ? "Local (prueba)."
                  : `${paymentMethodLabel(order.paymentMethod)}.`}
            </p>
            {pendingPaymentChange(order) ? (
              <p className="mt-3 text-sm leading-relaxed text-ink">
                Cambio pedido a {paymentMethodLabel(order.paymentChangeTo)}. Esperando a que {order.firstName} lo confirme
                por correo.
              </p>
            ) : order.paymentChangeConfirmedAt ? (
              <p className="mt-3 text-sm leading-relaxed text-ash">
                La clienta confirmó el cambio a {paymentMethodLabel(order.paymentChangeTo || order.paymentMethod)}.
              </p>
            ) : null}
          </section>
        </div>
        {order.exempt ? <p className="mt-4 max-w-2xl text-sm leading-relaxed text-ink">{EXEMPT_INVOICE_NOTE}</p> : null}
        <ul className="mt-6 max-w-3xl divide-y divide-ink/10 border-y border-ink/10">
          {order.lines.map((line, index) => {
            const stock = line.stock === "yes" || line.stock === "no" || line.stock === "reserved" ? line.stock : "pending";
            return (
              <li key={`${line.productId}-${line.color}-${index}`} className="flex flex-col gap-3 py-4">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <p className={stock === "no" ? "text-ash line-through" : undefined}>
                      {line.qty} × {line.name}. Color {line.color}.
                    </p>
                  </div>
                  <p className={stock === "no" ? "text-ash line-through" : undefined}>{formatMoney(line.lineChargeCents)}</p>
                </div>
                {open ? (
                  <form action="/privado/api/admin/shop" method="post" className="flex flex-wrap gap-2">
                    <input type="hidden" name="orderId" value={order.id} />
                    <input type="hidden" name="action" value="stock" />
                    <input type="hidden" name="index" value={String(index)} />
                    <button
                      className={stock === "yes" ? "btn-atelier-solid btn-atelier" : "btn-atelier"}
                      name="stock"
                      value="yes"
                      type="submit"
                      formMethod="post"
                    >
                      {stock === "yes" ? "Confirmado" : "Confirmar"}
                    </button>
                    <button
                      className={stock === "no" ? "btn-atelier-solid btn-atelier" : "btn-atelier"}
                      name="stock"
                      value="no"
                      type="submit"
                      formMethod="post"
                    >
                      {stock === "no" ? "Rechazado" : "Rechazar"}
                    </button>
                    <button
                      className={stock === "reserved" ? "btn-atelier-solid btn-atelier" : "btn-atelier"}
                      name="stock"
                      value="reserved"
                      type="submit"
                      formMethod="post"
                    >
                      {stock === "reserved" ? "Reservado" : "Reservar"}
                    </button>
                  </form>
                ) : (
                  <div className="flex flex-col items-start gap-2">
                    <p className="text-sm text-ash">
                      {stock === "no"
                        ? "Rechazado. No se cobra."
                        : stock === "reserved"
                          ? "Reservado. Se cobra cuando haya stock."
                          : stock === "yes"
                            ? "Confirmado. Se cobra."
                            : ""}
                    </p>
                    {stock === "reserved" && (order.status === "confirmed" || order.status === "shipped") ? (
                      <form action="/privado/api/admin/shop" method="post">
                        <input type="hidden" name="orderId" value={order.id} />
                        <input type="hidden" name="action" value="charge-reserved" />
                        <input type="hidden" name="index" value={String(index)} />
                        <button className="btn-atelier" type="submit">
                          Cobrar reserva
                        </button>
                      </form>
                    ) : null}
                    {stock === "reserved" && line.reservePayUrl ? (
                      <a className="break-all text-sm underline" href={line.reservePayUrl}>
                        Enlace para la clienta
                      </a>
                    ) : null}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
        <div className="mt-4 max-w-xl">
          {open ? (
            <>
              <p className="text-sm text-ash">
                Autorizado {formatMoney(order.totalCents)}
                {order.shippingChargeCents ? ` · envío ${formatMoney(order.shippingChargeCents)}` : " · envío gratis"}
                {(order.paymentFeeCents || 0) > 0
                  ? ` · gestión ${formatMoney(order.paymentFeeCents || 0)}${order.paymentMethod ? ` (${order.paymentMethod})` : ""}`
                  : ""}
              </p>
              <p className="mt-1 font-serif text-3xl">
                A cobrar {charge.pending ? "—" : formatMoney(charge.captureCents)}
              </p>
              {note ? <p className="mt-2 text-sm leading-relaxed text-ash">{note}</p> : null}
            </>
          ) : (
            <>
              <p className="font-serif text-3xl">
                {order.status === "cancelled" ? "Anulado" : "Cobrado"} {formatMoney(order.totalCents)}
                {order.totalCents > 0 ? (order.shippingChargeCents ? ` · envío ${formatMoney(order.shippingChargeCents)}` : " · envío gratis") : ""}
                {(order.paymentFeeCents || 0) > 0 ? ` · gestión ${formatMoney(order.paymentFeeCents || 0)}` : ""}
              </p>
              {charge.reservedCents > 0 && (order.status === "confirmed" || order.status === "shipped") ? (
                <p className="mt-2 text-sm leading-relaxed text-ash">
                  Reservado {formatMoney(charge.reservedCents)}. Se cobra cuando haya stock, con un pago nuevo.
                </p>
              ) : null}
            </>
          )}
        </div>
        <div className="mt-8 flex max-w-xl flex-col gap-6">
          {open ? (
            <form action="/privado/api/admin/shop" method="post" className="flex flex-col gap-4 border border-ink/10 p-4">
              <input type="hidden" name="orderId" value={order.id} />
              <input type="hidden" name="action" value="change-payment" />
              <p className="text-[0.68rem] uppercase tracking-[0.18em] text-ash">Cambiar forma de pago</p>
              <p className="text-sm leading-relaxed text-ink">
                Elige la nueva forma. A la clienta le llega un correo para confirmarlo; el cobro sigue cuando ella acepte.
              </p>
              <label className="field-label">
                Nueva forma de pago
                <select className="field" name="paymentMethod" required defaultValue="">
                  <option value="" disabled>
                    Elige una forma
                  </option>
                  {PAYMENT_CHANGE_OPTIONS.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.label}
                    </option>
                  ))}
                </select>
              </label>
              <button className="btn-atelier self-start" type="submit">
                {pendingPaymentChange(order) ? "Reenviar confirmación" : "Cambiar forma de pago"}
              </button>
            </form>
          ) : null}
          {isBizum && order.status === "confirmed" && !bizumPaid ? (
            <form action="/privado/api/admin/shop" method="post" className="border border-gilt/40 bg-linen/60 p-4">
              <input type="hidden" name="orderId" value={order.id} />
              <input type="hidden" name="action" value="confirm-bizum" />
              <p className="text-sm leading-relaxed text-ink">
                Stock listo. Envía la solicitud de Bizum a {order.phone} por {formatMoney(order.totalCents)}. Cuando entre el pago, marca el check: eso lanza el pedido a Eventae y habilita el envío.
              </p>
              <label className="mt-4 flex items-start gap-3 text-sm normal-case tracking-normal text-ink">
                <input type="checkbox" className="mt-1" name="bizumAck" value="1" required />
                Confirmo que he recibido el Bizum
              </label>
              <button className="btn-atelier-solid btn-atelier mt-4" type="submit">
                Confirmar pago Bizum
              </button>
            </form>
          ) : null}
          {isBizum && bizumPaid ? (
            <p className="text-sm leading-relaxed text-ash">
              Bizum confirmado{order.paymentConfirmedAt ? ` · ${new Date(order.paymentConfirmedAt).toLocaleString("es-ES")}` : ""}.
              {order.eventaeSyncedAt ? " Pedido lanzado a Eventae." : " Sincronización con Eventae pendiente o sin puente configurado."}
            </p>
          ) : null}
          {canShip ? (
            <form action="/privado/api/admin/shop" method="post" className="flex flex-col gap-4">
              <input type="hidden" name="orderId" value={order.id} />
              <input type="hidden" name="action" value="ship" />
              <label className="field-label">
                Mensajería
                <select
                  className="field"
                  name="carrier"
                  defaultValue={(SHIP_CARRIERS as readonly string[]).includes(carrier) ? carrier : "Correos"}
                >
                  {SHIP_CARRIERS.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field-label">
                Código de seguimiento
                <input className="field" name="tracking" required />
              </label>
              <label className="field-label">
                Enlace de seguimiento
                <input className="field" name="trackingUrl" type="url" inputMode="url" placeholder="https://…" />
              </label>
              <p className="text-sm leading-relaxed text-ash">
                Al guardar se envía un correo a la clienta con la compañía, el código y este enlace. Si es Correos y dejas el enlace vacío, se usa el localizador de Correos.
              </p>
              <button className="btn-atelier-solid btn-atelier self-start" type="submit">
                Marcar enviado
              </button>
            </form>
          ) : null}
          {order.status === "confirmed" && isBizum && !bizumPaid ? (
            <p className="text-sm leading-relaxed text-ash">El envío se desbloquea cuando marques el pago Bizum.</p>
          ) : null}
          {order.status === "confirmed" || order.status === "shipped" ? (
            <form action="/privado/api/admin/shop" method="post">
              <input type="hidden" name="orderId" value={order.id} />
              <input type="hidden" name="action" value="refund" />
              <button className="text-[0.68rem] uppercase tracking-[0.16em] text-ash hover:text-ink" type="submit">
                Anular y devolver el dinero
              </button>
            </form>
          ) : null}
          <div className="flex flex-wrap gap-5 text-sm">
            {order.invoiceNumber ? (
              <a className="underline" href={`/api/shop/invoice?id=${order.id}`}>
                Factura {order.invoiceNumber}
              </a>
            ) : null}
            {order.creditNumber ? (
              <a className="underline" href={`/api/shop/invoice?id=${order.id}&tipo=rectificativa`}>
                Rectificativa {order.creditNumber}
              </a>
            ) : null}
            {order.tracking ? (
              (() => {
                const trackHref = resolveTrackingUrl(order.carrier || "Correos", order.tracking, order.trackingUrl);
                return trackHref ? (
                  <a className="underline" href={trackHref} target="_blank" rel="noreferrer">
                    {order.carrier || "Envío"} · {order.tracking}
                  </a>
                ) : (
                  <span>
                    {order.carrier} {order.tracking}
                  </span>
                );
              })()
            ) : null}
          </div>
        </div>
      </div>
      {open ? (
        <div className="shrink-0 border-t border-ink/10 bg-porcelain py-4">
          <div className="flex max-w-xl flex-col gap-3">
            {pendingPaymentChange(order) ? (
              <p className="text-sm leading-relaxed text-ash">
                El cobro espera a que la clienta confirme el cambio a {paymentMethodLabel(order.paymentChangeTo)}.
              </p>
            ) : order.status === "pending_payment" ? (
              <p className="text-sm leading-relaxed text-ash">
                La clienta aún no ha terminado el pago. No anules si ya pediste el material: envíale el enlace del pedido para que complete Sequra u otra pasarela. Cuando Stripe reserve el importe, podrás cobrar.
              </p>
            ) : null}
            {order.status !== "pending_payment" && charge.pending ? (
              <p className="text-sm leading-relaxed text-ash">Cuando cada artículo esté confirmado, reservado o rechazado, el botón cobra solo lo confirmado.</p>
            ) : null}
            <form action="/privado/api/admin/shop" method="post">
              <input type="hidden" name="orderId" value={order.id} />
              <input type="hidden" name="action" value="confirm" />
              <button className="btn-atelier-solid btn-atelier w-full" type="submit" disabled={pendingPaymentChange(order)}>
                {charge.pending
                  ? isBizum
                    ? "Finalizar pedido"
                    : "Finalizar pedido y cobrar"
                  : isBizum
                    ? charge.captureCents > 0
                      ? `Finalizar y pedir Bizum de ${formatMoney(charge.captureCents)}`
                      : "Dejar reservado sin Bizum ahora"
                    : charge.captureCents > 0
                      ? `Cobrar ${formatMoney(charge.captureCents)}`
                      : "Dejar reservado sin cobrar ahora"}
              </button>
            </form>
            <form action="/privado/api/admin/shop" method="post">
              <input type="hidden" name="orderId" value={order.id} />
              <input type="hidden" name="action" value="release" />
              <button className="btn-atelier w-full" type="submit">
                Anular el pedido
              </button>
            </form>
          </div>
        </div>
      ) : null}
    </PortalFrame>
  );
}

function chargeNote(charge: { pending: boolean; droppedCents: number; reservedCents: number }) {
  if (charge.pending) {
    return "Marca cada artículo. Confirmar entra en este cobro. Reservar se deja para cuando haya stock. Rechazar sale del total.";
  }
  if (charge.droppedCents > 0) return `Rechazado ${formatMoney(charge.droppedCents)}, no se cobra.`;
  if (charge.reservedCents === 0) return "Todo confirmado. Se cobra el importe autorizado.";
  return "";
}
