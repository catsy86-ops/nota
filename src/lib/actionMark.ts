/**
 * Jednorazowy znacznik od service workera (`public/sw-notifications.js`): adres z `?akcja=…` otworzyło powiadomienie.
 * Bez niego ten sam adres mógłby podsunąć link na obcej stronie i bez pytania zapisać koniec zmiany albo odhaczyć termin.
 * Klucz: dzień zmiany („2026-11-06”) albo `noteActionKey`.
 */
const CACHE = "notki-push";
const MARK = "/__action-mark";
const MAX_AGE_MS = 5 * 60_000;

/** Klucz znacznika dla „Gotowe” i „Odłóż” w powiadomieniu o terminie. */
export const noteActionKey = (action: string, noteId: string) => `${action}:${noteId}`;

/** APK bez service workera: alarm sam otwiera ten adres, więc stawia ten sam znacznik. */
export async function putActionMark(key: string, now: number = Date.now()): Promise<void> {
  try {
    await (await caches.open(CACHE)).put(MARK, new Response(JSON.stringify({ key, at: now })));
  } catch { /* bez znacznika aplikacja zapyta przed zapisem */ }
}

export async function takeActionMark(key: string, now: number = Date.now()): Promise<boolean> {
  if (typeof caches === "undefined") return false;
  try {
    const cache = await caches.open(CACHE);
    const res = await cache.match(MARK);
    if (!res) return false;
    await cache.delete(MARK);
    const mark = await res.json() as { key?: unknown; at?: unknown } | null;
    return mark?.key === key && typeof mark.at === "number" && now - mark.at >= 0 && now - mark.at < MAX_AGE_MS;
  } catch { return false; }
}
