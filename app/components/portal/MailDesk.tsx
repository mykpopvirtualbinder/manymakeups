"use client";

import { BINDER_MAILBOX, HOTMAIL_MAILBOX, KORA_MAILBOX, MAILBOXES, type MailboxKey, type MailFolder } from "@/lib/portal/mailboxes";
import { cleanUrl, messageToPlain } from "@/lib/portal/mail-text";

type DeskKey = MailboxKey | "binder" | "hotmail" | "kora";
const ACCOUNTS = [...MAILBOXES, BINDER_MAILBOX, HOTMAIL_MAILBOX, KORA_MAILBOX];
import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";

type MailSummary = {
  id: string;
  account: DeskKey;
  folder?: MailFolder;
  from: string;
  to: string;
  subject: string;
  seen: boolean;
  files: number;
  createdAt: string;
  messageId: string;
  remote?: boolean;
};

type MailFile = { id: string; filename: string; contentType: string; size: number };

type MailMessage = MailSummary & {
  text: string;
  html: string;
  inReplyTo: string;
  attachments: MailFile[];
};

function mailPreviewHtml(html: string) {
  return html.replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, "").replace(/<\/?(?:html|head|body)\b[^>]*>/gi, "");
}

type Counts = Record<DeskKey, number>;

const FOLDERS: Array<{ id: MailFolder; label: string }> = [
  { id: "inbox", label: "Entrada" },
  { id: "sent", label: "Enviados" },
  { id: "archive", label: "Archivo" },
  { id: "trash", label: "Papelera" },
];

type View =
  | { id: "global-inbox" }
  | { id: "all-inbox"; account: DeskKey }
  | { id: "all-drafts" }
  | { id: "all-sent" }
  | { id: "all-junk" }
  | { id: "all-trash" }
  | { id: "box"; account: DeskKey; folder: MailFolder | "drafts" };

function describe(next: View): { account: DeskKey | "all"; folder: MailFolder | "drafts" } {
  if (next.id === "global-inbox") return { account: "all", folder: "inbox" };
  if (next.id === "all-drafts") return { account: "all", folder: "drafts" };
  if (next.id === "all-sent") return { account: "all", folder: "sent" };
  if (next.id === "all-junk") return { account: "all", folder: "junk" };
  if (next.id === "all-trash") return { account: "all", folder: "trash" };
  if (next.id === "all-inbox") return { account: next.account, folder: "inbox" };
  return { account: next.account, folder: next.folder };
}

function viewMark(next: View) {
  if (next.id === "global-inbox") return "global-inbox";
  if (next.id === "all-drafts") return "all-drafts";
  if (next.id === "all-sent") return "all-sent";
  if (next.id === "all-junk") return "all-junk";
  if (next.id === "all-trash") return "all-trash";
  if (next.id === "all-inbox") return `all-inbox:${next.account}`;
  return `box:${next.account}:${next.folder}`;
}

function accountLabel(key: string) {
  return ACCOUNTS.find((item) => item.key === key)?.label || key;
}

function trayTitle(next: View) {
  if (next.id === "global-inbox") return "Entrada";
  if (next.id === "all-drafts") return "Borradores";
  if (next.id === "all-sent") return "Enviados";
  if (next.id === "all-junk") return "No deseados";
  if (next.id === "all-trash") return "Papelera";
  if (next.id === "all-inbox") return accountLabel(next.account);
  if (next.folder === "drafts") return `${accountLabel(next.account)} · Borradores`;
  const folder = FOLDERS.find((entry) => entry.id === next.folder)?.label || "";
  return `${accountLabel(next.account)} · ${folder}`;
}

function TrayChoice({ label, active, onClick }: { label: string; active: boolean; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className={`block w-full px-3 py-2 text-left text-sm ${active ? "bg-ink/10 font-semibold" : ""}`}>
      {label}
    </button>
  );
}

const MAX_FILES = 20;
const MAX_BYTES = 20_000_000;
const DIRECT_LIMIT = 3_200_000;

function formatWhen(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const now = new Date();
  if (date.toDateString() === now.toDateString()) {
    return date.toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" });
  }
  if (date.getFullYear() === now.getFullYear()) {
    return date.toLocaleDateString("es-ES", { day: "numeric", month: "short" });
  }
  return date.toLocaleDateString("es-ES", { day: "numeric", month: "short", year: "2-digit" });
}

function htmlToPlain(html: string) {
  if (!html) return "";
  const withBreaks = html
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(?:p|div|tr|li|h[1-6])>/gi, "\n");
  const text = new DOMParser().parseFromString(withBreaks, "text/html").body.textContent || "";
  return text.replace(/\u00a0/g, " ").replace(/\n{3,}/g, "\n\n").trim().slice(0, 80_000);
}

function fileKey(file: File) {
  return `${file.name}\0${file.size}\0${file.lastModified}`;
}

function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function addresses(value: string) {
  return Array.from(value.matchAll(/[^\s<>,;"]+@[^\s<>,;"]+/g)).map((match) => match[0]);
}

function displayName(value: string) {
  const name = value.replace(/<[^>]*>/g, "").replace(/"/g, "").trim();
  return name || value || "(sin remitente)";
}

function Icon({ name }: { name: string }) {
  const common = { width: 18, height: 18, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.6, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true };
  if (name === "compose") {
    return <svg {...common}><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" /></svg>;
  }
  if (name === "draft") {
    return <svg {...common}><path d="M6 3h8l4 4v14H6z" /><path d="M14 3v5h5" /><path d="M9 13h6" /><path d="M9 17h4" /></svg>;
  }
  if (name === "select") {
    return <svg {...common}><rect x="4" y="4" width="16" height="16" rx="2" /><path d="m8 12.5 2.5 2.5L16 9" /></svg>;
  }
  if (name === "trash") {
    return <svg {...common}><path d="M4 7h16" /><path d="M9 7V5h6v2" /><path d="M7 7l1 13h8l1-13" /></svg>;
  }
  if (name === "archive") {
    return <svg {...common}><path d="M3 6h18v4H3z" /><path d="M5 10v8h14v-8" /><path d="M10 14h4" /></svg>;
  }
  if (name === "junk") {
    return <svg {...common}><circle cx="12" cy="12" r="8" /><path d="m7 7 10 10" /></svg>;
  }
  if (name === "reply") {
    return <svg {...common}><path d="M9 14 4 9l5-5" /><path d="M4 9h10a6 6 0 0 1 6 6v1" /></svg>;
  }
  if (name === "reply-all") {
    return <svg {...common}><path d="M7 14 3 10l4-4" /><path d="M11 14 7 10l4-4" /><path d="M7 10h8a5 5 0 0 1 5 5v1" /></svg>;
  }
  if (name === "forward") {
    return <svg {...common}><path d="m15 14 5-5-5-5" /><path d="M20 9H10a6 6 0 0 0-6 6v1" /></svg>;
  }
  if (name === "unread") {
    return <svg {...common}><path d="M3 7h18v11H3z" /><path d="m3 8 9 6 9-6" /></svg>;
  }
  if (name === "read") {
    return <svg {...common}><path d="M3 10h18v8H3z" /><path d="m3 10 9 6 9-6" /><path d="M7 7h10" /></svg>;
  }
  if (name === "send") {
    return <svg {...common}><path d="m4 12 16-8-6 16-2.5-6.5Z" /><path d="m11.5 13.5 8.5-9.5" /></svg>;
  }
  if (name === "close") {
    return <svg {...common}><path d="M6 6l12 12M18 6 6 18" /></svg>;
  }
  if (name === "clip") {
    return <svg {...common}><path d="m15 7-6.5 6.5a3 3 0 0 0 4.2 4.2L19 11.5" /><path d="m8.5 13.5-2 2a3.5 3.5 0 0 0 5 5L17 15" /></svg>;
  }
  if (name === "link") {
    return <svg {...common}><path d="M10 13a5 5 0 0 0 7.1.4l2.1-2.1a5 5 0 0 0-7.1-7.1L11 5.3" /><path d="M14 11a5 5 0 0 0-7.1-.4l-2.1 2.1a5 5 0 0 0 7.1 7.1L13 18.7" /></svg>;
  }
  if (name === "inbox") {
    return <svg {...common}><path d="M3 12h5l2 3h4l2-3h5" /><path d="M5 6h14l2 6v7H3v-7Z" /></svg>;
  }
  if (name === "sent") {
    return <svg {...common}><path d="m4 12 16-8-6 16-2.5-6.5Z" /></svg>;
  }
  if (name === "search") {
    return <svg {...common}><circle cx="11" cy="11" r="6" /><path d="m20 20-3.5-3.5" /></svg>;
  }
  if (name === "filter") {
    return <svg {...common}><path d="M4 6h16" /><path d="M7 12h10" /><path d="M10 18h4" /></svg>;
  }
  if (name === "panel") {
    return <svg {...common}><rect x="3" y="4" width="18" height="16" rx="1" /><path d="M9 4v16" /></svg>;
  }
  if (name === "chevron") {
    return <svg {...common}><path d="m8 10 4 4 4-4" /></svg>;
  }
  return <svg {...common}><path d="M15 18H5V6h10" /><path d="m12 9 4 3-4 3" /></svg>;
}

const LAYOUT_KEY = "mm-mail-layout-v1";

type MailLayoutPrefs = {
  navHidden?: boolean;
  navWidth?: number;
  listPct?: number;
  collapsed?: Record<string, boolean>;
};

function readLayoutPrefs(): MailLayoutPrefs {
  if (typeof window === "undefined") return {};
  try {
    return JSON.parse(window.localStorage.getItem(LAYOUT_KEY) || "{}") as MailLayoutPrefs;
  } catch {
    return {};
  }
}

function writeLayoutPrefs(next: MailLayoutPrefs) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(LAYOUT_KEY, JSON.stringify(next));
  } catch {
    /* ignore */
  }
}

function Tool({ label, onClick, onMouseDown, disabled, active, children }: { label: string; onClick?: () => void; onMouseDown?: () => void; disabled?: boolean; active?: boolean; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onMouseDown={onMouseDown ? (event) => { event.preventDefault(); onMouseDown(); } : undefined}
      onClick={onClick}
      className={`grid size-8 place-items-center rounded-full disabled:opacity-30 ${active ? "bg-ink text-porcelain" : "text-ink hover:bg-ink/5"}`}
    >
      {children}
    </button>
  );
}

function serializeMessage(root: HTMLElement | null) {
  if (!root) return "";
  function walk(node: Node): string {
    if (node.nodeType === Node.TEXT_NODE) return node.textContent || "";
    if (!(node instanceof HTMLElement)) return "";
    if (node.tagName === "BR") return "\n";
    if (node.tagName === "A") {
      const href = cleanUrl(node.getAttribute("href") || "");
      const label = Array.from(node.childNodes).map(walk).join("").replace(/\s+/g, " ").trim().replace(/[\[\]]/g, "");
      if (!href || !label) return label;
      return `[[${label}]](${href})`;
    }
    const inner = Array.from(node.childNodes).map(walk).join("");
    if (node.tagName === "DIV" || node.tagName === "P") return `\n${inner}`;
    return inner;
  }
  return Array.from(root.childNodes).map(walk).join("").replace(/^\n+/, "").replace(/\n+$/, "");
}

function ComposeBody({ initial, onChange, bindLink }: { initial: string; onChange: (value: string) => void; bindLink: (open: () => void) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const initialRef = useRef(initial);
  const rangeRef = useRef<Range | null>(null);
  const [asking, setAsking] = useState(false);
  const [url, setUrl] = useState("https://");
  const [label, setLabel] = useState("");
  const [hint, setHint] = useState("");

  useEffect(() => {
    if (ref.current) ref.current.textContent = initialRef.current;
  }, []);

  function publish() {
    onChange(serializeMessage(ref.current));
  }

  function rememberSelection() {
    const selection = window.getSelection();
    const root = ref.current;
    if (!selection || !root || selection.rangeCount === 0 || selection.isCollapsed) {
      setHint("Selecciona primero la palabra que será el enlace.");
      setAsking(false);
      return;
    }
    const range = selection.getRangeAt(0);
    if (!root.contains(range.commonAncestorContainer)) {
      setHint("Selecciona primero la palabra que será el enlace.");
      setAsking(false);
      return;
    }
    const words = range.toString().replace(/\s+/g, " ").trim();
    if (!words) {
      setHint("Selecciona primero la palabra que será el enlace.");
      setAsking(false);
      return;
    }
    rangeRef.current = range.cloneRange();
    setLabel(words);
    setUrl("https://");
    setHint("");
    setAsking(true);
  }

  function applyLink() {
    const range = rangeRef.current;
    const href = cleanUrl(url);
    if (!range) return;
    if (!href) {
      setHint("La dirección tiene que ser una web, por ejemplo https://…");
      return;
    }
    const words = range.toString().replace(/\s+/g, " ").trim().replace(/[\[\]]/g, "");
    if (!words) return;
    const anchor = document.createElement("a");
    anchor.href = href;
    anchor.textContent = words;
    range.deleteContents();
    range.insertNode(anchor);
    setAsking(false);
    setHint("");
    publish();
  }

  bindLink(rememberSelection);

  return (
    <div className="mt-4">
      {asking ? (
        <div className="mb-2 flex flex-wrap items-end gap-2">
          <label className="min-w-0 flex-1 text-sm text-ink">
            Enlace para «{label}»
            <input
              className="field"
              value={url}
              autoFocus
              inputMode="url"
              aria-label="Dirección del enlace"
              onChange={(event) => setUrl(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  applyLink();
                }
              }}
            />
          </label>
          <button type="button" className="rounded-full bg-ink px-4 py-2 text-sm text-porcelain" onClick={applyLink}>
            Crear enlace
          </button>
        </div>
      ) : null}
      {hint ? <p className="mb-2 text-sm text-ink">{hint}</p> : null}
      <div
        ref={ref}
        className="field min-h-48 whitespace-pre-wrap text-justify font-sans text-base leading-relaxed [&_a]:text-ink [&_a]:underline"
        contentEditable
        role="textbox"
        aria-multiline="true"
        aria-label="Mensaje"
        onInput={publish}
        onPaste={(event) => {
          event.preventDefault();
          const text = event.clipboardData.getData("text/plain");
          const selection = window.getSelection();
          if (!selection || selection.rangeCount === 0) return;
          const range = selection.getRangeAt(0);
          range.deleteContents();
          range.insertNode(document.createTextNode(text));
          range.collapse(false);
          publish();
        }}
        onClick={(event) => {
          if ((event.target as HTMLElement).closest("a")) event.preventDefault();
        }}
      />
    </div>
  );
}

export function MailDesk() {
  const [view, setView] = useState<View>({ id: "global-inbox" });
  const [messages, setMessages] = useState<MailSummary[]>([]);
  const [selected, setSelected] = useState<MailMessage | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [selecting, setSelecting] = useState(false);
  const [counts, setCounts] = useState<Counts>({ info: 0, accounting: 0, formaciones: 0, comercial: 0, management: 0, binder: 0, hotmail: 0, kora: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [connect, setConnect] = useState("");
  const [compose, setCompose] = useState<{
    id: string;
    from: DeskKey;
    to: string;
    subject: string;
    text: string;
    draft: number;
    inReplyTo: string;
    forwardId: string;
    replyId: string;
    replyAll: boolean;
    forwardFiles: MailFile[];
    remoteFiles: MailFile[];
    savedFiles: Array<{ pathname: string; filename: string; contentType: string; size: number }>;
    baseline: { to: string; subject: string; text: string; files: string };
  } | null>(null);
  const [draftCount, setDraftCount] = useState(0);
  const [draftCounts, setDraftCounts] = useState<Counts>({ info: 0, accounting: 0, formaciones: 0, comercial: 0, management: 0, binder: 0, hotmail: 0, kora: 0 });
  const [files, setFiles] = useState<File[]>([]);
  const [sending, setSending] = useState(false);
  const [phase, setPhase] = useState("");
  const [query, setQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [traysOpen, setTraysOpen] = useState(false);
  const [readFilter, setReadFilter] = useState<"all" | "unread" | "read">("all");
  const [navHidden, setNavHidden] = useState(false);
  const [navWidth, setNavWidth] = useState(272);
  const [listPct, setListPct] = useState(32);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [focusOpen, setFocusOpen] = useState(false);
  const [prefsReady, setPrefsReady] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const readerRef = useRef<HTMLDivElement>(null);
  const composeRef = useRef(compose);
  const filesRef = useRef(files);
  const sendingRef = useRef(false);
  const composeEpoch = useRef(0);
  const uploadedFiles = useRef(new Map<string, { pathname: string; filename: string; contentType: string; size: number }>());
  const hotmailIds = useRef(new Map<string, string>());
  const attachedKeys = useRef(new Map<string, Set<string>>());
  const draftChain = useRef(Promise.resolve());
  composeRef.current = compose;
  filesRef.current = files;
  const openLink = useRef<() => void>(() => {});
  const searchRef = useRef<HTMLInputElement>(null);
  const place = describe(view);
  const placeRef = useRef(place);

  useEffect(() => {
    placeRef.current = { account: place.account, folder: place.folder };
  }, [place.account, place.folder]);

  useEffect(() => {
    if (searchOpen) searchRef.current?.focus();
  }, [searchOpen]);

  useEffect(() => {
    const prefs = readLayoutPrefs();
    if (typeof prefs.navHidden === "boolean") setNavHidden(prefs.navHidden);
    if (typeof prefs.navWidth === "number") setNavWidth(Math.min(420, Math.max(180, prefs.navWidth)));
    if (typeof prefs.listPct === "number") setListPct(Math.min(70, Math.max(18, prefs.listPct)));
    if (prefs.collapsed) setCollapsed(prefs.collapsed);
    setPrefsReady(true);
  }, []);

  useEffect(() => {
    if (!prefsReady) return;
    writeLayoutPrefs({ navHidden, navWidth, listPct, collapsed });
  }, [prefsReady, navHidden, navWidth, listPct, collapsed]);

  useEffect(() => {
    if (!selected) setFocusOpen(false);
  }, [selected]);

  useEffect(() => {
    if (compose) setFocusOpen(false);
  }, [compose]);

  useEffect(() => {
    if (!focusOpen) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setFocusOpen(false);
    }
    window.addEventListener("keydown", onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = previous;
    };
  }, [focusOpen]);

  const load = useCallback(async (next = place) => {
    setError("");
    setConnect("");
    try {
      const params = next.folder === "drafts" ? new URLSearchParams({ drafts: "1" }) : new URLSearchParams({ account: next.account, folder: next.folder });
      if (next.folder === "drafts" && next.account !== "all") params.set("account", next.account);
      const res = await fetch(`/api/admin/mail?${params}`, { cache: "no-store" });
      const json = (await res.json()) as { messages?: MailSummary[]; count?: number; counts?: Counts; error?: string; connect?: string };
      if (!res.ok) {
        setConnect(json.connect || "");
        throw new Error(json.error || "No se ha podido abrir la bandeja.");
      }
      if (typeof json.count === "number") setDraftCount(json.count);
      if (json.counts) setDraftCounts(json.counts);
      setMessages(json.messages || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se ha podido abrir la bandeja.");
    } finally {
      setLoading(false);
    }
  }, [place]);

  useEffect(() => {
    let dead = false;
    void (async () => {
      try {
        const params = place.folder === "drafts" ? new URLSearchParams({ drafts: "1" }) : new URLSearchParams({ account: place.account, folder: place.folder });
        if (place.folder === "drafts" && place.account !== "all") params.set("account", place.account);
        const res = await fetch(`/api/admin/mail?${params}`, { cache: "no-store" });
        const json = (await res.json()) as { messages?: MailSummary[]; count?: number; counts?: Counts; error?: string; connect?: string };
        if (dead) return;
        if (!res.ok) {
          setConnect(json.connect || "");
          throw new Error(json.error || "No se ha podido abrir la bandeja.");
        }
        setConnect("");
        if (typeof json.count === "number") setDraftCount(json.count);
        if (json.counts) setDraftCounts(json.counts);
        setMessages(json.messages || []);
        setError("");
      } catch (err) {
        if (!dead) setError(err instanceof Error ? err.message : "No se ha podido abrir la bandeja.");
      } finally {
        if (!dead) setLoading(false);
      }
    })();
    return () => {
      dead = true;
    };
  }, [place.account, place.folder]);

  useEffect(() => {
    let dead = false;
    const seen = { ids: null as Set<string> | null };
    async function poll() {
      try {
        const res = await fetch("/api/admin/mail?unseen=1", { cache: "no-store" });
        const json = (await res.json()) as { counts?: Counts; items?: Array<{ id: string; account: DeskKey }> };
        if (dead || !res.ok || !json.counts) return;
        setCounts(json.counts);
        const ids = new Set((json.items || []).map((item) => item.id));
        const here = placeRef.current;
        const arrived = (json.items || []).some((item) => !seen.ids?.has(item.id) && (here.account === "all" || item.account === here.account));
        if (seen.ids && here.folder === "inbox" && arrived) {
          const params = new URLSearchParams({ account: here.account, folder: "inbox" });
          const list = await fetch(`/api/admin/mail?${params}`, { cache: "no-store" });
          const body = (await list.json()) as { messages?: MailSummary[] };
          if (!dead && list.ok) setMessages(body.messages || []);
        }
        seen.ids = ids;
        window.dispatchEvent(new CustomEvent("mm-unseen", { detail: json }));
        const drafts = await fetch("/api/admin/mail?drafts=1", { cache: "no-store" });
        const listed = (await drafts.json()) as { count?: number; counts?: Counts };
        if (!dead && drafts.ok && typeof listed.count === "number") setDraftCount(listed.count);
        if (!dead && drafts.ok && listed.counts) setDraftCounts(listed.counts);
      } catch {
        /* the next pass retries */
      }
    }
    void poll();
    const timer = window.setInterval(() => void poll(), 600_000);
    return () => {
      dead = true;
      window.clearInterval(timer);
    };
  }, []);

  function pickTray(next: View) {
    setTraysOpen(false);
    openView(next);
  }

  function openView(next: View) {
    if (viewMark(next) === viewMark(view)) return;
    void (async () => {
      await saveDraftNow({ quiet: true });
      composeEpoch.current += 1;
      if (`${place.account}:${place.folder}` !== `${describe(next).account}:${describe(next).folder}`) setLoading(true);
      setView(next);
      setSelected(null);
      setPicked([]);
      setCompose(null);
      setFiles([]);
      setSelecting(false);
      setQuery("");
      setSearchOpen(false);
      setReadFilter("all");
      setNotice("");
    })();
  }

  async function openMessage(id: string) {
    setError("");
    setCompose(null);
    const row = messages.find((item) => item.id === id);
    const owner: DeskKey = row?.account || (place.account === "all" ? "info" : place.account);
    const wasUnseen = Boolean(row && !row.seen);
    const folder = row?.folder || (place.folder === "drafts" ? "inbox" : place.folder);
    const params = new URLSearchParams({ account: owner, id });
    if (folder) params.set("folder", folder);
    const res = await fetch(`/api/admin/mail?${params}`, { cache: "no-store" });
    const json = (await res.json()) as { message?: MailMessage; error?: string };
    if (!res.ok || !json.message) {
      setError(json.error || "No se ha podido abrir el mensaje.");
      return;
    }
    setSelected(json.message);
    setMessages((prev) => prev.map((item) => (item.id === id ? { ...item, seen: true } : item)));
    if (wasUnseen && place.folder === "inbox") {
      setCounts((prev) => ({ ...prev, [owner]: Math.max(0, (prev[owner] || 0) - 1) }));
      window.dispatchEvent(new Event("mm-mail"));
    }
  }

  async function post(action: "delete" | "seen" | "move", ids: string[], extra?: { seen?: boolean; destination?: MailFolder }) {
    if (!ids.length) return;
    const rows = messages.filter((item) => ids.includes(item.id));
    const groups = new Map<DeskKey, string[]>();
    for (const row of rows) {
      groups.set(row.account, [...(groups.get(row.account) || []), row.id]);
    }
    if (!groups.size && place.account !== "all") groups.set(place.account, ids);
    const results = await Promise.all([...groups].map(async ([key, groupIds]) => {
      const res = await fetch("/api/admin/mail", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, account: key, folder: place.folder, ids: groupIds, ...extra }),
      });
      const json = (await res.json()) as { error?: string };
      return { ok: res.ok, error: json.error };
    }));
    const failed = results.find((item) => !item.ok);
    if (failed) {
      setError(failed.error || "No se ha podido completar.");
      return;
    }
    window.dispatchEvent(new Event("mm-mail"));
    if (action === "seen") {
      const seen = Boolean(extra?.seen);
      if (place.folder === "inbox") {
        setCounts((prev) => {
          const next = { ...prev };
          for (const [key, groupIds] of groups) {
            const delta = seen
              ? -messages.filter((item) => groupIds.includes(item.id) && !item.seen).length
              : messages.filter((item) => groupIds.includes(item.id) && item.seen).length;
            next[key] = Math.max(0, (next[key] || 0) + delta);
          }
          return next;
        });
      }
      setMessages((prev) => prev.map((item) => (ids.includes(item.id) ? { ...item, seen } : item)));
      setSelected((current) => (current && ids.includes(current.id) ? { ...current, seen } : current));
      return;
    }
    setPicked([]);
    setSelected((current) => (current && ids.includes(current.id) ? null : current));
    await load();
  }

  function quotedBody(message: MailMessage) {
    return message.text.trim() || htmlToPlain(message.html);
  }

  function quoteForward(message: MailMessage) {
    return `\n\n---------- Mensaje reenviado ----------\nDe: ${message.from}\nPara: ${message.to}\nAsunto: ${message.subject}\n\n${quotedBody(message)}`;
  }

  function quoteReply(message: MailMessage) {
    return `\n\n---------- Mensaje original ----------\nDe: ${message.from}\nPara: ${message.to}\nAsunto: ${message.subject}\n\n${quotedBody(message)}`;
  }

  function sendingAccount() {
    if (selected?.account) return selected.account;
    if (view.id === "all-inbox" || view.id === "box") return view.account;
    return "info" as DeskKey;
  }

  function freshCompose(from: DeskKey, fields: { to: string; subject: string; text: string; inReplyTo: string; forwardId: string; replyId: string; replyAll: boolean; forwardFiles: MailFile[] }) {
    uploadedFiles.current.clear();
    return {
      id: crypto.randomUUID(),
      from,
      draft: Date.now(),
      savedFiles: [],
      remoteFiles: [],
      baseline: { to: fields.to, subject: fields.subject, text: fields.text, files: "" },
      ...fields,
    };
  }

  function startCompose(kind: "new" | "reply" | "reply-all" | "forward") {
    composeEpoch.current += 1;
    void saveDraftNow({ quiet: true });
    const from = sendingAccount();
    const box = ACCOUNTS.find((item) => item.key === from) ?? MAILBOXES[0];
    if (kind === "new" || !selected) {
      setSelected(null);
      setFiles([]);
      setCompose(freshCompose(from, { to: "", subject: "", text: "", inReplyTo: "", forwardId: "", replyId: "", replyAll: false, forwardFiles: [] }));
      return;
    }
    if (kind === "forward") {
      const subject = selected.subject.startsWith("Fwd:") ? selected.subject : `Fwd: ${selected.subject}`;
      const text = quoteForward(selected);
      setFiles([]);
      setCompose(freshCompose(selected.account, { to: "", subject, text, inReplyTo: "", forwardId: selected.id, replyId: "", replyAll: false, forwardFiles: selected.attachments }));
      return;
    }
    const own = box.address.toLowerCase();
    const replyTo = place.folder === "sent"
      ? selected.to
      : addresses(selected.from)[0] || selected.from;
    const everyone = [...new Set([...addresses(selected.from), ...addresses(selected.to)].map((item) => item.toLowerCase()))].filter((item) => item !== own);
    const to = kind === "reply-all" && everyone.length ? everyone.join(", ") : replyTo;
    const subject = selected.subject.startsWith("Re:") ? selected.subject : `Re: ${selected.subject}`;
    setFiles([]);
    setCompose(freshCompose(selected.account, {
      to,
      subject,
      text: quoteReply(selected),
      inReplyTo: selected.messageId,
      forwardId: "",
      replyId: selected.account === "hotmail" ? selected.id : "",
      replyAll: kind === "reply-all",
      forwardFiles: [],
    }));
  }

  async function submitCompose() {
    if (!compose || sending) return;
    const chosen = files.slice(0, MAX_FILES);
    const weight = chosen.reduce((sum, file) => sum + file.size, 0) + compose.savedFiles.reduce((sum, file) => sum + file.size, 0) + compose.forwardFiles.reduce((sum, file) => sum + file.size, 0) + compose.remoteFiles.reduce((sum, file) => sum + file.size, 0);
    const outside = compose.from === "binder" || compose.from === "hotmail" || compose.from === "kora";
    if (files.length + compose.savedFiles.length + compose.forwardFiles.length + compose.remoteFiles.length > MAX_FILES || weight > MAX_BYTES) {
      setError(compose.from === "hotmail" ? "Hotmail admite hasta 20 archivos y 20 MB." : compose.from === "binder" ? "My K-pop Binder admite hasta 20 archivos y 20 MB." : compose.from === "kora" ? "Koragenda admite hasta 20 archivos y 20 MB." : "Cada envío admite hasta 20 archivos y 20 MB.");
      return;
    }
    sendingRef.current = true;
    setSending(true);
    setError("");
    try {
      await saveDraftNow({ quiet: true });
      const hotmailDraftId = hotmailIds.current.get(compose.id) || "";
      const heavy = !hotmailDraftId && (compose.savedFiles.length > 0 || weight > DIRECT_LIMIT || chosen.some((file) => file.size > DIRECT_LIMIT));
      setPhase(heavy && chosen.length ? "Subiendo archivos…" : "Enviando…");
      let res: Response;
      if (heavy) {
        const { upload } = await import("@vercel/blob/client");
        const sent: Array<{ pathname: string; filename: string; contentType: string }> = compose.savedFiles.map((file) => ({
          pathname: file.pathname,
          filename: file.filename,
          contentType: file.contentType,
        }));
        for (const file of chosen) {
          const name = file.name.replace(/[\\/]/g, "").slice(0, 100) || "archivo";
          const blob = await upload(`mail/outbox/${crypto.randomUUID()}/${name}`, file, {
            access: "private",
            handleUploadUrl: "/api/admin/mail/upload",
            contentType: file.type || "application/octet-stream",
            multipart: file.size > 4_000_000,
          });
          sent.push({ pathname: blob.pathname, filename: file.name, contentType: file.type || blob.contentType || "application/octet-stream" });
        }
        setPhase("Enviando…");
        res = await fetch("/api/admin/mail", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "send",
            account: compose.from,
            to: compose.to,
            subject: compose.subject,
            text: outside ? messageToPlain(compose.text) : compose.text,
            inReplyTo: compose.inReplyTo,
            forwardId: compose.forwardId,
            replyId: compose.replyId,
            replyAll: compose.replyAll,
            draftId: compose.id,
            hotmailDraftId,
            files: hotmailDraftId ? [] : sent,
          }),
        });
      } else {
        const form = new FormData();
        form.set("account", compose.from);
        form.set("draftId", compose.id);
        form.set("to", compose.to);
        form.set("subject", compose.subject);
        form.set("text", outside ? messageToPlain(compose.text) : compose.text);
        form.set("inReplyTo", compose.inReplyTo);
        form.set("forwardId", compose.forwardId);
        form.set("replyId", compose.replyId);
        form.set("replyAll", compose.replyAll ? "1" : "");
        form.set("hotmailDraftId", hotmailDraftId);
        if (!hotmailDraftId) chosen.forEach((file) => form.append("files", file));
        res = await fetch("/api/admin/mail", { method: "POST", body: form });
      }
      const json = (await res.json()) as { error?: string; warning?: string };
      if (!res.ok) throw new Error(json.error || "No se ha podido enviar.");
      setNotice(json.warning || "");
      composeEpoch.current += 1;
      setDraftCount((count) => Math.max(0, count - 1));
      setDraftCounts((prev) => ({ ...prev, [compose.from]: Math.max(0, (prev[compose.from] || 0) - 1) }));
      setCompose(null);
      setFiles([]);
      setSelected(null);
      const next: View = view.id === "box"
        ? { id: "box", account: compose.from, folder: "sent" }
        : { id: "all-sent" };
      if (`${place.account}:${place.folder}` === `${describe(next).account}:${describe(next).folder}`) await load(describe(next));
      else {
        setLoading(true);
        setView(next);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se ha podido enviar.");
    } finally {
      sendingRef.current = false;
      setSending(false);
      setPhase("");
    }
  }

  async function saveDraftNow(options?: { quiet?: boolean }) {
    const job = draftChain.current.then(() => persistDraft(options));
    draftChain.current = job.then(() => undefined, () => undefined);
    return job;
  }

  async function persistDraft(options?: { quiet?: boolean }): Promise<"saved" | "empty" | "unchanged" | "failed" | "gone"> {
    const current = composeRef.current;
    const chosen = filesRef.current.slice(0, MAX_FILES);
    const epoch = composeEpoch.current;
    if (!current) return "gone";
    const fileMark = current.savedFiles.map((file) => file.pathname).join("|");
    const changed = current.to !== current.baseline.to || current.subject !== current.baseline.subject || current.text !== current.baseline.text || fileMark !== current.baseline.files || chosen.length > 0;
    if (!changed) return "unchanged";
    const keep = Boolean(current.to.trim() || current.subject.trim() || current.text.trim() || chosen.length || current.savedFiles.length || current.remoteFiles.length);
    if (current.from === "hotmail" && !current.replyId && !current.forwardId) return saveHotmailCompose(current, chosen, keep, options, epoch);
    if (!keep) {
      const res = await fetch("/api/admin/mail", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "delete-draft", ids: [current.id] }),
      });
      const json = (await res.json()) as { count?: number; counts?: Counts };
      if (res.ok && typeof json.count === "number") setDraftCount(json.count);
      if (res.ok && json.counts) setDraftCounts(json.counts);
      return "empty";
    }
    const attachments = [...current.savedFiles];
    for (const file of chosen) {
      const key = `${file.name}\0${file.size}\0${file.lastModified}`;
      let stored = uploadedFiles.current.get(key);
      if (!stored) {
        const { upload } = await import("@vercel/blob/client");
        const name = file.name.replace(/[\\/]/g, "").slice(0, 100) || "archivo";
        const blob = await upload(`mail/drafts/files/${current.id}/${crypto.randomUUID()}/${name}`, file, {
          access: "private",
          handleUploadUrl: "/api/admin/mail/upload",
          contentType: file.type || "application/octet-stream",
          multipart: file.size > 4_000_000,
        });
        stored = { pathname: blob.pathname, filename: file.name, contentType: file.type || blob.contentType || "application/octet-stream", size: file.size };
        uploadedFiles.current.set(key, stored);
      }
      attachments.push(stored);
    }
    const res = await fetch("/api/admin/mail", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "save-draft",
        draft: {
          id: current.id,
          account: current.from,
          to: current.to,
          subject: current.subject,
          text: current.text,
          inReplyTo: current.inReplyTo,
          forwardId: current.forwardId,
          replyId: current.replyId,
          replyAll: current.replyAll,
          forwardFiles: current.forwardFiles,
          attachments,
        },
      }),
    });
    const json = (await res.json()) as { count?: number; counts?: Counts };
    if (!res.ok) return "failed";
    if (typeof json.count === "number") setDraftCount(json.count);
    if (json.counts) setDraftCounts(json.counts);
    if (options?.quiet || composeEpoch.current !== epoch) return "saved";
    const mark = attachments.map((file) => file.pathname).join("|");
    const next = { ...current, savedFiles: attachments, baseline: { to: current.to, subject: current.subject, text: current.text, files: mark } };
    composeRef.current = next;
    setCompose((item) => item && item.id === current.id ? next : item);
    setFiles([]);
    filesRef.current = [];
    uploadedFiles.current.clear();
    return "saved";
  }

  async function saveHotmailCompose(
    current: NonNullable<typeof compose>,
    chosen: File[],
    keep: boolean,
    options: { quiet?: boolean } | undefined,
    epoch: number,
  ): Promise<"saved" | "empty" | "failed"> {
    const remoteId = hotmailIds.current.get(current.id) || "";
    if (!keep) {
      if (remoteId) {
        await fetch("/api/admin/mail", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ account: "hotmail", action: "delete", folder: "trash", ids: [remoteId] }),
        });
        hotmailIds.current.delete(current.id);
      }
      return "empty";
    }
    try {
    const known = attachedKeys.current.get(current.id) || new Set<string>();
    const uploaded: Array<{ pathname: string; filename: string; contentType: string }> = [];
    for (const file of chosen) {
      const key = fileKey(file);
      if (known.has(key)) continue;
      const { upload } = await import("@vercel/blob/client");
      const name = file.name.replace(/[\\/]/g, "").slice(0, 100) || "archivo";
      const blob = await upload(`mail/outbox/${crypto.randomUUID()}/${name}`, file, {
        access: "private",
        handleUploadUrl: "/api/admin/mail/upload",
        contentType: file.type || "application/octet-stream",
        multipart: file.size > 4_000_000,
      });
      uploaded.push({ pathname: blob.pathname, filename: file.name, contentType: file.type || blob.contentType || "application/octet-stream" });
      known.add(key);
    }
    const res = await fetch("/api/admin/mail", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "save-hotmail-draft",
        hotmailDraftId: remoteId,
        to: current.to,
        subject: current.subject,
        text: messageToPlain(current.text),
        files: uploaded,
      }),
    });
    const json = (await res.json()) as { id?: string; count?: number; counts?: Counts; error?: string; warning?: string };
    if (!res.ok || !json.id) return "failed";
    if (json.warning) setError(json.warning);
    hotmailIds.current.set(current.id, json.id);
    attachedKeys.current.set(current.id, known);
    if (typeof json.count === "number") setDraftCount(json.count);
    if (json.counts) setDraftCounts(json.counts);
    if (!options?.quiet && composeEpoch.current === epoch) {
      const next = { ...current, baseline: { to: current.to, subject: current.subject, text: current.text, files: current.savedFiles.map((file) => file.pathname).join("|") } };
      composeRef.current = next;
      setCompose((item) => (item && item.id === current.id ? next : item));
      setFiles([]);
      filesRef.current = [];
    }
    return "saved";
    } catch {
      return "failed";
    }
  }

  async function keepDraft() {
    const current = composeRef.current;
    if (!current || sendingRef.current) return;
    const keep = Boolean(current.to.trim() || current.subject.trim() || current.text.trim() || filesRef.current.length || current.savedFiles.length || current.remoteFiles.length || hotmailIds.current.has(current.id));
    if (!keep) {
      setError("Escribe el destinatario, el asunto o el mensaje para guardarlo.");
      return;
    }
    setError("");
    setPhase("Guardando…");
    const result = await saveDraftNow();
    if (result === "failed") {
      setPhase("");
      setError("No se ha podido guardar el borrador.");
      return;
    }
    setPhase("Guardado en borradores.");
    window.setTimeout(() => setPhase((value) => (value === "Guardado en borradores." ? "" : value)), 2500);
    if (placeRef.current.folder === "drafts") await load();
  }

  useEffect(() => {
    if (!compose || sending) return;
    const timer = window.setTimeout(() => { void saveDraftNow(); }, 800);
    return () => window.clearTimeout(timer);
  }, [compose, files, sending]);

  async function openDraft(id: string) {
    await saveDraftNow({ quiet: true });
    setError("");
    const known = messages.find((item) => item.id === id);
    if (known?.remote) {
      const res = await fetch(`/api/admin/mail?account=hotmail&id=${encodeURIComponent(id)}`, { cache: "no-store" });
      const json = (await res.json()) as { message?: MailMessage; error?: string };
      if (!res.ok || !json.message) {
        setError(json.error || "Ese borrador ya no está.");
        return;
      }
      const message = json.message;
      const text = message.text || htmlToPlain(message.html);
      const subject = message.subject === "(sin asunto)" ? "" : message.subject;
      hotmailIds.current.set(id, id);
      uploadedFiles.current.clear();
      setSelected(null);
      setFiles([]);
      setCompose({
        id,
        from: "hotmail",
        to: message.to,
        subject,
        text,
        draft: Date.now(),
        inReplyTo: "",
        forwardId: "",
        replyId: "",
        replyAll: false,
        forwardFiles: [],
        remoteFiles: message.attachments || [],
        savedFiles: [],
        baseline: { to: message.to, subject, text, files: "" },
      });
      return;
    }
    const res = await fetch(`/api/admin/mail?draft=${encodeURIComponent(id)}`, { cache: "no-store" });
    const json = (await res.json()) as { draft?: { id: string; account: DeskKey; to: string; subject: string; text: string; inReplyTo: string; forwardId: string; replyId: string; replyAll: boolean; forwardFiles: MailFile[]; attachments: Array<{ pathname: string; filename: string; contentType: string; size: number }> }; error?: string };
    if (!res.ok || !json.draft) {
      setError(json.error || "Ese borrador ya no está.");
      return;
    }
    const row = json.draft;
    uploadedFiles.current.clear();
    setSelected(null);
    setFiles([]);
    setCompose({
      id: row.id,
      from: row.account,
      to: row.to,
      subject: row.subject,
      text: row.text,
      draft: Date.now(),
      inReplyTo: row.inReplyTo,
      forwardId: row.forwardId,
      replyId: row.replyId,
      replyAll: row.replyAll,
      forwardFiles: row.forwardFiles || [],
      remoteFiles: [],
      savedFiles: row.attachments || [],
      baseline: { to: row.to, subject: row.subject, text: row.text, files: (row.attachments || []).map((file) => file.pathname).join("|") },
    });
  }

  async function removeDrafts(ids: string[]) {
    if (!ids.length) return;
    const remote = ids.filter((id) => messages.some((item) => item.id === id && item.remote));
    const local = ids.filter((id) => !remote.includes(id));
    if (remote.length) {
      const res = await fetch("/api/admin/mail", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ account: "hotmail", action: "delete", folder: "trash", ids: remote }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(json.error || "No se ha podido borrar el borrador.");
        return;
      }
    }
    if (local.length) {
      const res = await fetch("/api/admin/mail", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "delete-draft", ids: local }),
      });
      const json = (await res.json()) as { error?: string; count?: number; counts?: Counts };
      if (!res.ok) {
        setError(json.error || "No se ha podido borrar el borrador.");
        return;
      }
      if (typeof json.count === "number") setDraftCount(json.count);
      if (json.counts) setDraftCounts(json.counts);
    }
    if (remote.length) {
      const listed = await fetch("/api/admin/mail?drafts=1", { cache: "no-store" });
      const body = (await listed.json()) as { count?: number; counts?: Counts };
      if (listed.ok && typeof body.count === "number") setDraftCount(body.count);
      if (listed.ok && body.counts) setDraftCounts(body.counts);
    }
    setMessages((prev) => prev.filter((item) => !ids.includes(item.id)));
    setPicked([]);
    if (composeRef.current && (ids.includes(composeRef.current.id) || remote.includes(hotmailIds.current.get(composeRef.current.id) || ""))) {
      setCompose(null);
      setFiles([]);
    }
  }

  function togglePick(id: string) {
    setPicked((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
  }

  const fromKey = compose?.from || sendingAccount();
  const box = ACCOUNTS.find((item) => item.key === fromKey) ?? MAILBOXES[0];
  const reading = Boolean(selected || compose);
  const mixed = place.account === "all";
  const totalUnread = ACCOUNTS.reduce((sum, item) => sum + (counts[item.key] || 0), 0);
  const trayCount = view.id === "global-inbox"
    ? totalUnread
    : view.id === "all-inbox" || (view.id === "box" && view.folder === "inbox")
      ? counts[view.account] || 0
      : 0;
  const markAsRead = messages.some((item) => picked.includes(item.id) && !item.seen);
  const needle = query.trim().toLowerCase();
  const shown = messages.filter((item) => {
    if (readFilter === "unread" && item.seen) return false;
    if (readFilter === "read" && !item.seen) return false;
    if (!needle) return true;
    return `${item.subject} ${item.from} ${item.to}`.toLowerCase().includes(needle);
  });
  const allPicked = shown.length > 0 && shown.every((item) => picked.includes(item.id));

  function toggleGroup(key: string) {
    setCollapsed((prev) => ({ ...prev, [key]: !prev[key] }));
  }

  function beginNavResize(event: ReactPointerEvent<HTMLDivElement>) {
    event.preventDefault();
    const startX = event.clientX;
    const startWidth = navWidth;
    const target = event.currentTarget;
    target.setPointerCapture(event.pointerId);
    function onMove(move: PointerEvent) {
      setNavWidth(Math.min(420, Math.max(180, startWidth + (move.clientX - startX))));
    }
    function onUp(up: PointerEvent) {
      target.releasePointerCapture(up.pointerId);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    }
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  }

  function beginListResize(event: ReactPointerEvent<HTMLDivElement>) {
    event.preventDefault();
    const box = readerRef.current;
    if (!box) return;
    const rect = box.getBoundingClientRect();
    const target = event.currentTarget;
    target.setPointerCapture(event.pointerId);
    function onMove(move: PointerEvent) {
      const pct = ((move.clientY - rect.top) / rect.height) * 100;
      setListPct(Math.min(70, Math.max(18, pct)));
    }
    function onUp(up: PointerEvent) {
      target.releasePointerCapture(up.pointerId);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    }
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  }

  async function openFocused(id: string) {
    if (place.folder === "drafts") {
      await openDraft(id);
      return;
    }
    await openMessage(id);
    setFocusOpen(true);
  }

  function readerToolbar(message: MailMessage, opts?: { showBack?: boolean; showClose?: boolean }) {
    return (
      <div className="flex flex-nowrap items-center gap-1 overflow-x-auto border-b border-ink/10 px-2 py-2">
        {opts?.showBack ? (
          <span className="md:hidden">
            <Tool label="Volver" onClick={() => setSelected(null)}>
              <Icon name="back" />
            </Tool>
          </span>
        ) : null}
        {opts?.showClose ? (
          <Tool label="Cerrar" onClick={() => setFocusOpen(false)}>
            <Icon name="close" />
          </Tool>
        ) : null}
        <Tool label="Responder" onClick={() => startCompose("reply")}><Icon name="reply" /></Tool>
        <Tool label="Responder a todos" onClick={() => startCompose("reply-all")}><Icon name="reply-all" /></Tool>
        <Tool label="Reenviar" onClick={() => startCompose("forward")}><Icon name="forward" /></Tool>
        <Tool
          label={place.folder === "archive" ? "Mover a entrada" : "Archivar"}
          onClick={() => void post("move", [message.id], { destination: place.folder === "archive" ? "inbox" : "archive" })}
        >
          <Icon name={place.folder === "archive" ? "inbox" : "archive"} />
        </Tool>
        <Tool
          label={place.folder === "junk" ? "Mover a entrada" : "No deseados"}
          onClick={() => void post("move", [message.id], { destination: place.folder === "junk" ? "inbox" : "junk" })}
        >
          <Icon name={place.folder === "junk" ? "inbox" : "junk"} />
        </Tool>
        <Tool label={place.folder === "trash" ? "Borrar" : "Papelera"} onClick={() => void post("delete", [message.id])}>
          <Icon name="trash" />
        </Tool>
        <Tool
          label={message.seen ? "Marcar como no leído" : "Marcar como leído"}
          onClick={() => void post("seen", [message.id], { seen: !message.seen })}
        >
          <Icon name={message.seen ? "unread" : "read"} />
        </Tool>
      </div>
    );
  }

  function readerBody(message: MailMessage) {
    return (
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-5 md:px-8">
        <p className="text-[0.68rem] font-semibold uppercase tracking-[0.16em] text-ink">{accountLabel(message.account)}</p>
        <h2 className="mt-2 font-serif text-xl leading-tight md:text-3xl">{message.subject || "(sin asunto)"}</h2>
        <p className="mt-4 text-sm font-semibold">{displayName(place.folder === "sent" ? message.to : message.from)}</p>
        <p className="text-sm text-ash">{place.folder === "sent" ? message.to : message.from}</p>
        <p className="mt-1 text-[0.72rem] text-ash">Para {message.to} · {formatWhen(message.createdAt)}</p>
        {message.html ? (
          <div className="mt-6 text-sm leading-relaxed [&_blockquote]:mt-4 [&_blockquote]:border-l [&_blockquote]:border-ink/20 [&_blockquote]:pl-3 [&_blockquote]:text-ash [&_img]:max-w-full [&_table]:max-w-full" dangerouslySetInnerHTML={{ __html: mailPreviewHtml(message.html) }} />
        ) : (
          <pre className="mt-6 whitespace-pre-wrap font-sans text-sm leading-relaxed">{message.text || "(sin texto)"}</pre>
        )}
        {message.attachments.length ? (
          <div className="mt-6 flex flex-wrap gap-3 border-t border-ink/10 pt-4">
            {message.attachments.map((file) => (
              <a
                key={file.id}
                className="block w-36 border border-ink/10 px-3 py-2 text-sm"
                href={`/api/admin/mail?account=${message.account}&id=${message.id}&file=${file.id}${message.folder ? `&folder=${message.folder}` : ""}`}
              >
                {file.contentType.startsWith("image/") ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img alt="" className="mb-2 max-h-40 w-full object-contain" src={`/api/admin/mail?account=${message.account}&id=${message.id}&file=${file.id}${message.folder ? `&folder=${message.folder}` : ""}`} />
                ) : null}
                <span className="block truncate">{file.filename}</span>
                <span className="mt-1 block text-[0.68rem] text-ash">{formatSize(file.size)}</span>
              </a>
            ))}
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-sm border border-ink/10 bg-porcelain md:flex-row">
      {!navHidden ? (
        <aside className="hidden min-h-0 shrink-0 flex-col overflow-hidden border-ink/10 bg-porcelain md:flex md:border-r" style={{ width: navWidth }}>
          <div className="flex items-center gap-1 px-3 py-3">
            <Tool label="Mensaje nuevo" onClick={() => startCompose("new")}>
              <Icon name="compose" />
            </Tool>
            <Tool label="Ocultar carpetas" active onClick={() => setNavHidden(true)}>
              <Icon name="panel" />
            </Tool>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto">
            <div className="grid gap-2 px-2 pb-4">
              <section>
                <button
                  type="button"
                  onClick={() => toggleGroup("all")}
                  className="flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1 text-left"
                  aria-expanded={!collapsed.all}
                >
                  <span className="flex min-w-0 items-center gap-1">
                    <span className={`text-ash transition-transform ${collapsed.all ? "-rotate-90" : ""}`}><Icon name="chevron" /></span>
                    <span className="truncate text-[0.72rem] uppercase tracking-[0.16em] text-ash">Todas</span>
                  </span>
                  {totalUnread ? <span className="font-bold tabular-nums text-sm text-ink">{totalUnread}</span> : null}
                </button>
                {!collapsed.all ? (
                  <div className="mt-1 grid">
                    <button
                      type="button"
                      onClick={() => openView({ id: "global-inbox" })}
                      className={`flex items-center gap-2 rounded-lg px-2 py-1 text-left text-sm ${view.id === "global-inbox" ? "bg-ink/10" : "hover:bg-ink/5"}`}
                    >
                      <span className="text-ash"><Icon name="inbox" /></span>
                      <span className={`min-w-0 flex-1 truncate ${totalUnread ? "font-semibold" : ""}`}>Entrada</span>
                      {totalUnread ? <span className="font-bold tabular-nums">{totalUnread}</span> : null}
                    </button>
                    {ACCOUNTS.map((item) => {
                      const active = view.id === "all-inbox" && view.account === item.key;
                      const count = counts[item.key] || 0;
                      return (
                        <button
                          key={item.key}
                          type="button"
                          onClick={() => openView({ id: "all-inbox", account: item.key })}
                          className={`flex items-center gap-2 rounded-lg px-2 py-1 text-left text-sm ${active ? "bg-ink/10" : "hover:bg-ink/5"}`}
                        >
                          <span className="text-ash"><Icon name="inbox" /></span>
                          <span className={`min-w-0 flex-1 truncate ${count ? "font-semibold" : ""}`}>{item.label}</span>
                          {count ? <span className="font-bold tabular-nums">{count}</span> : null}
                        </button>
                      );
                    })}
                    <button
                      type="button"
                      onClick={() => openView({ id: "all-drafts" })}
                      className={`flex items-center gap-2 rounded-lg px-2 py-1 text-left text-sm ${view.id === "all-drafts" ? "bg-ink/10" : "hover:bg-ink/5"}`}
                    >
                      <span className="text-ash"><Icon name="draft" /></span>
                      <span className={`min-w-0 flex-1 truncate ${draftCount ? "font-semibold" : ""}`}>Borradores</span>
                      {draftCount ? <span className="font-bold tabular-nums">{draftCount}</span> : null}
                    </button>
                    <button
                      type="button"
                      onClick={() => openView({ id: "all-sent" })}
                      className={`flex items-center gap-2 rounded-lg px-2 py-1 text-left text-sm ${view.id === "all-sent" ? "bg-ink/10" : "hover:bg-ink/5"}`}
                    >
                      <span className="text-ash"><Icon name="sent" /></span>
                      <span className="min-w-0 flex-1 truncate">Enviados</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => openView({ id: "all-junk" })}
                      className={`flex items-center gap-2 rounded-lg px-2 py-1 text-left text-sm ${view.id === "all-junk" ? "bg-ink/10" : "hover:bg-ink/5"}`}
                    >
                      <span className="text-ash"><Icon name="junk" /></span>
                      <span className="min-w-0 flex-1 truncate">No deseados</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => openView({ id: "all-trash" })}
                      className={`flex items-center gap-2 rounded-lg px-2 py-1 text-left text-sm ${view.id === "all-trash" ? "bg-ink/10" : "hover:bg-ink/5"}`}
                    >
                      <span className="text-ash"><Icon name="trash" /></span>
                      <span className="min-w-0 flex-1 truncate">Papelera</span>
                    </button>
                  </div>
                ) : null}
              </section>
              {ACCOUNTS.map((item) => {
                const shut = Boolean(collapsed[item.key]);
                return (
                  <section key={item.key}>
                    <div className="flex items-center gap-0.5">
                      <button
                        type="button"
                        aria-label={shut ? "Expandir" : "Contraer"}
                        aria-expanded={!shut}
                        className="grid size-7 shrink-0 place-items-center rounded-full text-ash hover:bg-ink/5"
                        onClick={() => toggleGroup(item.key)}
                      >
                        <span className={`transition-transform ${shut ? "-rotate-90" : ""}`}><Icon name="chevron" /></span>
                      </button>
                      <button
                        type="button"
                        onClick={() => openView({ id: "box", account: item.key, folder: "inbox" })}
                        className="flex min-w-0 flex-1 items-center justify-between gap-2 rounded-lg px-1 py-1 text-left"
                      >
                        <span className="truncate text-[0.72rem] uppercase tracking-[0.16em] text-ash">{item.label}</span>
                        {counts[item.key] ? <span className="font-bold tabular-nums text-sm text-ink">{counts[item.key]}</span> : null}
                      </button>
                    </div>
                    {!shut ? (
                      <div className="mt-1 grid">
                        {FOLDERS.flatMap((entry) => {
                          const active = view.id === "box" && view.account === item.key && view.folder === entry.id;
                          const count = entry.id === "inbox" ? counts[item.key] : 0;
                          const button = (
                            <button
                              key={entry.id}
                              type="button"
                              onClick={() => openView({ id: "box", account: item.key, folder: entry.id })}
                              className={`flex items-center gap-2 rounded-lg px-2 py-1 text-left text-sm ${active ? "bg-ink/10" : "hover:bg-ink/5"}`}
                            >
                              <span className="text-ash"><Icon name={entry.id === "sent" ? "sent" : entry.id === "trash" ? "trash" : entry.id === "archive" ? "archive" : "inbox"} /></span>
                              <span className={`min-w-0 flex-1 truncate ${count ? "font-semibold" : ""}`}>{entry.label}</span>
                              {count ? <span className="font-bold tabular-nums">{count}</span> : null}
                            </button>
                          );
                          if (entry.id !== "inbox") return [button];
                          const draftsActive = view.id === "box" && view.account === item.key && view.folder === "drafts";
                          const drafts = draftCounts[item.key] || 0;
                          return [button, (
                            <button
                              key="drafts"
                              type="button"
                              onClick={() => openView({ id: "box", account: item.key, folder: "drafts" })}
                              className={`flex items-center gap-2 rounded-lg px-2 py-1 text-left text-sm ${draftsActive ? "bg-ink/10" : "hover:bg-ink/5"}`}
                            >
                              <span className="text-ash"><Icon name="draft" /></span>
                              <span className={`min-w-0 flex-1 truncate ${drafts ? "font-semibold" : ""}`}>Borradores</span>
                              {drafts ? <span className="font-bold tabular-nums">{drafts}</span> : null}
                            </button>
                          )];
                        })}
                      </div>
                    ) : null}
                  </section>
                );
              })}
            </div>
          </div>
        </aside>
      ) : null}
      {!navHidden ? (
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Redimensionar carpetas"
          className="relative z-10 hidden w-1 shrink-0 cursor-col-resize bg-ink/10 hover:bg-gilt md:block"
          onPointerDown={beginNavResize}
        />
      ) : null}

      <section
        ref={readerRef}
        className="flex min-h-0 min-w-0 flex-1 flex-col"
        style={{ ["--mail-list" as string]: `${listPct}%` }}
      >
        <div
          className={`${reading ? "hidden" : "flex"} min-h-0 min-w-0 flex-1 flex-col border-ink/10 bg-porcelain md:flex md:max-h-[var(--mail-list)] md:flex-[0_0_var(--mail-list)]`}
        >
          <div className="relative flex items-center gap-1 border-b border-ink/10 px-2 py-2 md:hidden">
            <Tool label="Mensaje nuevo" onClick={() => startCompose("new")}>
              <Icon name="compose" />
            </Tool>
            <button
              type="button"
              aria-expanded={traysOpen}
              aria-label="Bandeja"
              className="flex h-9 min-w-0 flex-1 items-center justify-between gap-2 rounded-full border border-ink/15 px-3 text-left text-sm text-ink"
              onClick={() => setTraysOpen((value) => !value)}
            >
              <span className="truncate">{trayTitle(view)}{trayCount ? ` (${trayCount})` : ""}</span>
              <svg viewBox="0 0 24 24" className={`size-[18px] shrink-0 text-ash ${traysOpen ? "rotate-180" : ""}`} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="m6 9 6 6 6-6" />
              </svg>
            </button>
            {traysOpen ? (
              <div className="absolute inset-x-2 top-full z-30 max-h-72 overflow-y-auto border border-ink/10 bg-porcelain py-1 shadow-sm">
                <p className="px-3 py-1 text-[0.68rem] uppercase tracking-[0.14em] text-ash">Bandejas</p>
                <TrayChoice label={`Entrada${totalUnread ? ` (${totalUnread})` : ""}`} active={view.id === "global-inbox"} onClick={() => pickTray({ id: "global-inbox" })} />
                {ACCOUNTS.map((item) => {
                  const count = counts[item.key] || 0;
                  return (
                    <TrayChoice
                      key={item.key}
                      label={`${item.label}${count ? ` (${count})` : ""}`}
                      active={view.id === "all-inbox" && view.account === item.key}
                      onClick={() => pickTray({ id: "all-inbox", account: item.key })}
                    />
                  );
                })}
                <p className="mt-1 px-3 py-1 text-[0.68rem] uppercase tracking-[0.14em] text-ash">Todas</p>
                <TrayChoice label={`Borradores${draftCount ? ` (${draftCount})` : ""}`} active={view.id === "all-drafts"} onClick={() => pickTray({ id: "all-drafts" })} />
                <TrayChoice label="Enviados" active={view.id === "all-sent"} onClick={() => pickTray({ id: "all-sent" })} />
                <TrayChoice label="No deseados" active={view.id === "all-junk"} onClick={() => pickTray({ id: "all-junk" })} />
                <TrayChoice label="Papelera" active={view.id === "all-trash"} onClick={() => pickTray({ id: "all-trash" })} />
                {ACCOUNTS.map((item) => (
                  <div key={item.key}>
                    <p className="mt-1 px-3 py-1 text-[0.68rem] uppercase tracking-[0.14em] text-ash">{item.label}</p>
                    {FOLDERS.flatMap((entry) => {
                      const choice = (
                        <TrayChoice
                          key={entry.id}
                          label={entry.label}
                          active={view.id === "box" && view.account === item.key && view.folder === entry.id}
                          onClick={() => pickTray({ id: "box", account: item.key, folder: entry.id })}
                        />
                      );
                      if (entry.id !== "inbox") return [choice];
                      const drafts = draftCounts[item.key] || 0;
                      return [choice, (
                        <TrayChoice
                          key="drafts"
                          label={`Borradores${drafts ? ` (${drafts})` : ""}`}
                          active={view.id === "box" && view.account === item.key && view.folder === "drafts"}
                          onClick={() => pickTray({ id: "box", account: item.key, folder: "drafts" })}
                        />
                      )];
                    })}
                  </div>
                ))}
              </div>
            ) : null}
          </div>
          <div className="flex items-center gap-1 border-b border-ink/10 px-2 py-2">
            {navHidden ? (
              <span className="hidden md:inline-flex">
                <Tool label="Mostrar carpetas" onClick={() => setNavHidden(false)}>
                  <Icon name="panel" />
                </Tool>
              </span>
            ) : null}
            <Tool
              label={selecting ? "Dejar de seleccionar" : "Seleccionar"}
              active={selecting}
              onClick={() => {
                setSelecting((value) => !value);
                setPicked([]);
              }}
            >
              <Icon name="select" />
            </Tool>
            {selecting ? (
              <input
                type="checkbox"
                className="ml-1 size-4"
                checked={allPicked}
                aria-label="Seleccionar todos"
                onChange={() => setPicked(allPicked ? [] : shown.map((item) => item.id))}
              />
            ) : null}
            {place.folder === "drafts" ? null : (
              <Tool label={place.folder === "archive" ? "Mover a entrada" : "Archivar"} disabled={!picked.length} onClick={() => void post("move", picked, { destination: place.folder === "archive" ? "inbox" : "archive" })}>
                <Icon name={place.folder === "archive" ? "inbox" : "archive"} />
              </Tool>
            )}
            {place.folder === "drafts" ? null : (
              <Tool label={place.folder === "junk" ? "Mover a entrada" : "No deseados"} disabled={!picked.length} onClick={() => void post("move", picked, { destination: place.folder === "junk" ? "inbox" : "junk" })}>
                <Icon name={place.folder === "junk" ? "inbox" : "junk"} />
              </Tool>
            )}
            <Tool label={place.folder === "drafts" ? "Borrar" : place.folder === "trash" ? "Borrar" : "Papelera"} disabled={!picked.length} onClick={() => { if (place.folder === "drafts") void removeDrafts(picked); else void post("delete", picked); }}>
              <Icon name="trash" />
            </Tool>
            {place.folder === "drafts" ? null : (
              <Tool
                label={markAsRead ? "Marcar como leído" : "Marcar como no leído"}
                disabled={!picked.length}
                onClick={() => void post("seen", picked, { seen: markAsRead })}
              >
                <Icon name={markAsRead ? "read" : "unread"} />
              </Tool>
            )}
            <Tool label="Buscar" active={searchOpen} onClick={() => setSearchOpen((value) => !value)}>
              <Icon name="search" />
            </Tool>
            {place.folder === "drafts" ? null : (
              <Tool label="Filtro" active={readFilter !== "all"} onClick={() => setReadFilter((value) => (value === "all" ? "unread" : value === "unread" ? "read" : "all"))}>
                <Icon name="filter" />
              </Tool>
            )}
          </div>
          {searchOpen ? (
            <div className="border-b border-ink/10 px-3 py-2">
              <input ref={searchRef} value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Buscar en asunto, remitente o destinatario" aria-label="Buscar" className="w-full bg-transparent text-sm text-ink outline-none placeholder:text-ash" />
            </div>
          ) : null}
          {readFilter !== "all" ? <p className="border-b border-ink/10 px-3 py-1 text-[0.68rem] uppercase tracking-[0.14em] text-ash">{readFilter === "unread" ? "No leídos" : "Leídos"}</p> : null}
          {notice ? <p className="px-4 py-2 text-sm text-ash">{notice}</p> : null}
          {error ? <p className="px-4 py-2 text-sm text-ash">{error}</p> : null}
          {connect ? <a href={connect} className="mx-4 mb-2 inline-block rounded-full bg-ink px-4 py-2 text-sm text-porcelain">Conectar Hotmail</a> : null}
          <div className="min-h-0 flex-1 overflow-y-auto">
            {loading && !messages.length ? <p className="px-4 py-6 text-sm text-ash">Abriendo…</p> : null}
            {!loading && !messages.length && !connect ? <p className="px-4 py-6 text-sm text-ash">{place.folder === "drafts" ? "No hay borradores." : "Esta bandeja está vacía."}</p> : null}
            {!loading && messages.length > 0 && !shown.length ? <p className="px-4 py-6 text-sm text-ash">Ningún mensaje coincide.</p> : null}
            <ul>
              {shown.map((item) => {
                const active = selected?.id === item.id;
                return (
                  <li key={item.id} className={`border-b border-ink/5 ${active ? "bg-ink/[0.04]" : ""}`}>
                    <div className="flex items-start gap-2 px-3 py-2.5">
                      {selecting ? (
                        <input
                          type="checkbox"
                          className="mt-1 size-4 shrink-0"
                          checked={picked.includes(item.id)}
                          aria-label="Seleccionar"
                          onChange={() => togglePick(item.id)}
                        />
                      ) : (
                        <span className={`mt-2 size-2 shrink-0 rounded-full ${item.seen ? "bg-transparent" : "bg-ink"}`} />
                      )}
                      <button
                        type="button"
                        className="min-w-0 flex-1 text-left"
                        onClick={() => { if (place.folder === "drafts") void openDraft(item.id); else void openMessage(item.id); }}
                        onDoubleClick={() => { void openFocused(item.id); }}
                      >
                        <span className="flex items-baseline justify-between gap-3">
                          <span className={`truncate text-sm ${item.seen ? "text-ash" : "font-semibold text-ink"}`}>
                            {place.folder === "drafts" ? (item.to.trim() ? displayName(item.to) : "(sin destinatario)") : place.folder === "sent" ? displayName(item.to) : displayName(item.from)}
                          </span>
                          <span className="shrink-0 text-[0.68rem] text-ash">{formatWhen(item.createdAt)}</span>
                        </span>
                        <span className={`mt-0.5 flex items-center gap-1 truncate text-sm ${item.seen ? "text-ink/80" : "font-semibold"}`}>
                          {item.files > 0 ? <span className="text-ash"><Icon name="clip" /></span> : null}
                          <span className="truncate">{item.subject || "(sin asunto)"}</span>
                        </span>
                        {mixed ? <span className="mt-0.5 block text-[0.68rem] font-semibold uppercase tracking-[0.14em] text-ink">{accountLabel(item.account)}</span> : null}
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>

        <div
          role="separator"
          aria-orientation="horizontal"
          aria-label="Redimensionar lista"
          className="relative z-10 hidden h-1 shrink-0 cursor-row-resize bg-ink/10 hover:bg-gilt md:block"
          onPointerDown={beginListResize}
        />

        <div className={`${reading ? "flex" : "hidden"} min-h-0 min-w-0 flex-1 flex-col bg-porcelain md:flex`}>
          {compose ? (
            <form
              className="flex min-h-0 flex-1 flex-col"
              onSubmit={(event) => {
                event.preventDefault();
                void submitCompose();
              }}
            >
              <div className="flex items-center gap-1 border-b border-ink/10 px-2 py-2">
                <Tool label="Cerrar" onClick={() => { composeEpoch.current += 1; void saveDraftNow({ quiet: true }); setCompose(null); setFiles([]); }}>
                  <Icon name="close" />
                </Tool>
                <Tool label="Adjuntar" onClick={() => fileRef.current?.click()}>
                  <Icon name="clip" />
                </Tool>
                <Tool label="Enlace" onMouseDown={() => openLink.current()}>
                  <Icon name="link" />
                </Tool>
                <span className="ml-auto text-[0.68rem] text-ash">{phase}</span>
                <button type="button" onClick={() => void keepDraft()} disabled={sending} className="rounded-full px-3 py-1 text-sm text-ink hover:bg-ink/5 disabled:opacity-30">
                  Guardar
                </button>
                <button type="submit" aria-label="Enviar" title="Enviar" disabled={sending} className="grid size-8 place-items-center rounded-full text-ink hover:bg-ink/5 disabled:opacity-30">
                  <Icon name="send" />
                </button>
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto bg-porcelain px-4 py-4 md:px-6">
                <div className="flex flex-wrap gap-1">
                  {ACCOUNTS.map((item) => (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => setCompose({ ...compose, from: item.key })}
                      className={`rounded-full px-2 py-1 text-[0.68rem] uppercase tracking-[0.14em] ${compose.from === item.key ? "bg-ink text-porcelain" : "text-ash hover:bg-ink/5"}`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
                <p className="mt-3 text-sm text-ink">{box.fromName}</p>
                <p className="text-[0.68rem] uppercase tracking-[0.16em] text-ash">{box.address}</p>
                <label className="field-label mt-4">
                  Para
                  <input className="field" value={compose.to} onChange={(event) => setCompose({ ...compose, to: event.target.value })} required />
                </label>
                <label className="field-label mt-3">
                  Asunto
                  <input className="field" value={compose.subject} onChange={(event) => setCompose({ ...compose, subject: event.target.value })} />
                </label>
                <ComposeBody
                  key={compose.draft}
                  initial={compose.text}
                  onChange={(value) => setCompose((current) => (current ? { ...current, text: value } : current))}
                  bindLink={(open) => { openLink.current = open; }}
                />
                <input
                  ref={fileRef}
                  className="hidden"
                  type="file"
                  multiple
                  onChange={(event) => {
                    const next = Array.from(event.target.files || []);
                    setFiles((prev) => [...prev, ...next].slice(0, MAX_FILES));
                    event.target.value = "";
                  }}
                />
                {compose.remoteFiles.length ? (
                  <ul className="mt-3 grid gap-1">
                    {compose.remoteFiles.map((file) => (
                      <li key={file.id} className="flex items-center justify-between gap-3 text-sm">
                        <span className="min-w-0 truncate">{file.filename}</span>
                        <span className="shrink-0 text-[0.68rem] text-ash">{formatSize(file.size)}</span>
                      </li>
                    ))}
                  </ul>
                ) : null}
                {compose.savedFiles.length ? (
                  <ul className="mt-3 grid gap-1">
                    {compose.savedFiles.map((file) => (
                      <li key={file.pathname} className="flex items-center justify-between gap-3 text-sm">
                        <span className="min-w-0 truncate">{file.filename}</span>
                        <span className="shrink-0 text-[0.68rem] text-ash">{formatSize(file.size)}</span>
                        <button type="button" aria-label="Quitar adjunto" className="text-ash" onClick={() => setCompose((item) => item ? { ...item, savedFiles: item.savedFiles.filter((saved) => saved.pathname !== file.pathname) } : item)}>
                          <Icon name="close" />
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : null}
                {compose.forwardFiles.length ? (
                  <ul className="mt-3 grid gap-1">
                    {compose.forwardFiles.map((file) => (
                      <li key={file.id} className="flex items-center justify-between gap-3 text-sm">
                        <span className="min-w-0 truncate">{file.filename}</span>
                        <span className="shrink-0 text-[0.68rem] text-ash">{formatSize(file.size)}</span>
                      </li>
                    ))}
                  </ul>
                ) : null}
                {files.length ? (
                  <ul className="mt-3 grid gap-1">
                    {files.map((file, index) => (
                      <li key={`${file.name}-${index}`} className="flex items-center justify-between gap-3 text-sm">
                        <span className="min-w-0 truncate">{file.name}</span>
                        <span className="shrink-0 text-[0.68rem] text-ash">{formatSize(file.size)}</span>
                        <button type="button" aria-label="Quitar adjunto" className="text-ash" onClick={() => setFiles((prev) => prev.filter((_, item) => item !== index))}>
                          <Icon name="close" />
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : null}
                <p className="mt-2 text-[0.68rem] text-ash">{box.key === "binder" ? "Sale como STAFF My K-Pop Binder. Hasta 20 archivos y 20 MB." : box.key === "hotmail" ? "Sale como Ana Belén Martínez. Hasta 20 archivos y 20 MB." : box.key === "kora" ? "Sale como Koragenda (team@koragenda.com). Hasta 20 archivos y 20 MB." : "Hasta 20 archivos y 20 MB. Quien lo reciba verá este fondo y esta firma."}</p>
                {box.signature ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={box.signature} alt="Firma" className="mt-4 w-[193px] max-w-full" />
                ) : null}
              </div>
            </form>
          ) : selected ? (
            <article className="flex min-h-0 flex-1 flex-col">
              {readerToolbar(selected, { showBack: true })}
              {readerBody(selected)}
            </article>
          ) : (
            <div className="hidden flex-1 items-center justify-center px-6 text-sm text-ash md:flex">
              {box.address}
            </div>
          )}
        </div>
      </section>

      {focusOpen && selected && !compose ? (
        <div className="fixed inset-0 z-[90] flex items-end justify-center bg-ink/40 p-3 sm:items-center sm:p-6" role="presentation">
          <button type="button" className="absolute inset-0 cursor-default" aria-label="Cerrar" onClick={() => setFocusOpen(false)} />
          <div
            role="dialog"
            aria-modal="true"
            aria-label={selected.subject || "Correo"}
            className="relative flex max-h-[min(94dvh,56rem)] w-full max-w-3xl flex-col border border-ink/10 bg-porcelain text-ink shadow-[0_24px_60px_rgba(26,22,19,0.18)]"
          >
            <article className="flex min-h-0 flex-1 flex-col overflow-hidden">
              {readerToolbar(selected, { showClose: true })}
              {readerBody(selected)}
            </article>
          </div>
        </div>
      ) : null}
    </div>
  );
}
