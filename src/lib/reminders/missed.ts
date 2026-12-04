import { pluralPl } from "@/lib/plural";
import type { PushItem } from "@/lib/push/schedule";
import type { NotifyLogEntry } from "@/lib/push/history";

/**
 * A7 planu powiadomień: co przyszło, gdy aplikacja była zamknięta. Android nie mówi aplikacji o pokazanym alarmie,
 * więc APK zapamiętuje ostatni plan (`kaczy.alarms.plan.v1`) i po otwarciu porównuje go z zegarem i historią (C4).
 * Notatki pomijamy — ich zaległe terminy strona pokazuje sama po otwarciu (`useReminderNotifications`).
 * Czyste funkcje — zapis i dymek w `nativeSink.ts`.
 */
export interface PlannedAlarm {
  key: string;
  at: number;
  title: string;
  url: string;
}

export interface SavedPlan {
  /** Kiedy plan zapisano (ostatnie planowanie albo ostatnie sprawdzenie). */
  savedAt: number;
  items: PlannedAlarm[];
}

/** Najwięcej pozycji w zapamiętanym planie — zgodnie z limitem alarmów APK. */
const PLAN_MAX = 400;

/** Plan do zapamiętania: bez notatek, najbliższe najpierw. */
export function planSnapshot(items: readonly PushItem[], now: number): SavedPlan {
  return {
    savedAt: now,
    items: items
      .filter((i) => !i.key.startsWith("n:") && i.at > now)
      .sort((a, b) => a.at - b.at)
      .slice(0, PLAN_MAX)
      .map((i) => ({ key: i.key, at: i.at, title: i.title, url: i.url })),
  };
}

/** Plan z `localStorage` (niezaufany); zły kształt — brak. */
export function cleanSavedPlan(raw: unknown): SavedPlan | null {
  if (!raw || typeof raw !== "object") return null;
  const { savedAt, items } = raw as Record<string, unknown>;
  if (typeof savedAt !== "number" || !Array.isArray(items)) return null;
  const ok = items.filter((x): x is PlannedAlarm => !!x && typeof x === "object"
    && typeof (x as PlannedAlarm).key === "string" && typeof (x as PlannedAlarm).at === "number"
    && typeof (x as PlannedAlarm).title === "string" && typeof (x as PlannedAlarm).url === "string");
  return { savedAt, items: ok.slice(0, PLAN_MAX) };
}

/**
 * Terminy, które minęły od zapisu planu do teraz i nie zostały obsłużone z powiadomienia: brak wpisu historii ze
 * stuknięciem albo przyciskiem dla tego klucza. Stuknięcie w podsumowanie grupy (C3, `g:<kategoria>:<chwila>`)
 * obsługuje wszystkie terminy z tej chwili. Zastane w zasobniku też się liczą — przyszły przy zamkniętej aplikacji.
 */
export function missedAlarms(plan: SavedPlan | null, now: number, log: readonly NotifyLogEntry[]): PlannedAlarm[] {
  if (!plan) return [];
  const handled = log.filter((e) => e.src === "alarm" && e.key && e.ev !== "tray" && e.ev !== "due" && e.ev !== "shown");
  const keys = new Set(handled.map((h) => h.key));
  const groupAts = new Set(handled.map((h) => /^g:[^:]+:(\d+)$/.exec(h.key ?? "")?.[1]).filter(Boolean).map(Number));
  return plan.items.filter((i) => i.at > plan.savedAt && i.at <= now && !keys.has(i.key) && !groupAts.has(i.at));
}

/** Tekst dymka: „Gdy aplikacja była zamknięta, przyszły 3 powiadomienia” i do 4 tytułów. */
export function missedMessage(list: readonly PlannedAlarm[]): { title: string; description: string } {
  const n = list.length;
  const verb = pluralPl(n, ["przyszło", "przyszły", "przyszło"]);
  const noun = `${verb} ${n} ${pluralPl(n, ["powiadomienie", "powiadomienia", "powiadomień"])}`;
  const titles = list.slice(0, 4).map((i) => i.title);
  return {
    title: `Gdy aplikacja była zamknięta, ${noun}`,
    description: `${titles.join(" · ")}${n > 4 ? ` i ${n - 4} więcej — pełna lista w Ustawieniach, w historii powiadomień.` : ""}`,
  };
}
