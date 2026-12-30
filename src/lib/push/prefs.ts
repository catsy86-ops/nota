import { createPersistedStore } from "@/lib/persistedStore";
import { DZIEN } from "@/lib/storage/names";
import { allowedEndpoint } from "@/lib/net/endpoints";
import { cleanQuietHours, cleanTime, type QuietHours } from "@/lib/push/quiet";
import { cleanSnoozeKind, SNOOZE_BUTTON_LABEL, type SnoozeKind } from "@/lib/snoozeChoice";
import { writeSnoozeLabel } from "@/lib/push/shown";

/**
 * Powiadomienia przy zamkniętej aplikacji (Web Push przez własny serwer `push-server/`).
 * Ustawienie urządzenia (localStorage), nie dokumentu Yjs: subskrypcja należy do tej
 * przeglądarki, a dwa telefony z tym samym harmonogramem dostałyby każde przypomnienie dwa razy.
 */
export const PUSH_PREFS_KEY = DZIEN.push;

/**
 * Token serwera powiadomień (`PUSH_TOKEN` na serwerze). Osobny klucz niż `PUSH_PREFS_KEY`, bo ten wchodzi do kopii
 * zapasowej, a token to sekret: nie ma go w plikach kopii ani w eksporcie, a na nowym telefonie wpisuje się go od nowa.
 */
export const PUSH_TOKEN_KEY = DZIEN.pushToken;
export const PUSH_TOKEN_MAX = 200;

export const cleanPushToken = (raw: string): string => raw.replace(/\s+/g, "").slice(0, PUSH_TOKEN_MAX);

export const pushToken = createPersistedStore<string>(PUSH_TOKEN_KEY, "", {
  merge: (d, s) => (typeof s === "string" ? cleanPushToken(s) : d),
});

export interface PushSyncResult {
  at: number;
  ok: boolean;
  /** Liczba zaplanowanych terminów (przy `ok`). */
  count?: number;
  error?: string;
}

export interface PushPrefs {
  /** Adres serwera bez końcowego „/” („https://push.example.com”). */
  server: string;
  enabled: boolean;
  /** Skrót ostatnio wysłanej listy — bez zmian nie wysyłamy jej ponownie. */
  sentHash?: string;
  last?: PushSyncResult;
  /** Wyłączone kategorie przypomnień (`PUSH_CATEGORIES` w `schedule.ts`). Brak = wszystkie włączone. */
  off?: string[];
  /** Serwer przyjmuje terminy zaszyfrowane (`GET /vapid` → `enc: 1`, S3.1). Bez tego klient wysyła stary, jawny format. */
  enc?: boolean;
  /** Kiedy ostatnio sprawdzono `enc` (odświeżane co 6 h przy wysyłce). */
  encAt?: number;
  /** Serwer, który przyjmował szyfrogramy, przestał ogłaszać `enc: 1`: nic nie wysyłamy jawnie do ponownego włączenia. */
  encLost?: boolean;
  /**
   * S3.2: `"device"` — w `pushToken` leży token tej subskrypcji wydany przez `POST /register`, nie `PUSH_TOKEN` serwera.
   * Brak = token serwera (stary serwer bez `/register` albo włączone przed S3.2).
   */
  tokenKind?: "device";
  /** Serwer wydaje tokeny urządzeń (`GET /vapid` → `reg: 1`, S3.2); odświeżane razem z `enc`. */
  reg?: boolean;
  /** C1 planu powiadomień: godziny ciszy — dla Web Push i alarmów telefonu. Brak = wyłączone. */
  quiet?: QuietHours;
  /** C2 planu powiadomień: godzina porannego podsumowania („GG:MM”). Brak = wyłączone. */
  morning?: string;
  /** Podsumowanie bez tytułów i miejsc: na zablokowanym ekranie widać same liczby (2.8). Brak = z treścią. */
  morningPlain?: boolean;
  /** C5: na ile odkłada „Odłóż” w powiadomieniu — ostatni wybór w aplikacji albo w Ustawieniach. Brak = 10 min. */
  snooze?: SnoozeKind;
}

export const pushPrefs = createPersistedStore<PushPrefs>(PUSH_PREFS_KEY, { server: "", enabled: false, off: [] }, {
  merge: (d, s) => (s && typeof s === "object"
    ? { ...d, ...s, enabled: s.enabled === true && typeof s.server === "string" && s.server !== "", off: Array.isArray(s.off) ? s.off.filter((x): x is string => typeof x === "string") : [], quiet: cleanQuietHours(s.quiet), morning: cleanTime(s.morning), morningPlain: s.morningPlain === true || undefined, snooze: cleanSnoozeKind(s.snooze) }
    : d),
});

/** Włącza albo wyłącza jedną kategorię przypomnień. Zmiana wysyła harmonogram od nowa (`PushScheduleSync`). */
export function setPushCategory(id: string, on: boolean): void {
  const off = pushPrefs.get().off ?? [];
  pushPrefs.set({ ...pushPrefs.get(), off: on ? off.filter((x) => x !== id) : [...off.filter((x) => x !== id), id] });
}

/** Domyślne godziny ciszy po włączeniu przełącznika. */
export const DEFAULT_QUIET_HOURS: QuietHours = { from: "22:00", to: "07:00" };

/** Włącza, zmienia albo (`null`) wyłącza godziny ciszy. Zmiana wysyła harmonogram od nowa. */
export function setQuietHours(q: QuietHours | null): void {
  pushPrefs.set({ ...pushPrefs.get(), quiet: q ? cleanQuietHours(q) : undefined });
}

/** Domyślna godzina porannego podsumowania po włączeniu przełącznika. */
export const DEFAULT_MORNING = "07:00";

/** Włącza, zmienia albo (`null`) wyłącza poranne podsumowanie. Zmiana wysyła harmonogram od nowa. */
export function setMorningSummary(time: string | null): void {
  pushPrefs.set({ ...pushPrefs.get(), morning: cleanTime(time) });
}

/** Podsumowanie z samymi liczbami, bez tytułów. Zmiana wysyła harmonogram od nowa. */
export function setMorningPlain(on: boolean): void {
  pushPrefs.set({ ...pushPrefs.get(), morningPlain: on || undefined });
}

/** Zapamiętuje rodzaj odłożenia dla przycisku w powiadomieniu (C5). Bez zmiany — bez zapisu. */
export function setSnoozeChoice(kind: SnoozeKind): void {
  if (pushPrefs.get().snooze === kind) return;
  pushPrefs.set({ ...pushPrefs.get(), snooze: kind });
  // Od razu dla workera; `PushScheduleSync` i tak odświeża napis przy każdym montowaniu (rozjazd po resecie).
  void writeSnoozeLabel(SNOOZE_BUTTON_LABEL[kind]);
}

export const updatePushPrefs = (patch: Partial<PushPrefs>) => pushPrefs.set({ ...pushPrefs.get(), ...patch });

/** Adres serwera: https albo http na tym komputerze (`allowedEndpoint`, S1.2); bez ścieżki zapytania i końcowego „/”. `null` = błędny. */
export function normalizePushServer(raw: string): string | null {
  const t = raw.trim();
  if (!t) return null;
  let u: URL;
  try { u = new URL(/^[a-z]+:\/\//i.test(t) ? t : `https://${t}`); } catch { return null; }
  if (!allowedEndpoint(u, "http")) return null;
  return `${u.origin}${u.pathname.replace(/\/+$/, "")}`;
}
