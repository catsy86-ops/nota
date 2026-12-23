import { createPersistedStore } from "@/lib/persistedStore";
import { DZIEN } from "@/lib/storage/names";

/**
 * Karty na Dziś (D-2, plan Dziś 4.1; DZ5: wszystkie i ich kolejność). Zapis tylko na tym urządzeniu: telefon na budowie
 * i komputer w domu mogą mieć inne karty, więc nie idą przez synchronizację.
 */
export const TODAY_CARD_KEYS = [
  "shift", "timeline", "due", "lists", "workDue", "site", "invoiceDue", "receivables", "study", "brainTraining", "weeklyReview",
] as const;
/** Karty, które można ustawiać w kolejności. */
export type TodayCardKey = (typeof TODAY_CARD_KEYS)[number];

export const TODAY_CARD_LABELS: Record<TodayCardKey | "personal", string> = {
  shift: "Zmiana i notatka dnia",
  timeline: "Oś dnia",
  due: "Zaległe i dzisiejsze terminy",
  lists: "Listy na dziś",
  workDue: "Terminy z Pracy",
  site: "Dzisiejsza budowa",
  invoiceDue: "Do wystawienia",
  receivables: "Należności",
  study: "Powtórki na dziś",
  brainTraining: "Trening mózgu",
  weeklyReview: "Przegląd tygodnia",
  personal: "Skrzynka, Ćwiczenia i raty",
};

/** `personal` stoi w stałym miejscu (na szerokim ekranie w prawej kolumnie), więc nie ma jej w `order`. */
export type TodayCards = Record<TodayCardKey | "personal", boolean> & { order: TodayCardKey[] };

export const TODAY_CARDS_DEFAULTS: TodayCards = {
  shift: true, timeline: true, due: true, lists: true, workDue: true, site: true, invoiceDue: true, receivables: true,
  study: true, brainTraining: true, weeklyReview: true, personal: true,
  order: [...TODAY_CARD_KEYS],
};

/** Zapisana kolejność bez obcych i powtórzonych kluczy; karty, których w niej nie ma (nowe w aplikacji), idą na koniec. */
function cleanOrder(raw: unknown): TodayCardKey[] {
  const known = Array.isArray(raw) ? raw.filter((k): k is TodayCardKey => TODAY_CARD_KEYS.includes(k as TodayCardKey)) : [];
  return [...new Set([...known, ...TODAY_CARD_KEYS])];
}

export const todayCardsStore = createPersistedStore<TodayCards>(DZIEN.todayCards, TODAY_CARDS_DEFAULTS, {
  merge: (defaults, stored) => {
    if (!stored || typeof stored !== "object") return defaults;
    const out: TodayCards = { ...defaults, order: cleanOrder(stored.order) };
    for (const key of [...TODAY_CARD_KEYS, "personal"] as const) {
      const value = stored[key];
      if (typeof value === "boolean") out[key] = value;
    }
    return out;
  },
});

export const useTodayCards = () => todayCardsStore.use();

export function setTodayCard(key: TodayCardKey | "personal", on: boolean): void {
  todayCardsStore.set({ ...todayCardsStore.get(), [key]: on });
}

/** Przesuwa kartę o jedno miejsce; na krańcach nic nie robi. */
export function moveTodayCard(key: TodayCardKey, dir: -1 | 1): void {
  const cur = todayCardsStore.get();
  const from = cur.order.indexOf(key);
  const to = from + dir;
  if (from < 0 || to < 0 || to >= cur.order.length) return;
  const order = [...cur.order];
  [order[from], order[to]] = [order[to], order[from]];
  todayCardsStore.set({ ...cur, order });
}
