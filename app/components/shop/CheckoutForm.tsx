"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { getProduct, productName } from "@/lib/shop/catalog";
import { getColor } from "@/lib/shop/colors";
import { isExemptProvince } from "@/lib/shop/places";
import { EXEMPT_CHECKOUT_NOTE, quoteOrder } from "@/lib/shop/quote";
import type { PublicCustomer } from "@/lib/shop/types";
import { AddressFields, type AddressValue } from "./AddressFields";
import { PayBox } from "./PayBox";
import { PolicyReaderModal } from "./PolicyReaderModal";
import { QuoteList } from "./QuoteList";
import { readCart, writeCart, type CartLine } from "./cart-store";
import { allPoliciesRead, clearPolicyAck, onPolicyAck, readPolicyAck, type PolicyKey } from "./policy-ack";

const POLICY_LINKS: Array<{ key: PolicyKey; label: string }> = [
  { key: "sale", label: "condiciones de venta" },
  { key: "shipping", label: "envíos" },
  { key: "returns", label: "devoluciones" },
];

export function CheckoutForm({ customer, local }: { customer: PublicCustomer; local: boolean }) {
  const [address, setAddress] = useState<AddressValue>({
    street: customer.street,
    extra: customer.extra,
    postalCode: customer.postalCode,
    city: customer.city,
    province: customer.province,
  });
  const [dni, setDni] = useState(customer.dni);
  const [wantsInvoice, setWantsInvoice] = useState(false);
  const [accepted, setAccepted] = useState(false);
  const [policies, setPolicies] = useState({ sale: false, shipping: false, returns: false });
  const [readerOpen, setReaderOpen] = useState(false);
  const [readerStart, setReaderStart] = useState(0);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [paymentChoice, setPaymentChoice] = useState<"stripe" | "bizum">("stripe");
  const [lines, setLines] = useState<CartLine[] | null>(null);
  const [payment, setPayment] = useState<{
    clientSecret: string;
    publishableKey: string;
    orderId: string;
    baseTotalCents: number;
  } | null>(null);
  const exempt = isExemptProvince(address.province);
  const invoice = exempt || wantsInvoice;
  const policiesReady = allPoliciesRead(policies);

  useEffect(() => {
    setLines(readCart());
    clearPolicyAck();
    const sync = () => {
      const next = readPolicyAck();
      setPolicies(next);
      if (!allPoliciesRead(next)) setAccepted(false);
    };
    return onPolicyAck(sync);
  }, []);

  const detailed = useMemo(() => {
    if (!lines) return [];
    return lines.flatMap((line) => {
      const product = getProduct(line.productId);
      const color = getColor(line.color);
      if (!product || !color) return [];
      return [{ ...line, product, color }];
    });
  }, [lines]);

  const goods = detailed.reduce((sum, line) => sum + line.product.priceCents * line.qty, 0);
  const quote = useMemo(() => quoteOrder(goods, exempt), [goods, exempt]);

  function updateCart(next: CartLine[]) {
    setLines(next);
    writeCart(next);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!policiesReady) {
      setError("Lee las condiciones de venta, los envíos y las devoluciones antes de continuar.");
      return;
    }
    if (!accepted) {
      setError("Acepta las condiciones de venta para continuar.");
      return;
    }
    if (!lines?.length) {
      setError("La cesta está vacía.");
      return;
    }
    setBusy(true);
    setError("");
    const choice = local ? "stripe" : paymentChoice;
    const response = await fetch("/api/shop/checkout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...address,
        dni,
        wantsInvoice: invoice,
        accepted: true,
        lines,
        paymentChoice: choice === "bizum" ? "bizum" : "stripe",
      }),
    });
    const data = (await response.json().catch(() => null)) as {
      error?: string;
      mode?: string;
      orderId?: string;
      clientSecret?: string | null;
      publishableKey?: string;
      totalCents?: number;
    } | null;
    setBusy(false);
    if (!response.ok || !data?.orderId) {
      setError(data?.error || "No he podido preparar el pedido.");
      return;
    }
    if (data.mode === "local" || data.mode === "bizum" || !data.clientSecret) {
      window.location.href = `/tienda/pedido/${data.orderId}`;
      return;
    }
    if (!data.publishableKey) {
      setError("No he podido abrir la ventana de pago.");
      return;
    }
    setPayment({
      clientSecret: data.clientSecret,
      publishableKey: data.publishableKey,
      orderId: data.orderId,
      baseTotalCents: data.totalCents ?? quote.totalCents,
    });
  }

  if (lines === null) return <p className="text-ash">Cargando la cesta…</p>;

  if (!detailed.length) {
    return (
      <div>
        <p className="text-ash">La cesta está vacía.</p>
        <a className="btn-atelier mt-6" href="/tienda">
          Ver la tienda
        </a>
      </div>
    );
  }

  if (payment) {
    return <PayBox {...payment} exempt={exempt} />;
  }

  return (
    <form className="grid gap-10 lg:grid-cols-[1.15fr_0.85fr]" onSubmit={submit}>
      <div className="flex flex-col gap-4">
        <p className="text-sm text-ash">
          {customer.firstName} {customer.lastName} · {customer.email} · {customer.phone}
        </p>
        <AddressFields value={address} onChange={(patch) => setAddress((current) => ({ ...current, ...patch }))} />
        {exempt ? (
          <p className="border border-gilt/50 bg-linen/70 px-4 py-3 text-sm leading-relaxed text-ink">{EXEMPT_CHECKOUT_NOTE}</p>
        ) : (
          <label className="flex items-start gap-3 text-sm normal-case tracking-normal text-ink">
            <input type="checkbox" className="mt-1" checked={wantsInvoice} onChange={(event) => setWantsInvoice(event.target.checked)} />
            Quiero factura del pedido
          </label>
        )}
        {exempt ? <p className="text-sm text-ash">En Canarias, Ceuta y Melilla el DNI y la factura son obligatorios para la aduana.</p> : null}
        <label className="field-label">
          DNI o NIE {invoice ? "" : "(opcional)"}
          <input className="field" value={dni} required={invoice} onChange={(event) => setDni(event.target.value)} />
        </label>
        <div className="space-y-2">
          <label className={`flex items-start gap-3 text-sm normal-case tracking-normal ${policiesReady ? "text-ink" : "text-ash"}`}>
            <input
              type="checkbox"
              className="mt-1"
              checked={accepted}
              disabled={!policiesReady}
              onChange={(event) => {
                if (!policiesReady) return;
                setAccepted(event.target.checked);
              }}
            />
            <span>
              He leído las{" "}
              {POLICY_LINKS.map((item, index) => (
                <span key={item.key}>
                  {index === 1 ? ", los " : index === 2 ? " y las " : ""}
                  <button
                    type="button"
                    className={`underline ${policies[item.key] ? "text-ink" : "text-gilt"}`}
                    onClick={() => {
                      const firstUnread = POLICY_LINKS.findIndex((entry) => !policies[entry.key]);
                      const clicked = POLICY_LINKS.findIndex((entry) => entry.key === item.key);
                      setReaderStart(firstUnread >= 0 ? firstUnread : Math.max(0, clicked));
                      setReaderOpen(true);
                    }}
                  >
                    {item.label}
                    {policies[item.key] ? " ✓" : ""}
                  </button>
                </span>
              ))}
              .
            </span>
          </label>
          {!policiesReady ? (
            <p className="text-sm leading-relaxed text-ash">
              Pulsa un enlace y lee cada documento hasta el final. El cheque se activará al terminar los tres.
            </p>
          ) : null}
        </div>
        {!local ? (
          <fieldset className="space-y-3">
            <legend className="text-[0.68rem] uppercase tracking-[0.18em] text-ash">Forma de pago</legend>
            <label className="flex items-start gap-3 text-sm normal-case tracking-normal text-ink">
              <input
                type="radio"
                className="mt-1"
                name="paymentChoice"
                checked={paymentChoice === "stripe"}
                onChange={() => setPaymentChoice("stripe")}
              />
              <span>
                Tarjeta, Klarna, Sequra, Revolut Pay o PayPal
                <span className="mt-1 block text-ash">Se reserva el importe; no se cobra hasta confirmar el stock.</span>
              </span>
            </label>
            <label className="flex items-start gap-3 text-sm normal-case tracking-normal text-ink">
              <input
                type="radio"
                className="mt-1"
                name="paymentChoice"
                checked={paymentChoice === "bizum"}
                onChange={() => setPaymentChoice("bizum")}
              />
              <span>
                Bizum
                <span className="mt-1 block text-ash">
                  Confirmo el stock y te envío yo la solicitud de Bizum al teléfono de tu cuenta. Hasta entonces no hay cobro.
                </span>
              </span>
            </label>
          </fieldset>
        ) : null}
        {error ? <p className="text-sm text-ink">{error}</p> : null}
        <button className="btn-atelier-solid btn-atelier self-start" type="submit" disabled={busy || !policiesReady || !accepted}>
          {busy
            ? "Preparando…"
            : local
              ? "Reservar pedido"
              : paymentChoice === "bizum"
                ? "Hacer pedido con Bizum"
                : "Continuar al pago"}
        </button>
        {local ? (
          <p className="text-sm leading-relaxed text-ash">
            Estamos en local: el pedido se anota como reservado y no se carga ninguna tarjeta. Cuando la pasarela esté conectada, este paso retendrá el importe sin cobrarlo hasta confirmar el stock.
          </p>
        ) : null}
      </div>
      <aside className="h-fit border border-ink/10 p-5">
        <ul className="mb-5 space-y-4 border-b border-ink/10 pb-5">
          {detailed.map((line) => (
            <li key={`${line.productId}-${line.color.code}`} className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="font-serif text-xl leading-tight">{productName(line.product)}</p>
                <p className="mt-1 text-xs text-ash">
                  {line.color.code} · {line.color.name}
                </p>
                <label className="mt-1.5 inline-flex flex-col gap-0.5 text-[0.58rem] uppercase tracking-[0.12em] text-ash">
                  Cant.
                  <input
                    className="field h-6 w-10 px-1 py-0 text-center text-xs normal-case tracking-normal"
                    type="number"
                    min={1}
                    max={5}
                    value={line.qty}
                    onChange={(event) => {
                      const qty = Math.min(5, Math.max(1, Number(event.target.value) || 1));
                      updateCart(
                        lines.map((item) =>
                          item.productId === line.productId && item.color === line.color.code ? { ...item, qty } : item,
                        ),
                      );
                    }}
                  />
                </label>
              </div>
              <button
                type="button"
                className="inline-flex size-5 shrink-0 items-center justify-center text-sm leading-none text-ash hover:text-ink"
                aria-label="Quitar"
                onClick={() =>
                  updateCart(lines.filter((item) => !(item.productId === line.productId && item.color === line.color.code)))
                }
              >
                ×
              </button>
            </li>
          ))}
        </ul>
        <QuoteList quote={quote} />
      </aside>
      <PolicyReaderModal
        key={readerOpen ? `open-${readerStart}` : "closed"}
        open={readerOpen}
        startAt={readerStart}
        onClose={() => setReaderOpen(false)}
      />
    </form>
  );
}
