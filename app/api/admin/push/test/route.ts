import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/portal/session";
import { sendAdminPush } from "@/lib/portal/web-push";

export const runtime = "nodejs";

export async function POST() {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "No autorizado." }, { status: 401 });
  const result = await sendAdminPush({
    title: "Many Makeups Estudio",
    body: "Las notificaciones están activas en este dispositivo.",
    url: "/privado/avisos",
    tag: "mm-push-test",
  });
  if (!result.sent) {
    return NextResponse.json({ error: "Activa primero las notificaciones en este dispositivo." }, { status: 400 });
  }
  return NextResponse.json({ ok: true, sent: result.sent });
}
