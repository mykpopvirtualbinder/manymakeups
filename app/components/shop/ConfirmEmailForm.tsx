"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

export function ConfirmEmailForm({ token }: { token: string }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  async function confirm() {
    setBusy(true);
    setError("");
    const response = await fetch("/api/shop/confirm-email", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token }),
    });
    const data = (await response.json().catch(() => null)) as { error?: string } | null;
    setBusy(false);
    if (!response.ok) {
      setError(data?.error || "No he podido confirmar el correo.");
      return;
    }
    setDone(true);
    router.push("/tienda/cuenta?confirmado=1");
  }

  if (!token) {
    return (
      <div className="max-w-xl">
        <p className="text-ash">Falta el enlace de confirmación. Entra en tu cuenta y pide uno nuevo.</p>
        <Link className="btn-atelier mt-6 inline-flex" href="/tienda/cuenta">
          Ir a tu cuenta
        </Link>
      </div>
    );
  }

  if (done) return <p className="text-ash">Correo confirmado. Te llevo a tu cuenta…</p>;

  return (
    <div className="max-w-xl">
      <p className="text-base leading-relaxed text-ash">
        Pulsa el botón para activar tu cuenta. Así comprobamos que este correo es tuyo.
      </p>
      {error ? <p className="mt-4 text-sm text-ink">{error}</p> : null}
      <button className="btn-atelier-solid btn-atelier mt-6" type="button" onClick={confirm} disabled={busy}>
        {busy ? "Confirmando…" : "Confirmar mi correo"}
      </button>
    </div>
  );
}
