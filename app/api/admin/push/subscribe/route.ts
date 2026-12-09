import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/portal/session";
import { getVapidPublicKey, removeAdminPushSubscription, upsertAdminPushSubscription } from "@/lib/portal/web-push";

export const runtime = "nodejs";

export async function GET() {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "No autorizado." }, { status: 401 });
  const publicKey = getVapidPublicKey();
  if (!publicKey) return NextResponse.json({ error: "Faltan las claves de notificación en Vercel." }, { status: 503 });
  return NextResponse.json({ publicKey });
}

export async function POST(req: Request) {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "No autorizado." }, { status: 401 });
  if (!getVapidPublicKey() || !(process.env.VAPID_PRIVATE_KEY || "").trim()) {
    return NextResponse.json({ error: "Faltan las claves de notificación en Vercel." }, { status: 503 });
  }
  try {
    const body = (await req.json()) as {
      endpoint?: string;
      keys?: { p256dh?: string; auth?: string };
      userAgent?: string;
    };
    const saved = await upsertAdminPushSubscription({
      endpoint: String(body.endpoint || ""),
      keys: { p256dh: String(body.keys?.p256dh || ""), auth: String(body.keys?.auth || "") },
      userAgent: String(body.userAgent || ""),
    });
    return NextResponse.json({ ok: true, count: saved.count });
  } catch {
    return NextResponse.json({ error: "No se ha podido guardar este dispositivo." }, { status: 400 });
  }
}

export async function DELETE(req: Request) {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "No autorizado." }, { status: 401 });
  try {
    const body = (await req.json()) as { endpoint?: string };
    const saved = await removeAdminPushSubscription(String(body.endpoint || ""));
    return NextResponse.json({ ok: true, count: saved.count });
  } catch {
    return NextResponse.json({ error: "No se ha podido quitar este dispositivo." }, { status: 400 });
  }
}
