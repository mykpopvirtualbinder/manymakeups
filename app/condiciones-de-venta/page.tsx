import { LegalDoc } from "@/app/components/LegalDoc";
import { PolicyAck } from "@/app/components/shop/PolicyAck";
import { SaleTermsBody } from "@/app/components/shop/SaleTermsBody";
import { getLocale, getMessages, pageMeta } from "@/lib/i18n";
import type { Metadata } from "next";

export async function generateMetadata(): Promise<Metadata> {
  const t = getMessages(await getLocale());
  return pageMeta({
    path: "/condiciones-de-venta",
    title: "Términos y Condiciones Generales de Venta",
    description: "Términos de venta de las extensiones de Many Makeups by Ana Zarza. Reserva del pago, factura, aduanas y reclamaciones.",
  });
}

export default async function CondicionesPage() {
  const t = getMessages(await getLocale());
  return (
    <LegalDoc
      kicker={t.legal.kicker}
      title="Términos y Condiciones Generales de Venta"
      updated="6 de noviembre de 2026"
      updatedLabel="Última actualización"
    >
      <PolicyAck />
      <SaleTermsBody />
    </LegalDoc>
  );
}
