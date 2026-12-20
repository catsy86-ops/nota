import { dayKey } from "@/lib/dayKey";
import type { ChecklistItem } from "@/lib/types/note";
import { DZIEN } from "@/lib/storage/names";

const STORAGE_KEY = DZIEN.dayDone;

/** Zadania z notatek w widoku „Dziś”: komplet odhaczony (i jest co odhaczać). */
export function allTodayTasksDone(notes: { checklist?: ChecklistItem[] }[]): boolean {
  let total = 0;
  for (const n of notes) {
    for (const item of n.checklist ?? []) {
      total++;
      if (!item.checked) return false;
    }
  }
  return total > 0;
}

export function localDayKey(d = new Date()): string {
  return dayKey(d);
}

/** Nagroda raz na dzień: czy ostatnio nagrodzony dzień jest inny niż dziś. */
export function shouldRewardDay(lastRewardedKey: string | null, todayKey: string): boolean {
  return lastRewardedKey !== todayKey;
}

export function readLastRewardedDay(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

export function markDayRewarded(key = localDayKey()) {
  try {
    localStorage.setItem(STORAGE_KEY, key);
  } catch {
    /* ignore quota */
  }
}
