import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { get, put } from "@vercel/blob";
import * as webpush from "web-push";

const SUBS_KEY = "portal/admin-push-subs.json";
const MAX_SUBS = 12;

export type AdminPushPayload = {
  title: string;
  body: string;
  url?: string;
  tag?: string;
  /** Burbuja del icono; si no viene, se calcula al enviar. */
  count?: number;
};

async function resolvePendingCount(hint?: number) {
  if (typeof hint === "number" && Number.isFinite(hint)) {
    return Math.max(0, Math.min(99, Math.floor(hint)));
  }
  try {
    const [{ listNotices }, { unseenSnapshot }] = await Promise.all([
      import("@/lib/portal/store"),
      import("@/lib/portal/mail-store"),
    ]);
    let notices = 0;
    try {
      notices = (await listNotices()).filter((notice) => !notice.read && !notice.fromStudio).length;
    } catch {
      notices = 0;
    }
    let mail = 0;
    try {
      const snapshot = await unseenSnapshot();
      mail = Object.values(snapshot.counts).reduce((sum, value) => sum + (Number(value) || 0), 0);
    } catch {
      mail = 0;
    }
    return Math.max(0, Math.min(99, notices + mail));
  } catch {
    return undefined;
  }
}

type PushSub = {
  endpoint: string;
  keys: { p256dh: string; auth: string };
  userAgent?: string;
  updatedAt: string;
};

type PushRecord = {
  subs: PushSub[];
  updatedAt: string;
};

function storesInBlob() {
  return Boolean(process.env.BLOB_READ_WRITE_TOKEN);
}

function localPath(key: string) {
  return path.join(process.cwd(), "data", key);
}

export function getVapidPublicKey() {
  return (process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || "").trim() || null;
}

function configureVapid() {
  const publicKey = getVapidPublicKey();
  const privateKey = (process.env.VAPID_PRIVATE_KEY || "").trim();
  const subject = (process.env.VAPID_SUBJECT || "mailto:info@manymakeups.com").trim();
  if (!publicKey || !privateKey) return false;
  webpush.setVapidDetails(subject, publicKey, privateKey);
  return true;
}

async function readRecord(): Promise<PushRecord> {
  if (storesInBlob()) {
    const result = await get(SUBS_KEY, { access: "private", useCache: false });
    if (!result) return { subs: [], updatedAt: "" };
    try {
      const data = JSON.parse(await new Response(result.stream).text()) as PushRecord;
      return {
        subs: Array.isArray(data.subs) ? data.subs.filter((item) => item?.endpoint && item?.keys?.p256dh && item?.keys?.auth) : [],
        updatedAt: String(data.updatedAt || ""),
      };
    } catch {
      return { subs: [], updatedAt: "" };
    }
  }
  try {
    const data = JSON.parse(await readFile(localPath(SUBS_KEY), "utf8")) as PushRecord;
    return {
      subs: Array.isArray(data.subs) ? data.subs.filter((item) => item?.endpoint && item?.keys?.p256dh && item?.keys?.auth) : [],
      updatedAt: String(data.updatedAt || ""),
    };
  } catch {
    return { subs: [], updatedAt: "" };
  }
}

async function writeRecord(record: PushRecord) {
  const body = JSON.stringify(record);
  if (storesInBlob()) {
    await put(SUBS_KEY, body, {
      access: "private",
      addRandomSuffix: false,
      allowOverwrite: true,
      contentType: "application/json",
    });
    return;
  }
  const file = localPath(SUBS_KEY);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, body, "utf8");
}

export async function upsertAdminPushSubscription(input: {
  endpoint: string;
  keys: { p256dh: string; auth: string };
  userAgent?: string;
}) {
  const endpoint = String(input.endpoint || "").trim();
  const p256dh = String(input.keys?.p256dh || "").trim();
  const auth = String(input.keys?.auth || "").trim();
  if (!endpoint || endpoint.length > 2048 || !p256dh || !auth) throw new Error("BAD_SUB");
  const record = await readRecord();
  const next: PushSub = {
    endpoint,
    keys: { p256dh, auth },
    userAgent: String(input.userAgent || "").slice(0, 240),
    updatedAt: new Date().toISOString(),
  };
  record.subs = [next, ...record.subs.filter((item) => item.endpoint !== endpoint)].slice(0, MAX_SUBS);
  record.updatedAt = next.updatedAt;
  await writeRecord(record);
  return { count: record.subs.length };
}

export async function removeAdminPushSubscription(endpoint: string) {
  const value = String(endpoint || "").trim();
  if (!value) return { count: 0 };
  const record = await readRecord();
  record.subs = record.subs.filter((item) => item.endpoint !== value);
  record.updatedAt = new Date().toISOString();
  await writeRecord(record);
  return { count: record.subs.length };
}

async function sendOne(sub: PushSub, payload: AdminPushPayload) {
  try {
    await webpush.sendNotification(
      {
        endpoint: sub.endpoint,
        keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth },
      },
      JSON.stringify({
        title: payload.title,
        body: payload.body,
        url: payload.url || "/privado/avisos",
        tag: payload.tag || "mm-estudio",
      }),
      { TTL: 60 * 60 * 12 },
    );
    return true;
  } catch (err: unknown) {
    const status = typeof err === "object" && err && "statusCode" in err ? Number((err as { statusCode?: number }).statusCode) : 0;
    if (status === 404 || status === 410) {
      await removeAdminPushSubscription(sub.endpoint);
    }
    return false;
  }
}

/** Avisa a los dispositivos del estudio. No lanza: el aviso in-app ya está guardado. */
export async function sendAdminPush(payload: AdminPushPayload) {
  const title = String(payload.title || "").trim().slice(0, 80);
  const body = String(payload.body || "").trim().slice(0, 180);
  if (!title || !body) return { sent: 0, failed: 0 };
  if (!configureVapid()) return { sent: 0, failed: 0 };
  const record = await readRecord();
  if (!record.subs.length) return { sent: 0, failed: 0 };
  let sent = 0;
  let failed = 0;
  const count = await resolvePendingCount(payload.count);
  await Promise.all(
    record.subs.map(async (sub) => {
      const ok = await sendOne(sub, {
        title,
        body,
        url: payload.url || "/privado/avisos",
        tag: payload.tag || "mm-estudio",
        ...(typeof count === "number" ? { count } : {}),
      });
      if (ok) sent += 1;
      else failed += 1;
    }),
  );
  return { sent, failed };
}
