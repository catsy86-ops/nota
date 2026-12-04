/**
 * C4 planu powiadomień: historia ostatnich 50 powiadomień na tym urządzeniu — kiedy, co i jaka akcja. Do diagnozy
 * „nie przyszło” i powrotu do zamkniętego powiadomienia (stuknięcie w wiersz otwiera adres).
 *
 * Trzyma ją Cache Storage (`notki-push` / `/__push-log`), bo pisze do niej i strona, i service worker
 * (`public/sw-notifications.js`, te same nazwy). Bez synchronizacji i poza kopią. Tytuł to tytuł powiadomienia —
 * notatka prywatna ma w nim tylko „Przypomnienie z notatki prywatnej”; treści nie zapisujemy.
 */
const LOG_CACHE = "notki-push";
const LOG_URL = "/__push-log";
export const NOTIFY_LOG_MAX = 50;

/** Skąd: powiadomienie z otwartej karty, Web Push przy zamkniętej aplikacji, alarm telefonu (APK). */
export type NotifySource = "tab" | "push" | "alarm";
/**
 * Co: pokazane, zastane w zasobniku przy otwarciu (APK — system nie podaje godziny), termin alarmu, który minął przy
 * zamkniętej aplikacji (A7, z zapamiętanego planu), stuknięte, przyciski.
 */
export type NotifyEvent = "shown" | "tray" | "due" | "open" | "done" | "snooze" | "shift-done" | "inbox";

export interface NotifyLogEntry {
  at: number;
  src: NotifySource;
  ev: NotifyEvent;
  title: string;
  /** Ścieżka w aplikacji — stuknięcie w wiersz historii ją otwiera. */
  url?: string;
  /** Numer alarmu Androida — żeby powiadomienie zastane w zasobniku nie trafiało do historii przy każdym otwarciu. */
  id?: number;
  /** Klucz terminu (`pushKey`, a dla podsumowania grupy `g:<kategoria>:<chwila>`) — A7 po nim poznaje obsłużone. */
  key?: string;
}

const SOURCES: readonly string[] = ["tab", "push", "alarm"];
const EVENTS: readonly string[] = ["shown", "tray", "due", "open", "done", "snooze", "shift-done", "inbox"];
const safeUrl = (u: unknown): string | undefined => (typeof u === "string" && /^\/(?![/\\])/.test(u) && u.length <= 300 ? u : undefined);

/** Wpisy z pamięci (niezaufane): tylko poprawne, najnowsze na końcu, najwyżej `NOTIFY_LOG_MAX`. */
export function cleanNotifyLog(raw: unknown): NotifyLogEntry[] {
  if (!Array.isArray(raw)) return [];
  const out: NotifyLogEntry[] = [];
  for (const r of raw) {
    if (!r || typeof r !== "object") continue;
    const e = r as Record<string, unknown>;
    if (typeof e.at !== "number" || !Number.isFinite(e.at) || !SOURCES.includes(e.src as string) || !EVENTS.includes(e.ev as string) || typeof e.title !== "string") continue;
    out.push({
      at: e.at, src: e.src as NotifySource, ev: e.ev as NotifyEvent, title: e.title.slice(0, 120),
      ...(safeUrl(e.url) ? { url: safeUrl(e.url) } : {}),
      ...(typeof e.id === "number" ? { id: e.id } : {}),
      ...(typeof e.key === "string" && e.key.length <= 120 ? { key: e.key } : {}),
    });
  }
  return out.slice(-NOTIFY_LOG_MAX);
}

export function appendNotifyLog(list: readonly NotifyLogEntry[], entry: NotifyLogEntry): NotifyLogEntry[] {
  return [...list, { ...entry, title: entry.title.slice(0, 120) }].slice(-NOTIFY_LOG_MAX);
}

export async function readNotifyLog(): Promise<NotifyLogEntry[]> {
  if (typeof caches === "undefined") return [];
  try {
    const res = await (await caches.open(LOG_CACHE)).match(LOG_URL);
    return cleanNotifyLog(res ? await res.json() : []);
  } catch { return []; }
}

async function writeNotifyLog(list: readonly NotifyLogEntry[]): Promise<void> {
  await (await caches.open(LOG_CACHE)).put(LOG_URL, new Response(JSON.stringify(list), { headers: { "Content-Type": "application/json" } }));
}

/** Dopisuje wpisy (kolejno, żeby dwa zapisy naraz z tej strony nie zgubiły się nawzajem). */
let queue: Promise<void> = Promise.resolve();
export function logNotify(...entries: NotifyLogEntry[]): Promise<void> {
  if (typeof caches === "undefined" || entries.length === 0) return Promise.resolve();
  queue = queue.then(async () => {
    try {
      let list = await readNotifyLog();
      for (const e of entries) list = appendNotifyLog(list, e);
      await writeNotifyLog(list);
    } catch { /* bez Cache Storage — bez historii */ }
  });
  return queue;
}

export function clearNotifyLog(): Promise<void> {
  if (typeof caches === "undefined") return Promise.resolve();
  queue = queue.then(async () => { try { await writeNotifyLog([]); } catch { /* bez historii */ } });
  return queue;
}

/** Akcja z identyfikatora przycisku powiadomienia (`snooze10`, `done`, `shift-done`); puste — stuknięcie. */
export function notifyEventOf(action: string): NotifyEvent {
  return action === "snooze10" ? "snooze" : action === "done" ? "done" : action === "shift-done" ? "shift-done" : "open";
}

export const NOTIFY_EVENT_LABEL: Record<NotifyEvent, string> = {
  shown: "pokazane",
  tray: "w zasobniku przy otwarciu",
  due: "przy zamkniętej aplikacji",
  open: "otwarte",
  done: "Gotowe",
  snooze: "odłożone",
  "shift-done": "Skończyłem",
  inbox: "dopisane do Skrzynki",
};

export const NOTIFY_SOURCE_LABEL: Record<NotifySource, string> = {
  tab: "z aplikacji",
  push: "Web Push",
  alarm: "alarm telefonu",
};
