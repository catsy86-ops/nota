/**
 * Jednorazowy znacznik od service workera (`public/sw-notifications.js`): adres `/grafik?akcja=shift-done` otworzyło
 * powiadomienie. Bez niego ten sam adres mógłby podsunąć link na obcej stronie i zapisać koniec zmiany bez pytania.
 */
const CACHE = "notki-push";
const MARK = "/__shift-action";
const MAX_AGE_MS = 5 * 60_000;

/** APK bez service workera: alarm sam otwiera ten adres, więc stawia ten sam znacznik. */
export async function putShiftActionMark(dayKey: string, now: number = Date.now()): Promise<void> {
  try {
    await (await caches.open(CACHE)).put(MARK, new Response(JSON.stringify({ dayKey, at: now })));
  } catch { /* bez znacznika aplikacja zapyta przed zapisem */ }
}

export async function takeShiftActionMark(dayKey: string, now: number = Date.now()): Promise<boolean> {
  if (typeof caches === "undefined") return false;
  try {
    const cache = await caches.open(CACHE);
    const res = await cache.match(MARK);
    if (!res) return false;
    await cache.delete(MARK);
    const mark = await res.json() as { dayKey?: unknown; at?: unknown } | null;
    return mark?.dayKey === dayKey && typeof mark.at === "number" && now - mark.at >= 0 && now - mark.at < MAX_AGE_MS;
  } catch { return false; }
}
