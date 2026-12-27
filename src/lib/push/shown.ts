/**
 * Klucze powiadomień wspólne dla strony i serwera push oraz pamięć „już pokazane”.
 * Ten sam termin może przyjść dwiema drogami: z serwera (aplikacja zamknięta) i z timera
 * strony (aplikacja otwarta albo otwarta później). Obie zapisują klucz w Cache Storage,
 * które widzi i strona, i service worker (`public/sw-notifications.js` — te same nazwy).
 */
const SHOWN_CACHE = "notki-push";
const SHOWN_URL = "/__push-shown";
const SHOWN_MAX = 200;
/** C5: napis przycisku „Odłóż” dla workera (Web Push przy zamkniętej aplikacji) — worker nie widzi `localStorage`. */
const SNOOZE_URL = "/__push-snooze";

export async function writeSnoozeLabel(label: string): Promise<void> {
  if (typeof caches === "undefined") return;
  try {
    await (await caches.open(SHOWN_CACHE)).put(SNOOZE_URL, new Response(JSON.stringify({ label }), { headers: { "Content-Type": "application/json" } }));
  } catch { /* bez Cache Storage — worker pokaże „Odłóż 10 min”, a przycisk i tak odłoży o wybrany czas */ }
}

export const pushKey = {
  note: (id: string, at: number) => `n:${id}:${at}`,
  /** Wcześniejszy sygnał terminu `at` (T 3.2) — ten sam prefiks `n:id`, więc ta sama kategoria i ten sam `tag`. */
  noteLead: (id: string, at: number) => `n:${id}:${at}:lead`,
  evening: (forKey: string) => `e:${forKey}`,
  shiftCheck: (dayKey: string) => `z:${dayKey}`,
  shiftAlarm: (dayKey: string) => `a:${dayKey}`,
  /** Koniec zmiany (G4.1): „Koniec zmiany” zapisuje godzinę końca tego dnia. */
  shiftEnd: (dayKey: string) => `s:${dayKey}`,
  reportDay: (dayKey: string) => `rd:${dayKey}`,
  reportWeek: (weekKey: string) => `rw:${weekKey}`,
  problem: (entryId: string) => `p:${entryId}`,
  /** Rano w dniu terminu usterki; termin w kluczu, więc przesunięty przypomina na nowo. */
  faultDue: (entryId: string, due: string) => `p:${entryId}:${due}`,
  /** Usterka wciąż otwarta dzień po terminie. */
  faultOverdue: (entryId: string, due: string) => `p:${entryId}:${due}:po`,
  order: (shortageId: string, since: number) => `o:${shortageId}:${since}`,
  delivery: (shortageId: string, due: number) => `d:${shortageId}:${due}`,
  service: (callId: string, due: string) => `v:${callId}:${due}`,
  /** Termin zlecenia własnego (KW3): wieczór wcześniej. */
  job: (siteId: string, term: string) => `j:${siteId}:${term}`,
  /** Koniec próby szczelności (B3.1): klucz to moment startu próby. */
  pressure: (startedAt: number) => `t:${startedAt}`,
  /** Poranne podsumowanie dnia (C2 planu powiadomień). */
  morning: (dayKey: string) => `m:${dayKey}`,
  /** Koniec przerwy w treningu (C2.6): klucz to moment startu przerwy. */
  rest: (startedAt: number) => `c:${startedAt}`,
};

async function readShown(): Promise<string[]> {
  if (typeof caches === "undefined") return [];
  try {
    const res = await (await caches.open(SHOWN_CACHE)).match(SHOWN_URL);
    const list: unknown = res ? await res.json() : [];
    return Array.isArray(list) ? list.filter((k): k is string => typeof k === "string") : [];
  } catch { return []; }
}

export async function wasShown(key: string): Promise<boolean> {
  return (await readShown()).includes(key);
}

export async function markShown(key: string): Promise<void> {
  if (typeof caches === "undefined") return;
  try {
    const list = (await readShown()).filter((k) => k !== key);
    list.push(key);
    const cache = await caches.open(SHOWN_CACHE);
    await cache.put(SHOWN_URL, new Response(JSON.stringify(list.slice(-SHOWN_MAX)), { headers: { "Content-Type": "application/json" } }));
  } catch { /* bez Cache Storage — co najwyżej podwójne powiadomienie */ }
}
