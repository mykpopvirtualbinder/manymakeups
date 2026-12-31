import { ConfirmEmailForm } from "@/app/components/shop/ConfirmEmailForm";
import { ShopFrame } from "@/app/components/shop/ShopFrame";
import type { Metadata } from "next";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Confirmar correo",
  robots: { index: false, follow: false },
};

export default async function ConfirmEmailPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const token = String((await searchParams).token || "").trim();
  return (
    <ShopFrame kicker="Tienda" title="Confirma tu correo." lead="Un paso más y tu cuenta queda lista para comprar.">
      <ConfirmEmailForm token={token} />
    </ShopFrame>
  );
}
