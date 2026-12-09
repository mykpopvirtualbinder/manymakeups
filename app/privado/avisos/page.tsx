import { MailSetupNotice } from "@/app/components/portal/MailSetupNotice";
import { PortalFrame, PortalNotice } from "@/app/components/portal/PortalFrame";
import { PushNotificationsCard } from "@/app/components/portal/PushNotificationsCard";
import { StudioAside } from "@/app/components/portal/StudioAside";
import { StudioInbox } from "@/app/components/portal/StudioInbox";
import { fullName } from "@/lib/portal/names";
import { requireAdmin } from "@/lib/portal/session";
import { listClients, listNotices, portalStoreClosed } from "@/lib/portal/store";
import { StoreClosed } from "@/app/components/portal/StoreClosed";
import { redirect } from "next/navigation";
import type { Metadata } from "next";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Avisos",
  robots: { index: false, follow: false },
};

export default async function StudioInboxPage({
  searchParams,
}: {
  searchParams: Promise<{ ok?: string; error?: string }>;
}) {
  const admin = await requireAdmin();
  if (!admin) redirect("/privado");
  let clients;
  let notices;
  try {
    clients = await listClients();
    notices = (await listNotices()).filter((notice) => !notice.fromStudio);
  } catch (err) {
    if (portalStoreClosed(err)) return <StoreClosed />;
    throw err;
  }
  const unread = notices.filter((notice) => !notice.read).length;
  const { ok, error } = await searchParams;

  return (
    <PortalFrame
      pinned
      kicker="Estudio"
      title="Avisos"
      lead={
        unread
          ? `Tienes ${unread} aviso${unread === 1 ? "" : "s"} sin leer.`
          : "Cuando una clienta cambia algo, sube o quita fotos, o escribe, el aviso aparece aquí."
      }
      studio
      aside={<StudioAside />}
    >
      <div data-portal-scroll className="min-h-0 flex-1 overflow-y-auto overscroll-contain pb-16">
      <MailSetupNotice />
      <div className="mb-6">
        <PushNotificationsCard />
      </div>
      {ok === "respuesta" ? (
        <PortalNotice>Respuesta enviada a su correo.</PortalNotice>
      ) : null}
      {error === "respuesta" ? <PortalNotice>Escribe un texto para responder.</PortalNotice> : null}
      {error === "correo" ? (
        <PortalNotice>
          He guardado la respuesta aquí, pero no he podido enviarle el correo. Falta RESEND_API_KEY
          en Vercel.
        </PortalNotice>
      ) : null}
      {notices.length ? (
        <StudioInbox
          notices={notices}
          clients={clients.map((client) => ({
            id: client.id,
            name: fullName(client.event, client.name),
            email: client.email,
            files: [...client.inspiration, ...client.documents].map((file) => ({ id: file.id, name: file.name })),
          }))}
        />
      ) : (
        <p className="text-sm text-ash">Todavía no hay avisos.</p>
      )}
      </div>
    </PortalFrame>
  );
}
