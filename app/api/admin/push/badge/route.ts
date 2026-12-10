import { NextResponse } from "next/server";
import { unseenSnapshot } from "@/lib/portal/mail-store";
import { requireAdmin } from "@/lib/portal/session";
import { listNotices, portalStoreClosed } from "@/lib/portal/store";

export const runtime = "nodejs";

/** Cuenta avisos y correo sin leer para la burbuja del icono de la app. */
export async function GET() {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "No autorizado." }, { status: 401 });

  let notices = 0;
  try {
    notices = (await listNotices()).filter((notice) => !notice.read && !notice.fromStudio).length;
  } catch (err) {
    if (!portalStoreClosed(err)) throw err;
  }

  let mail = 0;
  try {
    const snapshot = await unseenSnapshot();
    mail = Object.values(snapshot.counts).reduce((sum, value) => sum + (Number(value) || 0), 0);
  } catch {
    mail = 0;
  }

  return NextResponse.json({ count: Math.max(0, notices + mail) });
}
