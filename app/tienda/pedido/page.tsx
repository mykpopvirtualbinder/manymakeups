import { CheckoutForm } from "@/app/components/shop/CheckoutForm";
import { ShopFrame } from "@/app/components/shop/ShopFrame";
import Link from "next/link";
import { paymentMode } from "@/lib/shop/payments";
import { getShopCustomer } from "@/lib/shop/session";
import { customerEmailConfirmed, toPublicCustomer } from "@/lib/shop/types";
import type { Metadata } from "next";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Pago",
  robots: { index: false, follow: false },
};

export default async function CheckoutPage() {
  const customer = await getShopCustomer();
  if (!customer) redirect("/tienda/cuenta?next=/tienda/pedido");
  const mode = paymentMode();

  return (
    <ShopFrame
      kicker="Tienda"
      title="Pago."
      lead="Revisa la dirección. El importe se reserva y solo se cobra cuando confirmo que el modelo y el color están disponibles."
    >
      {mode === "unavailable" ? (
        <p>El pago no está disponible hasta conectar la pasarela.</p>
      ) : !customerEmailConfirmed(customer) ? (
        <div className="max-w-xl">
          <p>Confirma tu correo antes de comprar. Te he enviado el enlace a {customer.email}.</p>
          <Link className="btn-atelier mt-6 inline-flex" href="/tienda/cuenta">
            Ir a tu cuenta
          </Link>
        </div>
      ) : (
        <CheckoutForm customer={toPublicCustomer(customer)} local={mode === "local"} />
      )}
    </ShopFrame>
  );
}
