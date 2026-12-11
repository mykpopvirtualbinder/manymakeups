import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/portal/session";
import {
  deleteMessages,
  dropOutbox,
  listMailbox,
  moveMessages,
  publicMailError,
  readAttachment,
  readMessage,
  readOutbox,
  sendMail,
  setMessagesSeen,
  unseenSnapshot,
} from "@/lib/portal/mail-store";
import { binderAct, binderMailError, binderUnseen, listBinder, readBinder, readBinderFile, sendBinderMessage } from "@/lib/portal/binder-mail";
import { hostaliaMailError, koraAct, koraUnseen, listKora, readKora, readKoraFile, sendKora } from "@/lib/portal/hostalia-mail";
import { hotmailAct, hotmailMailError, hotmailUnseen, listHotmail, listHotmailDrafts, readHotmail, readHotmailFile, saveHotmailDraft, sendHotmail } from "@/lib/portal/microsoft-mail";
import { MAILBOXES, mailboxByKey, type MailFolder, type MailboxKey } from "@/lib/portal/mailboxes";
import { mailPreviewEnabled, previewById, previewSummaries } from "@/lib/portal/mail-preview";
import { deleteDrafts, listDrafts, readDraft, saveDraft } from "@/lib/portal/mail-drafts";

export const runtime = "nodejs";
export const maxDuration = 60;

async function forgetDraft(id: string) {
  if (id) await deleteDrafts([id]).catch(() => undefined);
}

function sendResult(stored: boolean) {
  if (stored) return NextResponse.json({ ok: true });
  return NextResponse.json({
    ok: true,
    warning: "El correo ha salido y lleva la firma dentro. La copia no entra en Enviados: el almacén de Vercel está suspendido. Entra en Vercel, Storage, y reactiva el Blob.",
  });
}

function parseFolder(value: string | null | undefined): MailFolder | null {
  if (value === "inbox" || value === "sent" || value === "archive" || value === "junk" || value === "trash") return value;
  return null;
}

export async function GET(req: Request) {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "No autorizado." }, { status: 401 });
  const url = new URL(req.url);
  if (url.searchParams.get("unseen") === "1") {
    const counts = { info: 0, accounting: 0, formaciones: 0, comercial: 0, management: 0, binder: 0, hotmail: 0, kora: 0 } as Record<MailboxKey | "binder" | "hotmail" | "kora", number>;
    const items: Array<{ id: string; account: string; from: string; subject: string }> = [];
    try {
      const snapshot = await unseenSnapshot();
      Object.assign(counts, snapshot.counts);
      items.push(...snapshot.items);
    } catch {
      /* The local preview still opens when the store is closed. */
    }
    try {
      const extra = await binderUnseen();
      counts.binder = extra.count;
      items.push(...extra.items);
    } catch {
      /* Binder stays quiet */
    }
    try {
      const extra = await hotmailUnseen();
      counts.hotmail = extra.count;
      items.push(...extra.items);
    } catch {
      /* Hotmail stays quiet until it is connected */
    }
    try {
      const extra = await koraUnseen();
      counts.kora = extra.count;
      items.push(...extra.items);
    } catch {
      /* Koragenda stays quiet until Hostalia is configured */
    }
    if (mailPreviewEnabled()) {
      const samples = previewSummaries();
      counts.info += samples.length;
      items.unshift(...samples.map((row) => ({ id: row.id, account: "info" as const, from: row.from, subject: row.subject })));
    }
    return NextResponse.json({ counts, items });
  }
  if (url.searchParams.get("drafts") === "1") {
    const folder = await draftFolder(url.searchParams.get("account") || "");
    return NextResponse.json({ count: folder.count, messages: folder.messages, counts: folder.counts });
  }
  const draftId = url.searchParams.get("draft") || "";
  if (draftId) {
    const draft = await readDraft(draftId);
    if (!draft) return NextResponse.json({ error: "Ese borrador ya no está." }, { status: 404 });
    return NextResponse.json({ draft });
  }
  const accountParam = url.searchParams.get("account") || "";
  if (accountParam === "binder") {
    try {
      const fileId = url.searchParams.get("file") || "";
      const messageId = url.searchParams.get("id") || "";
      if (fileId) {
        const found = await readBinderFile(fileId);
        const filename = encodeURIComponent(found.filename);
        const inline = found.contentType.startsWith("image/");
        return new NextResponse(new Uint8Array(found.bytes), {
          headers: {
            "Content-Type": found.contentType,
            "Content-Disposition": `${inline ? "inline" : "attachment"}; filename*=UTF-8''${filename}`,
            "Cache-Control": "private, no-store",
          },
        });
      }
      if (messageId) {
        const message = await readBinder(messageId);
        return NextResponse.json({ message });
      }
      const messages = await listBinder(parseFolder(url.searchParams.get("folder")) || "inbox");
      return NextResponse.json({ messages });
      } catch (err) {
      const pub = binderMailError(err);
      return NextResponse.json({ error: pub.error }, { status: pub.status });
    }
  }
  if (accountParam === "hotmail") {
    try {
      const fileId = url.searchParams.get("file") || "";
      const messageId = url.searchParams.get("id") || "";
      if (fileId && messageId) {
        const found = await readHotmailFile(messageId, fileId);
        const filename = encodeURIComponent(found.filename);
        const inline = found.contentType.startsWith("image/");
        return new NextResponse(new Uint8Array(found.bytes), {
          headers: {
            "Content-Type": found.contentType,
            "Content-Disposition": `${inline ? "inline" : "attachment"}; filename*=UTF-8''${filename}`,
            "Cache-Control": "private, no-store",
          },
        });
      }
      if (messageId) return NextResponse.json({ message: await readHotmail(messageId) });
      return NextResponse.json({ messages: await listHotmail(parseFolder(url.searchParams.get("folder")) || "inbox") });
    } catch (err) {
      const pub = hotmailMailError(err);
      return NextResponse.json({ error: pub.error, connect: pub.connect }, { status: pub.status });
    }
  }
  if (accountParam === "kora") {
    try {
      const fileId = url.searchParams.get("file") || "";
      const messageId = url.searchParams.get("id") || "";
      const folder = parseFolder(url.searchParams.get("folder")) || "inbox";
      if (fileId && messageId) {
        const found = await readKoraFile(messageId, fileId, folder);
        const filename = encodeURIComponent(found.filename);
        const inline = found.contentType.startsWith("image/");
        return new NextResponse(new Uint8Array(found.bytes), {
          headers: {
            "Content-Type": found.contentType,
            "Content-Disposition": `${inline ? "inline" : "attachment"}; filename*=UTF-8''${filename}`,
            "Cache-Control": "private, no-store",
          },
        });
      }
      if (messageId) return NextResponse.json({ message: await readKora(messageId, folder) });
      return NextResponse.json({ messages: await listKora(folder) });
    } catch (err) {
      const pub = hostaliaMailError(err);
      return NextResponse.json({ error: pub.error }, { status: pub.status });
    }
  }
  if (accountParam === "all" && !url.searchParams.get("id") && !url.searchParams.get("file")) {
    try {
      const folder = parseFolder(url.searchParams.get("folder")) || "inbox";
      const lists = await Promise.all(MAILBOXES.map(async (box) => {
        try {
          return await listMailbox(box.key, folder);
        } catch {
          return [];
        }
      }));
      const messages = lists.flat().map((row) => row as { createdAt?: string });
      try {
        messages.push(...(await listBinder(folder)));
      } catch {
        /* atelier mail still opens if Binder is quiet */
      }
      try {
        messages.push(...(await listHotmail(folder)));
      } catch {
        /* atelier mail still opens if Hotmail is quiet */
      }
      try {
        messages.push(...(await listKora(folder)));
      } catch {
        /* atelier mail still opens if Koragenda is quiet */
      }
      messages.sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")));
      if (mailPreviewEnabled() && folder === "inbox") messages.unshift(...previewSummaries());
      return NextResponse.json({ messages: messages.slice(0, 300) });
    } catch (err) {
      const pub = publicMailError(err);
      return NextResponse.json({ error: pub.error }, { status: pub.status });
    }
  }
  const box = mailboxByKey(accountParam);
  if (!box) return NextResponse.json({ error: "Esa cuenta no está en el estudio." }, { status: 400 });

  const fileId = url.searchParams.get("file") || "";
  const messageId = url.searchParams.get("id") || "";
  if (mailPreviewEnabled() && messageId) {
    const sample = previewById(messageId);
    if (sample) return NextResponse.json({ message: sample });
  }

  try {
    if (fileId && messageId) {
      const owner = await readMessage(messageId, { seen: false });
      if (!owner || owner.account !== box.key) {
        return NextResponse.json({ error: "Ese archivo ya no está." }, { status: 404 });
      }
      const found = await readAttachment(messageId, fileId);
      if (!found) return NextResponse.json({ error: "Ese archivo ya no está." }, { status: 404 });
      const filename = encodeURIComponent(found.file.filename);
      const inline = found.file.contentType.startsWith("image/");
      return new NextResponse(new Uint8Array(found.bytes), {
        headers: {
          "Content-Type": found.file.contentType,
          "Content-Disposition": `${inline ? "inline" : "attachment"}; filename*=UTF-8''${filename}`,
          "Cache-Control": "private, no-store",
        },
      });
    }
    if (messageId) {
      const message = await readMessage(messageId);
      if (!message || message.account !== box.key) {
        return NextResponse.json({ error: "Ese mensaje ya no está." }, { status: 404 });
      }
      return NextResponse.json({ message });
    }
    const folder = parseFolder(url.searchParams.get("folder")) || "inbox";
    let messages: Awaited<ReturnType<typeof listMailbox>> = [];
    try {
      messages = await listMailbox(box.key, folder);
    } catch (err) {
      if (!(mailPreviewEnabled() && box.key === "info" && folder === "inbox")) throw err;
    }
    if (mailPreviewEnabled() && box.key === "info" && folder === "inbox") {
      const samples = previewSummaries();
      const ids = new Set(samples.map((row) => row.id));
      messages = [...samples, ...messages.filter((row) => !ids.has(row.id))];
    }
    return NextResponse.json({ messages });
  } catch (err) {
    const pub = publicMailError(err);
    return NextResponse.json({ error: pub.error }, { status: pub.status });
  }
}

type SendFile = { pathname?: string; filename?: string; contentType?: string };
type OutFile = { filename: string; contentType: string; content: Buffer };

const OUT_FILES = 20;
const OUT_BYTES = 20_000_000;

async function draftFolder(account = "") {
  const local = await listDrafts();
  let hotmail: Awaited<ReturnType<typeof listHotmailDrafts>> = [];
  try {
    hotmail = await listHotmailDrafts();
  } catch {
    hotmail = [];
  }
  const counts = { info: 0, accounting: 0, formaciones: 0, comercial: 0, management: 0, binder: 0, hotmail: 0, kora: 0 };
  const messages = [
    ...local.map((row) => ({
      id: row.id,
      account: row.account,
      from: "",
      to: row.to,
      subject: row.subject,
      seen: true,
      files: row.attachments.length + row.forwardFiles.length,
      createdAt: row.updatedAt,
      messageId: "",
      remote: false,
    })),
    ...hotmail.map((row) => ({
      id: row.id,
      account: "hotmail" as const,
      from: "",
      to: row.to,
      subject: row.subject,
      seen: true,
      files: row.files,
      createdAt: row.createdAt,
      messageId: "",
      remote: true,
    })),
  ].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  for (const row of messages) counts[row.account] += 1;
  const visible = account && account in counts ? messages.filter((row) => row.account === account) : messages;
  return { count: messages.length, messages: visible, counts };
}

function limitError(account: "hotmail" | "binder" | "kora" | "studio") {
  const error = account === "hotmail"
    ? "Hotmail admite hasta 20 archivos y 20 MB."
    : account === "binder"
      ? "My K-pop Binder admite hasta 20 archivos y 20 MB."
      : account === "kora"
        ? "Koragenda admite hasta 20 archivos y 20 MB."
        : "Cada envío admite hasta 20 archivos y 20 MB.";
  return NextResponse.json({ error }, { status: 413 });
}

async function filesFromForm(form: FormData) {
  const uploads = form.getAll("files").filter((item): item is File => item instanceof File && item.size > 0);
  let total = 0;
  const files: OutFile[] = [];
  for (const file of uploads) {
    total += file.size;
    files.push({
      filename: file.name,
      contentType: file.type || "application/octet-stream",
      content: Buffer.from(await file.arrayBuffer()),
    });
  }
  return { files, total };
}

async function filesFromList(listed: SendFile[]) {
  let total = 0;
  const files: OutFile[] = [];
  for (const file of listed) {
    const content = await readOutbox(String(file.pathname || ""));
    total += content.length;
    files.push({
      filename: String(file.filename || "archivo"),
      contentType: String(file.contentType || "application/octet-stream"),
      content,
    });
  }
  return { files, total };
}

export async function POST(req: Request) {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "No autorizado." }, { status: 401 });
  try {
    const type = req.headers.get("content-type") || "";
    if (type.includes("multipart/form-data")) {
      const form = await req.formData();
      const accountName = String(form.get("account") || "");
      if (accountName === "binder") {
        const packed = await filesFromForm(form);
        if (packed.files.length > OUT_FILES || packed.total > OUT_BYTES) return limitError("binder");
        await sendBinderMessage({
          to: String(form.get("to") || ""),
          subject: String(form.get("subject") || ""),
          text: String(form.get("text") || ""),
          inReplyTo: String(form.get("inReplyTo") || ""),
          forwardId: String(form.get("forwardId") || ""),
          files: packed.files,
        });
        await forgetDraft(String(form.get("draftId") || ""));
        return NextResponse.json({ ok: true });
      }
      if (accountName === "hotmail") {
        const packed = await filesFromForm(form);
        if (packed.files.length > OUT_FILES || packed.total > OUT_BYTES) return limitError("hotmail");
        await sendHotmail({
          to: String(form.get("to") || ""),
          subject: String(form.get("subject") || ""),
          text: String(form.get("text") || ""),
          replyId: String(form.get("replyId") || ""),
          replyAll: String(form.get("replyAll") || "") === "1",
          forwardId: String(form.get("forwardId") || ""),
          existingId: String(form.get("hotmailDraftId") || ""),
          files: packed.files,
        });
        await forgetDraft(String(form.get("draftId") || ""));
        return NextResponse.json({ ok: true });
      }
      if (accountName === "kora") {
        const packed = await filesFromForm(form);
        if (packed.files.length > OUT_FILES || packed.total > OUT_BYTES) return limitError("kora");
        await sendKora({
          to: String(form.get("to") || ""),
          subject: String(form.get("subject") || ""),
          text: String(form.get("text") || ""),
          inReplyTo: String(form.get("inReplyTo") || ""),
          files: packed.files,
        });
        await forgetDraft(String(form.get("draftId") || ""));
        return NextResponse.json({ ok: true });
      }
      const box = mailboxByKey(accountName);
      if (!box) return NextResponse.json({ error: "Esa cuenta no está en el estudio." }, { status: 400 });
      const packed = await filesFromForm(form);
      if (packed.files.length > OUT_FILES || packed.total > OUT_BYTES) return limitError("studio");
      const attachments = packed.files;
      const sent = await sendMail({
        account: box.key,
        to: String(form.get("to") || ""),
        subject: String(form.get("subject") || ""),
        text: String(form.get("text") || ""),
        inReplyTo: String(form.get("inReplyTo") || ""),
        forwardId: String(form.get("forwardId") || ""),
        attachments,
      });
      await forgetDraft(String(form.get("draftId") || ""));
      return sendResult(sent.stored);
    }
    const body = (await req.json()) as {
      action?: string;
      account?: string;
      folder?: string;
      to?: string;
      ids?: string[];
      seen?: boolean;
      destination?: string;
      subject?: string;
      text?: string;
      inReplyTo?: string;
      forwardId?: string;
      replyId?: string;
      replyAll?: boolean;
      draftId?: string;
      hotmailDraftId?: string;
      files?: SendFile[];
      draft?: {
        id?: string;
        account?: string;
        to?: string;
        subject?: string;
        text?: string;
        inReplyTo?: string;
        forwardId?: string;
        replyId?: string;
        replyAll?: boolean;
        forwardFiles?: Array<{ id?: string; filename?: string; contentType?: string; size?: number }>;
        attachments?: Array<{ pathname?: string; filename?: string; contentType?: string; size?: number }>;
      };
    };
    if (body.action === "save-draft") {
      try {
        const draft = await saveDraft(body.draft || {});
        const folder = await draftFolder();
        return NextResponse.json({ draft, count: folder.count, counts: folder.counts });
      } catch (err) {
        if (err instanceof Error && err.message === "TOO_BIG") return limitError("studio");
        return NextResponse.json({ error: "No se ha podido guardar el borrador." }, { status: 400 });
      }
    }
    if (body.action === "delete-draft") {
      await deleteDrafts(Array.isArray(body.ids) ? body.ids : []);
      const folder = await draftFolder();
      return NextResponse.json({ ok: true, count: folder.count, counts: folder.counts });
    }
    if (body.action === "save-hotmail-draft") {
      const listed = Array.isArray(body.files) ? body.files : [];
      const pathnames = listed.map((file) => String(file.pathname || ""));
      try {
        const packed = await filesFromList(listed);
        if (packed.files.length > OUT_FILES || packed.total > OUT_BYTES) return limitError("hotmail");
        const saved = await saveHotmailDraft({
          id: String(body.hotmailDraftId || ""),
          to: String(body.to || ""),
          subject: String(body.subject || ""),
          text: String(body.text || ""),
          files: packed.files,
        });
        const folder = await draftFolder();
        return NextResponse.json({ id: saved.id, warning: saved.warning, count: folder.count, counts: folder.counts });
      } catch (err) {
        const pub = hotmailMailError(err);
        return NextResponse.json({ error: pub.error, connect: pub.connect }, { status: pub.status });
      } finally {
        await Promise.all(pathnames.map((pathname) => dropOutbox(pathname)));
      }
    }
    if (body.account === "hotmail") {
      const folder = parseFolder(body.folder) || "inbox";
      const ids = Array.isArray(body.ids) ? body.ids : [];
      if (body.action === "delete" || body.action === "seen" || body.action === "move") {
        await hotmailAct({ action: body.action, folder, ids, seen: Boolean(body.seen), destination: body.destination || "" });
        return NextResponse.json({ ok: true });
      }
      if (body.action === "send") {
        const listed = Array.isArray(body.files) ? body.files : [];
        const pathnames = listed.map((file) => String(file.pathname || ""));
        try {
          const packed = await filesFromList(listed);
          if (packed.files.length > OUT_FILES || packed.total > OUT_BYTES) return limitError("hotmail");
          await sendHotmail({
            to: String(body.to || ""),
            subject: String(body.subject || ""),
            text: String(body.text || ""),
            replyId: String(body.replyId || ""),
            replyAll: Boolean(body.replyAll),
            forwardId: String(body.forwardId || ""),
            existingId: String(body.hotmailDraftId || ""),
            files: packed.files,
          });
          await forgetDraft(String(body.draftId || ""));
          return NextResponse.json({ ok: true });
        } finally {
          await Promise.all(pathnames.map((pathname) => dropOutbox(pathname)));
        }
      }
      return NextResponse.json({ error: "Acción desconocida." }, { status: 400 });
    }
    if (body.account === "binder") {
      const folder = parseFolder(body.folder) || "inbox";
      const ids = Array.isArray(body.ids) ? body.ids : [];
      if (body.action === "delete" || body.action === "seen" || body.action === "move") {
        const destination = parseFolder(body.destination);
        await binderAct({
          action: body.action,
          folder,
          ids,
          seen: Boolean(body.seen),
          destination: destination || "",
        });
        return NextResponse.json({ ok: true });
      }
      if (body.action === "send") {
        const listed = Array.isArray(body.files) ? body.files : [];
        const pathnames = listed.map((file) => String(file.pathname || ""));
        try {
          const packed = await filesFromList(listed);
          if (packed.files.length > OUT_FILES || packed.total > OUT_BYTES) return limitError("binder");
          await sendBinderMessage({
            to: String(body.to || ""),
            subject: String(body.subject || ""),
            text: String(body.text || ""),
            inReplyTo: String(body.inReplyTo || ""),
            forwardId: String(body.forwardId || ""),
            files: packed.files,
          });
          await forgetDraft(String(body.draftId || ""));
          return NextResponse.json({ ok: true });
        } finally {
          await Promise.all(pathnames.map((pathname) => dropOutbox(pathname)));
        }
      }
      return NextResponse.json({ error: "Acción desconocida." }, { status: 400 });
    }
    if (body.account === "kora") {
      const folder = parseFolder(body.folder) || "inbox";
      const ids = Array.isArray(body.ids) ? body.ids : [];
      if (body.action === "delete" || body.action === "seen" || body.action === "move") {
        await koraAct({ action: body.action, folder, ids, seen: Boolean(body.seen), destination: body.destination || "" });
        return NextResponse.json({ ok: true });
      }
      if (body.action === "send") {
        const listed = Array.isArray(body.files) ? body.files : [];
        const pathnames = listed.map((file) => String(file.pathname || ""));
        try {
          const packed = await filesFromList(listed);
          if (packed.files.length > OUT_FILES || packed.total > OUT_BYTES) return limitError("kora");
          await sendKora({
            to: String(body.to || ""),
            subject: String(body.subject || ""),
            text: String(body.text || ""),
            inReplyTo: String(body.inReplyTo || ""),
            files: packed.files,
          });
          await forgetDraft(String(body.draftId || ""));
          return NextResponse.json({ ok: true });
        } finally {
          await Promise.all(pathnames.map((pathname) => dropOutbox(pathname)));
        }
      }
      return NextResponse.json({ error: "Acción desconocida." }, { status: 400 });
    }
    const box = mailboxByKey(body.account || "");
    if (!box) return NextResponse.json({ error: "Esa cuenta no está en el estudio." }, { status: 400 });
    const folder = parseFolder(body.folder) || "inbox";
    const ids = Array.isArray(body.ids) ? body.ids : [];
    if (body.action === "delete") {
      await deleteMessages(box.key, folder, ids);
      return NextResponse.json({ ok: true });
    }
    if (body.action === "seen") {
      await setMessagesSeen(box.key, folder, ids, Boolean(body.seen));
      return NextResponse.json({ ok: true });
    }
    if (body.action === "move") {
      const destination = parseFolder(body.destination);
      if (!destination || destination === "sent") {
        return NextResponse.json({ error: "Esa carpeta no existe." }, { status: 400 });
      }
      await moveMessages(box.key, folder, ids, destination);
      return NextResponse.json({ ok: true });
    }
    if (body.action === "send") {
      const listed = Array.isArray(body.files) ? body.files : [];
      const pathnames = listed.map((file) => String(file.pathname || ""));
      try {
        const attachments = await Promise.all(listed.map(async (file) => ({
          filename: String(file.filename || "archivo"),
          contentType: String(file.contentType || "application/octet-stream"),
          content: await readOutbox(String(file.pathname || "")),
        })));
        const sent = await sendMail({
          account: box.key,
          to: String(body.to || ""),
          subject: String(body.subject || ""),
          text: String(body.text || ""),
          inReplyTo: String(body.inReplyTo || ""),
          forwardId: String(body.forwardId || ""),
          attachments,
        });
        await forgetDraft(String(body.draftId || ""));
        return sendResult(sent.stored);
      } finally {
        await Promise.all(pathnames.map((pathname) => dropOutbox(pathname)));
      }
    }
    return NextResponse.json({ error: "Acción desconocida." }, { status: 400 });
  } catch (err) {
    if (err instanceof Error && err.name === "BinderMail") {
      const pub = binderMailError(err);
      return NextResponse.json({ error: pub.error }, { status: pub.status });
    }
    if (err instanceof Error && err.name === "HotmailMail") {
      const pub = hotmailMailError(err);
      return NextResponse.json({ error: pub.error, connect: pub.connect }, { status: pub.status });
    }
    if (err instanceof Error && err.name === "HostaliaMail") {
      const pub = hostaliaMailError(err);
      return NextResponse.json({ error: pub.error }, { status: pub.status });
    }
    const pub = publicMailError(err);
    return NextResponse.json({ error: pub.error }, { status: pub.status });
  }
}
