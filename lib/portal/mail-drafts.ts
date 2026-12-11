import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { del, get, list, put } from "@vercel/blob";

const ROOT = path.join(process.cwd(), "data");
const INDEX_KEY = "mail/drafts/index.json";
const ACCOUNTS = new Set(["info", "accounting", "formaciones", "comercial", "management", "binder", "hotmail", "kora"]);
const MAX_DRAFTS = 200;
const MAX_FILES = 20;
const MAX_BYTES = 20_000_000;

export type DraftAccount = "info" | "accounting" | "formaciones" | "comercial" | "management" | "binder" | "hotmail" | "kora";

export type DraftFile = {
  pathname: string;
  filename: string;
  contentType: string;
  size: number;
};

export type DraftForward = {
  id: string;
  filename: string;
  contentType: string;
  size: number;
};

export type MailDraft = {
  id: string;
  account: DraftAccount;
  to: string;
  subject: string;
  text: string;
  inReplyTo: string;
  forwardId: string;
  replyId: string;
  replyAll: boolean;
  forwardFiles: DraftForward[];
  attachments: DraftFile[];
  createdAt: string;
  updatedAt: string;
};

function storesInBlob() {
  return Boolean(process.env.BLOB_READ_WRITE_TOKEN);
}

function localPath(key: string) {
  return path.join(ROOT, key);
}

function bodyKey(id: string) {
  return `mail/drafts/bodies/${id}.json`;
}

function validId(id: string) {
  return /^[0-9a-f-]{8,36}$/i.test(id);
}

async function readJson<T>(key: string): Promise<T | null> {
  if (storesInBlob()) {
    const result = await get(key, { access: "private", useCache: false });
    if (!result) return null;
    try {
      return JSON.parse(await new Response(result.stream).text()) as T;
    } catch {
      return null;
    }
  }
  try {
    return JSON.parse(await readFile(localPath(key), "utf8")) as T;
  } catch {
    return null;
  }
}

async function writeJson(key: string, value: unknown) {
  const body = JSON.stringify(value);
  if (storesInBlob()) {
    await put(key, body, { access: "private", addRandomSuffix: false, allowOverwrite: true, contentType: "application/json" });
    return;
  }
  const file = localPath(key);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, body, "utf8");
}

async function removeKey(key: string) {
  if (storesInBlob()) {
    try {
      await del(key);
    } catch {
      /* already gone */
    }
    return;
  }
  await rm(localPath(key), { force: true });
}

async function readIndex() {
  const rows = await readJson<MailDraft[]>(INDEX_KEY);
  return Array.isArray(rows) ? rows.filter((row) => row && validId(row.id) && ACCOUNTS.has(row.account)) : [];
}

function cleanText(value: unknown, max: number) {
  return String(value || "").replace(/\0/g, "").slice(0, max);
}

function cleanFiles(id: string, value: unknown): DraftFile[] {
  if (!Array.isArray(value)) return [];
  const files: DraftFile[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") continue;
    const row = item as Partial<DraftFile>;
    const pathname = String(row.pathname || "");
    if (!pathname.startsWith(`mail/drafts/files/${id}/`) || pathname.includes("..") || pathname.length > 300) continue;
    files.push({
      pathname,
      filename: cleanText(row.filename, 120) || "archivo",
      contentType: cleanText(row.contentType, 160) || "application/octet-stream",
      size: Math.max(0, Number(row.size) || 0),
    });
    if (files.length >= MAX_FILES) break;
  }
  return files;
}

function cleanForward(value: unknown): DraftForward[] {
  if (!Array.isArray(value)) return [];
  const files: DraftForward[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") continue;
    const row = item as Partial<DraftForward>;
    const id = String(row.id || "");
    if (!id || id.length > 200) continue;
    files.push({
      id,
      filename: cleanText(row.filename, 120) || "archivo",
      contentType: cleanText(row.contentType, 160) || "application/octet-stream",
      size: Math.max(0, Number(row.size) || 0),
    });
    if (files.length >= MAX_FILES) break;
  }
  return files;
}

export async function listDrafts() {
  const rows = await readIndex();
  return rows.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function readDraft(id: string) {
  if (!validId(id)) return null;
  const row = await readJson<MailDraft>(bodyKey(id));
  if (!row || row.id !== id || !ACCOUNTS.has(row.account)) return null;
  return row;
}

export async function saveDraft(input: {
  id?: string;
  account?: string;
  to?: string;
  subject?: string;
  text?: string;
  inReplyTo?: string;
  forwardId?: string;
  replyId?: string;
  replyAll?: boolean;
  forwardFiles?: unknown;
  attachments?: unknown;
}) {
  const id = String(input.id || "");
  if (!validId(id) || !ACCOUNTS.has(String(input.account || ""))) throw new Error("BAD_DRAFT");
  const account = input.account as DraftAccount;
  const previous = await readDraft(id);
  const attachments = cleanFiles(id, input.attachments);
  const forwardFiles = cleanForward(input.forwardFiles);
  const weight = attachments.reduce((sum, file) => sum + file.size, 0) + forwardFiles.reduce((sum, file) => sum + file.size, 0);
  if (attachments.length + forwardFiles.length > MAX_FILES || weight > MAX_BYTES) throw new Error("TOO_BIG");
  const now = new Date().toISOString();
  const draft: MailDraft = {
    id,
    account,
    to: cleanText(input.to, 500),
    subject: cleanText(input.subject, 200),
    text: cleanText(input.text, 80_000),
    inReplyTo: cleanText(input.inReplyTo, 500),
    forwardId: cleanText(input.forwardId, 200),
    replyId: cleanText(input.replyId, 200),
    replyAll: Boolean(input.replyAll),
    forwardFiles,
    attachments,
    createdAt: previous?.createdAt || now,
    updatedAt: now,
  };
  if (!draft.to && !draft.subject && !draft.text && !draft.attachments.length && !draft.forwardFiles.length) {
    if (previous) await deleteDrafts([id]);
    return null;
  }
  const gone = (previous?.attachments || []).filter((file) => !attachments.some((item) => item.pathname === file.pathname));
  await Promise.all(gone.map((file) => removeKey(file.pathname)));
  await writeJson(bodyKey(id), draft);
  const index = (await readIndex()).filter((row) => row.id !== id);
  index.unshift(draft);
  await writeJson(INDEX_KEY, index.slice(0, MAX_DRAFTS));
  return draft;
}

export async function deleteDrafts(ids: string[]) {
  const chosen = new Set(ids.filter(validId));
  if (!chosen.size) return;
  const index = await readIndex();
  await Promise.all([...chosen].map(async (id) => {
    const row = index.find((item) => item.id === id) || await readDraft(id);
    await removeKey(bodyKey(id));
    await Promise.all((row?.attachments || []).map((file) => removeKey(file.pathname)));
    if (storesInBlob()) {
      const found = await list({ prefix: `mail/drafts/files/${id}/`, limit: 1000 });
      await Promise.all(found.blobs.map((blob) => del(blob.pathname).catch(() => undefined)));
    } else {
      await rm(localPath(`mail/drafts/files/${id}`), { recursive: true, force: true });
    }
  }));
  await writeJson(INDEX_KEY, index.filter((row) => !chosen.has(row.id)));
}
