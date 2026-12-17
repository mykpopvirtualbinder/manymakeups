import { ImapFlow, type FetchMessageObject, type ListResponse } from "imapflow";
import { simpleParser } from "mailparser";
import nodemailer from "nodemailer";
import type { MailFolder } from "./mailboxes";
import { KORA_MAILBOX } from "./mailboxes";

const IMAP_HOST = (process.env.HOSTALIA_IMAP_HOST || "imap.servidor-correo.net").trim();
const IMAP_PORT = Number(process.env.HOSTALIA_IMAP_PORT || 993) || 993;
const SMTP_HOST = (process.env.HOSTALIA_SMTP_HOST || "smtp.servidor-correo.net").trim();
const SMTP_PORT = Number(process.env.HOSTALIA_SMTP_PORT || 587) || 587;
const SMTP_SECURE = process.env.HOSTALIA_SMTP_SECURE === "1";
const DEFAULT_USER = KORA_MAILBOX.address;
const LIST_LIMIT = 40;
const SOURCE_MAX = 1_200_000;
const FOLDER_TTL = 60_000;
const LIST_TTL = 12_000;
const POOL_IDLE = 50_000;
const OUT_FILES = 20;
const OUT_BYTES = 20_000_000;

type MailAuth = { user: string; pass: string };

type HostFolder = {
  path: string;
  name: string;
  parentPath: string;
  specialUse: string;
  delimiter: string;
  selectable: boolean;
};

type Pool = {
  client: ImapFlow;
  user: string;
  chain: Promise<unknown>;
  timer: ReturnType<typeof setTimeout> | null;
};

export type KoraSummary = {
  id: string;
  account: "kora";
  folder: MailFolder;
  from: string;
  to: string;
  subject: string;
  seen: boolean;
  files: number;
  createdAt: string;
  messageId: string;
};

export type KoraMessage = KoraSummary & {
  text: string;
  html: string;
  inReplyTo: string;
  attachments: Array<{ id: string; filename: string; contentType: string; size: number }>;
};

let pool: Pool | null = null;
let connecting: Promise<ImapFlow> | null = null;
let folderCache: { at: number; folders: HostFolder[] } | null = null;
const listCache = new Map<string, { at: number; messages: KoraSummary[] }>();
let unseenCache: { at: number; value: number; items: Array<{ id: string; from: string; subject: string }> } | null = null;

function authOrThrow(): MailAuth {
  const user = (process.env.HOSTALIA_MAIL_USER || DEFAULT_USER).trim() || DEFAULT_USER;
  const pass = (process.env.HOSTALIA_MAIL_PASSWORD || "").trim();
  if (!pass) throw Object.assign(new Error("MISSING_PASSWORD"), { name: "HostaliaMail" });
  return { user, pass };
}

export function koraConfigured() {
  return Boolean((process.env.HOSTALIA_MAIL_PASSWORD || "").trim());
}

function formatAddresses(list: Array<{ name?: string; address?: string }> | undefined): string {
  if (!list?.length) return "";
  return list
    .map((item) => {
      const address = item.address?.trim() || "";
      const name = item.name?.trim() || "";
      if (name && address) return `${name} <${address}>`;
      return address || name;
    })
    .filter(Boolean)
    .join(", ");
}

function sanitizeMailHtml(html: string): string {
  return html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, "")
    .replace(/<(iframe|object|embed|form|base|meta|link)\b[^>]*>[\s\S]*?<\/\1>/gi, "")
    .replace(/<(iframe|object|embed|form|base|meta|link)\b[^>]*\/?>/gi, "")
    .replace(/\son\w+\s*=\s*(['"])[\s\S]*?\1/gi, "")
    .replace(/\son\w+\s*=\s*[^\s>]+/gi, "")
    .replace(/javascript:/gi, "");
}

function isConnErr(err: unknown) {
  const message = err instanceof Error ? err.message : "";
  return /socket|closed|ECONNRESET|not available|timeout|Unexpected close/i.test(message);
}

function dropPool() {
  const current = pool;
  pool = null;
  if (!current) return;
  if (current.timer) clearTimeout(current.timer);
  try {
    current.client.close();
  } catch {
    /* ya estaba cerrada */
  }
}

function touchPool() {
  if (!pool) return;
  if (pool.timer) clearTimeout(pool.timer);
  pool.timer = setTimeout(() => dropPool(), POOL_IDLE);
}

async function sharedClient(auth: MailAuth): Promise<ImapFlow> {
  if (pool && pool.user === auth.user && pool.client.usable) return pool.client;
  if (connecting) return connecting;
  connecting = (async () => {
    dropPool();
    const client = new ImapFlow({
      host: IMAP_HOST,
      port: IMAP_PORT,
      secure: true,
      auth,
      logger: false,
      connectionTimeout: 12000,
      greetingTimeout: 12000,
      socketTimeout: 20000,
    });
    // Evita Uncaught Exception / exit 129 en Vercel cuando Hostalia cierra o hace timeout fuera del request.
    client.on("error", (err) => {
      console.error("[hostalia-imap] socket", err instanceof Error ? err.message : err);
      dropPool();
    });
    await client.connect();
    pool = { client, user: auth.user, chain: Promise.resolve(), timer: null };
    return client;
  })();
  try {
    return await connecting;
  } finally {
    connecting = null;
  }
}

async function withImap<T>(run: (client: ImapFlow) => Promise<T>): Promise<T> {
  const auth = authOrThrow();
  const client = await sharedClient(auth);
  const current = pool;
  if (!current || current.client !== client) return withImap(run);
  const task = current.chain.then(() => run(current.client));
  current.chain = task.then(
    () => undefined,
    () => undefined,
  );
  try {
    const value = await task;
    touchPool();
    return value;
  } catch (err) {
    if (isConnErr(err)) dropPool();
    throw err;
  }
}

const USE_BY_NAME: Record<string, string> = {
  inbox: "\\Inbox",
  sent: "\\Sent",
  sentitems: "\\Sent",
  sentmessages: "\\Sent",
  sentmail: "\\Sent",
  outbox: "\\Sent",
  enviados: "\\Sent",
  drafts: "\\Drafts",
  draft: "\\Drafts",
  borradores: "\\Drafts",
  archive: "\\Archive",
  archives: "\\Archive",
  archivo: "\\Archive",
  junk: "\\Junk",
  spam: "\\Junk",
  junkemail: "\\Junk",
  bulkmail: "\\Junk",
  nodeseado: "\\Junk",
  trash: "\\Trash",
  deleted: "\\Trash",
  deleteditems: "\\Trash",
  deletedmessages: "\\Trash",
  bin: "\\Trash",
  papelera: "\\Trash",
  eliminados: "\\Trash",
};

function folderFromList(box: ListResponse): HostFolder {
  const name = box.name || box.path;
  const key = name.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]/g, "");
  return {
    path: box.path,
    name,
    parentPath: box.parentPath || "",
    specialUse: box.specialUse || USE_BY_NAME[key] || (box.path.toUpperCase() === "INBOX" ? "\\Inbox" : ""),
    delimiter: box.delimiter || ".",
    selectable: !box.flags?.has("\\Noselect"),
  };
}

async function loadFolders(client: ImapFlow, fresh: boolean): Promise<HostFolder[]> {
  if (!fresh && folderCache && Date.now() - folderCache.at < FOLDER_TTL) return folderCache.folders;
  const listed = await client.list({ listOnly: true });
  const folders = listed.map(folderFromList).filter((folder) => folder.path && !folder.path.startsWith("."));
  folderCache = { at: Date.now(), folders };
  return folders;
}

function folderByUse(folders: HostFolder[], specialUse: string, pattern: RegExp): HostFolder | null {
  return (
    folders.find((folder) => folder.specialUse === specialUse) ||
    folders.find((folder) => pattern.test(folder.path) || pattern.test(folder.name)) ||
    null
  );
}

function logicalPath(folders: HostFolder[], folder: MailFolder): HostFolder {
  if (folder === "inbox") {
    return folderByUse(folders, "\\Inbox", /^inbox$/i) || resolveBox(folders, "INBOX");
  }
  if (folder === "sent") {
    const found = folderByUse(folders, "\\Sent", /sent|enviad/i);
    if (!found) throw Object.assign(new Error("BAD_FOLDER"), { name: "HostaliaMail" });
    return found;
  }
  if (folder === "archive") {
    const found = folderByUse(folders, "\\Archive", /archive|archivo|archiv/i);
    if (!found) throw Object.assign(new Error("BAD_FOLDER"), { name: "HostaliaMail" });
    return found;
  }
  if (folder === "junk") {
    const found = folderByUse(folders, "\\Junk", /junk|spam|nodeseado|bulk/i);
    if (!found) throw Object.assign(new Error("BAD_FOLDER"), { name: "HostaliaMail" });
    return found;
  }
  const found = folderByUse(folders, "\\Trash", /trash|papelera|deleted|eliminados|bin/i);
  if (!found) throw Object.assign(new Error("BAD_FOLDER"), { name: "HostaliaMail" });
  return found;
}

function resolveBox(folders: HostFolder[], box: string): HostFolder {
  const wanted = (box || "INBOX").trim();
  const found = folders.find((folder) => folder.path === wanted || folder.path.toUpperCase() === wanted.toUpperCase());
  if (!found || !found.selectable) throw Object.assign(new Error("BAD_FOLDER"), { name: "HostaliaMail" });
  return found;
}

function clearListCache() {
  listCache.clear();
  unseenCache = null;
}

function summaryFromFetch(message: FetchMessageObject, folder: MailFolder): KoraSummary {
  const flags = message.flags || new Set<string>();
  const rawDate = message.envelope?.date || message.internalDate || null;
  const parsed = rawDate instanceof Date ? rawDate : rawDate ? new Date(rawDate) : null;
  return {
    id: String(message.uid),
    account: "kora",
    folder,
    from: formatAddresses(message.envelope?.from),
    to: formatAddresses(message.envelope?.to),
    subject: message.envelope?.subject?.trim() || "(sin asunto)",
    seen: flags.has("\\Seen"),
    files: 0,
    createdAt: parsed && !Number.isNaN(parsed.getTime()) ? parsed.toISOString() : new Date().toISOString(),
    messageId: "",
  };
}

async function fetchSummaries(client: ImapFlow, path: string, folder: MailFolder): Promise<KoraSummary[]> {
  const lock = await client.getMailboxLock(path);
  try {
    const exists = client.mailbox && typeof client.mailbox === "object" ? client.mailbox.exists : 0;
    if (!exists) return [];
    const start = Math.max(1, exists - LIST_LIMIT + 1);
    const messages: KoraSummary[] = [];
    for await (const message of client.fetch(`${start}:*`, {
      uid: true,
      flags: true,
      envelope: true,
      internalDate: true,
      bodyStructure: true,
    })) {
      const row = summaryFromFetch(message, folder);
      const structure = message.bodyStructure as { type?: string; disposition?: string; childNodes?: unknown[] } | undefined;
      row.files = countAttachments(structure);
      messages.push(row);
    }
    messages.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return messages;
  } finally {
    lock.release();
  }
}

function countAttachments(node: { type?: string; disposition?: string; childNodes?: unknown[] } | undefined): number {
  if (!node) return 0;
  let total = 0;
  const disposition = String(node.disposition || "").toLowerCase();
  if (disposition === "attachment") total += 1;
  for (const child of node.childNodes || []) {
    total += countAttachments(child as { type?: string; disposition?: string; childNodes?: unknown[] });
  }
  return total;
}

export async function listKora(folder: MailFolder = "inbox"): Promise<KoraSummary[]> {
  return withImap(async (client) => {
    const folders = await loadFolders(client, false);
    const target = logicalPath(folders, folder);
    const cached = listCache.get(target.path);
    if (cached && Date.now() - cached.at < LIST_TTL) return cached.messages;
    const messages = await fetchSummaries(client, target.path, folder);
    listCache.set(target.path, { at: Date.now(), messages });
    return messages;
  });
}

export async function readKora(id: string, folder: MailFolder = "inbox"): Promise<KoraMessage> {
  const uid = Number(id);
  if (!Number.isFinite(uid) || uid < 1) throw Object.assign(new Error("BAD_MESSAGE"), { name: "HostaliaMail" });
  return withImap(async (client) => {
    const folders = await loadFolders(client, false);
    const target = logicalPath(folders, folder);
    const lock = await client.getMailboxLock(target.path);
    try {
      const fetched = await client.fetchOne(
        String(uid),
        { uid: true, flags: true, envelope: true, internalDate: true, source: { maxLength: SOURCE_MAX } },
        { uid: true },
      );
      if (!fetched || !fetched.source) throw Object.assign(new Error("BAD_MESSAGE"), { name: "HostaliaMail" });
      const parsed = await simpleParser(Buffer.from(fetched.source));
      const base = summaryFromFetch(fetched, folder);
      const attachments = (parsed.attachments || []).map((file, index) => ({
        id: String(index),
        filename: file.filename || `adjunto-${index + 1}`,
        contentType: file.contentType || "application/octet-stream",
        size: file.size || (Buffer.isBuffer(file.content) ? file.content.length : 0),
      }));
      await client.messageFlagsAdd(String(uid), ["\\Seen"], { uid: true });
      const cached = listCache.get(target.path);
      if (cached) {
        cached.messages = cached.messages.map((item) => (item.id === String(uid) ? { ...item, seen: true } : item));
      }
      unseenCache = null;
      const htmlRaw = typeof parsed.html === "string" ? parsed.html : "";
      return {
        ...base,
        seen: true,
        files: attachments.length,
        messageId: parsed.messageId || "",
        text: parsed.text || "",
        html: htmlRaw ? sanitizeMailHtml(htmlRaw) : "",
        inReplyTo: typeof parsed.inReplyTo === "string" ? parsed.inReplyTo : Array.isArray(parsed.inReplyTo) ? parsed.inReplyTo[0] || "" : "",
        attachments,
      };
    } finally {
      lock.release();
    }
  });
}

export async function readKoraFile(id: string, fileId: string, folder: MailFolder = "inbox") {
  const index = Number(fileId);
  if (!Number.isFinite(index) || index < 0) throw Object.assign(new Error("BAD_FILE"), { name: "HostaliaMail" });
  return withImap(async (client) => {
    const folders = await loadFolders(client, false);
    const target = logicalPath(folders, folder);
    const lock = await client.getMailboxLock(target.path);
    try {
      const fetched = await client.fetchOne(String(id), { uid: true, source: { maxLength: SOURCE_MAX } }, { uid: true });
      if (!fetched || typeof fetched === "boolean" || !fetched.source) throw Object.assign(new Error("BAD_FILE"), { name: "HostaliaMail" });
      const parsed = await simpleParser(Buffer.from(fetched.source));
      const file = parsed.attachments?.[index];
      if (!file || !file.content) throw Object.assign(new Error("BAD_FILE"), { name: "HostaliaMail" });
      const bytes = Buffer.isBuffer(file.content) ? file.content : Buffer.from(file.content);
      return {
        bytes,
        contentType: file.contentType || "application/octet-stream",
        filename: file.filename || `adjunto-${index + 1}`,
      };
    } finally {
      lock.release();
    }
  });
}

async function moveInside(client: ImapFlow, uid: number, sourcePath: string, destinationPath: string) {
  if (sourcePath === destinationPath) return;
  const lock = await client.getMailboxLock(sourcePath);
  try {
    await client.messageMove(String(uid), destinationPath, { uid: true });
  } finally {
    lock.release();
  }
  clearListCache();
}

export async function koraAct(body: {
  action?: string;
  ids?: string[];
  seen?: boolean;
  destination?: string;
  folder?: string;
}) {
  const folder = (body.folder || "inbox") as MailFolder;
  const ids = (body.ids || []).map((id) => Number(id)).filter((uid) => Number.isFinite(uid) && uid > 0);
  if (!ids.length) return;
  await withImap(async (client) => {
    const folders = await loadFolders(client, false);
    const source = logicalPath(folders, folder);
    if (body.action === "seen") {
      const lock = await client.getMailboxLock(source.path);
      try {
        const range = ids.join(",");
        if (body.seen) await client.messageFlagsAdd(range, ["\\Seen"], { uid: true });
        else await client.messageFlagsRemove(range, ["\\Seen"], { uid: true });
      } finally {
        lock.release();
      }
      clearListCache();
      return;
    }
    if (body.action === "move") {
      const destination = (body.destination || "") as MailFolder;
      if (!destination || destination === "sent") throw Object.assign(new Error("BAD_FOLDER"), { name: "HostaliaMail" });
      const target = logicalPath(folders, destination);
      for (const uid of ids) await moveInside(client, uid, source.path, target.path);
      return;
    }
    if (body.action === "delete") {
      const trash = folderByUse(folders, "\\Trash", /trash|papelera|deleted|eliminados|bin/i);
      if (trash && source.path !== trash.path) {
        for (const uid of ids) await moveInside(client, uid, source.path, trash.path);
        return;
      }
      const lock = await client.getMailboxLock(source.path);
      try {
        const range = ids.join(",");
        await client.messageFlagsAdd(range, ["\\Deleted"], { uid: true });
        await client.messageDelete(range, { uid: true });
      } finally {
        lock.release();
      }
      clearListCache();
    }
  });
}

export async function koraUnseen() {
  if (unseenCache && Date.now() - unseenCache.at < 20_000) {
    return { count: unseenCache.value, items: unseenCache.items.map((item) => ({ ...item, account: "kora" as const })) };
  }
  const result = await withImap(async (client) => {
    const status = await client.status("INBOX", { unseen: true });
    const count = !status || typeof status === "boolean" ? 0 : status.unseen || 0;
    let items: Array<{ id: string; from: string; subject: string }> = [];
    if (count > 0) {
      const folders = await loadFolders(client, false);
      const target = logicalPath(folders, "inbox");
      const listed = await fetchSummaries(client, target.path, "inbox");
      listCache.set(target.path, { at: Date.now(), messages: listed });
      items = listed.filter((row) => !row.seen).slice(0, 12).map((row) => ({ id: row.id, from: row.from, subject: row.subject }));
    }
    return { count, items };
  });
  unseenCache = { at: Date.now(), value: result.count, items: result.items };
  return { count: result.count, items: result.items.map((item) => ({ ...item, account: "kora" as const })) };
}

export async function sendKora(input: {
  to: string;
  subject: string;
  text: string;
  inReplyTo?: string;
  files: Array<{ filename: string; contentType: string; content: Buffer }>;
}) {
  const { user, pass } = authOrThrow();
  const to = input.to
    .split(/[,;]/)
    .map((part) => part.trim())
    .filter(Boolean);
  if (!to.length || to.some((address) => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address))) {
    throw Object.assign(new Error("BAD_RECIPIENT"), { name: "HostaliaMail" });
  }
  const subject = input.subject.trim().slice(0, 200) || "(sin asunto)";
  const text = input.text.trim().slice(0, 50_000);
  if (!text) throw Object.assign(new Error("EMPTY_BODY"), { name: "HostaliaMail" });
  const files = input.files.filter((file) => file.content.length > 0).slice(0, OUT_FILES);
  const total = files.reduce((sum, file) => sum + file.content.length, 0);
  if (files.length > OUT_FILES || total > OUT_BYTES) throw Object.assign(new Error("TOO_BIG"), { name: "HostaliaMail" });

  const transport = nodemailer.createTransport({
    host: SMTP_HOST,
    port: SMTP_PORT,
    secure: SMTP_SECURE,
    requireTLS: !SMTP_SECURE && SMTP_PORT === 587,
    auth: { user, pass },
    connectionTimeout: 12000,
    greetingTimeout: 12000,
    socketTimeout: 20000,
  });
  await transport.sendMail({
    from: `${KORA_MAILBOX.fromName} <${user}>`,
    to: to.join(", "),
    subject,
    text,
    inReplyTo: input.inReplyTo || undefined,
    references: input.inReplyTo || undefined,
    attachments: files.map((file) => ({
      filename: file.filename,
      contentType: file.contentType,
      content: file.content,
    })),
  });
  clearListCache();
}

export function hostaliaMailError(err: unknown): { status: number; error: string } {
  const message = err instanceof Error ? err.message : "";
  const code = typeof err === "object" && err && "code" in err ? String((err as { code?: string }).code || "") : "";
  if (message === "MISSING_PASSWORD") return { status: 503, error: "Falta la contraseña de team@koragenda.com en el servidor." };
  if (message === "BAD_RECIPIENT") return { status: 400, error: "El destinatario no es un correo válido." };
  if (message === "EMPTY_BODY") return { status: 400, error: "Escribe el mensaje antes de enviarlo." };
  if (message === "BAD_FOLDER") return { status: 400, error: "Esa carpeta no existe en Hostalia." };
  if (message === "BAD_MESSAGE") return { status: 404, error: "Ese mensaje ya no está." };
  if (message === "BAD_FILE") return { status: 404, error: "Ese archivo ya no está." };
  if (message === "TOO_BIG") return { status: 413, error: "Koragenda admite hasta 20 archivos y 20 MB." };
  if (code === "EAUTH" || /auth|authentication|invalid credentials/i.test(message)) {
    return { status: 502, error: "Hostalia ha rechazado el acceso. Revisa la contraseña de team@koragenda.com." };
  }
  if (code === "CONNECT_TIMEOUT" || /timeout|ETIMEDOUT|ENOTFOUND/i.test(message)) {
    return { status: 504, error: "Hostalia no ha respondido a tiempo." };
  }
  return { status: 502, error: message.slice(0, 180) || "No se ha podido abrir el correo de Koragenda." };
}
