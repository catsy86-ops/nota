/**
 * Godziny ciszy i czas „GG:MM” (C1, C2 planu powiadomień). Osobny lekki moduł: `prefs.ts` wchodzi do paczki startowej
 * (przez `reminders/sink.ts` i kopię), a `schedule.ts` ciągnie logikę Pracy i Grafiku — import z niego rozdmuchałby start.
 */
/** Godziny ciszy („22:00”–„07:00”); okno może przechodzić przez północ. Ustawienie per urządzenie (`kaczy.push.v1`). */
export interface QuietHours {
  from: string;
  to: string;
}

export const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;
export const minutesOf = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

/** Godzina „GG:MM” z `localStorage` (niezaufana); inaczej brak. */
export const cleanTime = (raw: unknown): string | undefined => (typeof raw === "string" && TIME_RE.test(raw) ? raw : undefined);

/** Godziny ciszy z `localStorage` (niezaufane): dwa czasy „GG:MM”, różne od siebie; inaczej brak. */
export function cleanQuietHours(raw: unknown): QuietHours | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const { from, to } = raw as Record<string, unknown>;
  return typeof from === "string" && typeof to === "string" && TIME_RE.test(from) && TIME_RE.test(to) && from !== to ? { from, to } : undefined;
}

/** Termin z okna ciszy przesunięty na jego koniec (tego albo następnego dnia); poza oknem — bez zmian. */
export function moveOutOfQuiet(at: number, q: QuietHours): number {
  const d = new Date(at);
  const m = d.getHours() * 60 + d.getMinutes();
  const from = minutesOf(q.from);
  const to = minutesOf(q.to);
  const inside = from < to ? m >= from && m < to : m >= from || m < to;
  if (!inside) return at;
  // Okno przez północ, termin przed północą: koniec ciszy jest następnego dnia.
  const nextDay = from > to && m >= from ? 1 : 0;
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + nextDay, Math.floor(to / 60), to % 60).getTime();
}

/**
 * Nie przesuwane przez godziny ciszy: liczniki uruchomione przez użytkownika (koniec próby `t:`, koniec przerwy `c:`)
 * i alarm przed zmianą w Grafiku (`a:`) — ten ma właśnie obudzić.
 */
export const QUIET_EXEMPT = ["t:", "c:", "a:"] as const;

/** Czy powiadomienie o tym kluczu ma teraz milczeć (okno ciszy, klucz spoza wyjątków). Bez klucza — tak jak z kluczem. */
export function silencedNow(now: number, q: QuietHours | undefined, key?: string): boolean {
  if (!q || (key && QUIET_EXEMPT.some((p) => key.startsWith(p)))) return false;
  return moveOutOfQuiet(now, q) !== now;
}
