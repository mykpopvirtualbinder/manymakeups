"use client";

import { Elements, PaymentElement, useElements, useStripe } from "@stripe/react-stripe-js";
import { loadStripe, type Stripe, type StripePaymentElementChangeEvent } from "@stripe/stripe-js";
import { useRef, useState } from "react";
import { applyPaymentFee, EXEMPT_CHECKOUT_NOTE, formatMoney, isFeePaymentMethod } from "@/lib/shop/quote";

const cache = new Map<string, Promise<Stripe | null>>();

function stripePromise(key: string) {
  const found = cache.get(key);
  if (found) return found;
  const created = loadStripe(key);
  cache.set(key, created);
  return created;
}

export function PayBox({
  clientSecret,
  publishableKey,
  orderId,
  baseTotalCents,
  exempt,
  lockedMethod,
}: {
  clientSecret: string;
  publishableKey: string;
  orderId: string;
  baseTotalCents: number;
  exempt: boolean;
  lockedMethod?: string;
}) {
  return (
    <Elements stripe={stripePromise(publishableKey)} options={{ clientSecret, appearance: { variables: { colorPrimary: "#1a1613", colorBackground: "#f4f1ea", colorText: "#1a1613", borderRadius: "0px" } } }}>
      <PaymentForm orderId={orderId} baseTotalCents={baseTotalCents} exempt={exempt} lockedMethod={lockedMethod} />
    </Elements>
  );
}

function PaymentForm({
  orderId,
  baseTotalCents,
  exempt,
  lockedMethod,
}: {
  orderId: string;
  baseTotalCents: number;
  exempt: boolean;
  lockedMethod?: string;
}) {
  const stripe = useStripe();
  const elements = useElements();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [method, setMethod] = useState(lockedMethod || "");
  const lockedQuote = lockedMethod
    ? applyPaymentFee(
        {
          exempt,
          goodsGrossCents: baseTotalCents,
          goodsChargeCents: baseTotalCents,
          shippingGrossCents: 0,
          shippingChargeCents: 0,
          ivaCents: 0,
          totalCents: baseTotalCents,
          freeShipping: true,
        },
        lockedMethod,
      )
    : null;
  const [amount, setAmount] = useState(lockedQuote?.totalCents ?? baseTotalCents);
  const [fee, setFee] = useState(lockedQuote?.paymentFeeCents || 0);
  const syncing = useRef(false);
  const lastMethod = useRef("");

  async function syncFee(nextMethod: string) {
    if (lockedMethod && nextMethod && nextMethod !== lockedMethod) {
      setError("Este pedido ya tiene la forma de pago confirmada.");
      return;
    }
    if (!nextMethod || nextMethod === lastMethod.current || syncing.current) return;
    syncing.current = true;
    lastMethod.current = nextMethod;
    setMethod(nextMethod);
    setError("");
    const preview = applyPaymentFee(
      {
        exempt,
        goodsGrossCents: baseTotalCents,
        goodsChargeCents: baseTotalCents,
        shippingGrossCents: 0,
        shippingChargeCents: 0,
        ivaCents: 0,
        totalCents: baseTotalCents,
        freeShipping: true,
      },
      nextMethod,
    );
    setAmount(preview.totalCents);
    setFee(preview.paymentFeeCents || 0);
    try {
      const response = await fetch("/api/shop/checkout/fee", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId, method: nextMethod }),
      });
      const data = (await response.json().catch(() => null)) as {
        error?: string;
        totalCents?: number;
        paymentFeeCents?: number;
      } | null;
      if (!response.ok || typeof data?.totalCents !== "number") {
        setError(data?.error || "No he podido actualizar el importe con esta forma de pago.");
        lastMethod.current = "";
        return;
      }
      setAmount(data.totalCents);
      setFee(data.paymentFeeCents || 0);
      await elements?.fetchUpdates();
    } catch {
      setError("No he podido actualizar el importe con esta forma de pago.");
      lastMethod.current = "";
    } finally {
      syncing.current = false;
    }
  }

  function onPaymentChange(event: StripePaymentElementChangeEvent) {
    const next = String(event.value?.type || "").toLowerCase();
    if (!next) return;
    void syncFee(next);
  }

  return (
    <form
      className="max-w-xl"
      onSubmit={async (event) => {
        event.preventDefault();
        if (!stripe || !elements) return;
        setBusy(true);
        setError("");
        const returnUrl = `${window.location.origin}/tienda/pedido/${orderId}`;
        const result = await stripe.confirmPayment({
          elements,
          confirmParams: { return_url: returnUrl },
          redirect: "if_required",
        });
        if (result.error) {
          setBusy(false);
          setError(result.error.message || "No se ha podido reservar el pago.");
          return;
        }
        window.location.href = returnUrl;
      }}
    >
      <p className="font-serif text-3xl">{formatMoney(amount)}</p>
      {fee > 0 || isFeePaymentMethod(method) ? (
        <p className="mt-2 text-sm text-ink">
          Incluye {formatMoney(fee)} de gestión de pago (6 %) por la pasarela elegida.
        </p>
      ) : null}
      <p className="mt-3 text-sm leading-relaxed text-ash">
        Se reserva este importe. No se cobra hasta que confirme el stock. Si no hay, anulo la reserva y no se te cobra. La retención suele durar unos 7 días.
      </p>
      {exempt ? <p className="mt-4 border border-gilt/50 bg-linen/70 px-4 py-3 text-sm leading-relaxed text-ink">{EXEMPT_CHECKOUT_NOTE}</p> : null}
      <div className="mt-6">
        <PaymentElement onChange={onPaymentChange} />
      </div>
      {error ? <p className="mt-4 text-sm text-ink">{error}</p> : null}
      <button className="btn-atelier-solid btn-atelier mt-6" type="submit" disabled={!stripe || busy}>
        {busy ? "Reservando…" : "Reservar el importe"}
      </button>
    </form>
  );
}
