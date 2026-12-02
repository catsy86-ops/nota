import { pluralPl } from "@/lib/plural";
import type { JournalEntry } from "./journalEntry";
import { isRunning, runEndsAt } from "./pressureTest";
import type { Shortage } from "./shortages";

/**
 * P1.2 Pasek dnia pod główną akcją Budowy: od kiedy jesteś na budowie, ile dziś zdjęć i wpisów, najbliższy termin
 * (próba w toku, dostawa). Czysta funkcja — widok podaje wpisy tej budowy z dziś, rekord wejścia i braki.
 */

export interface DayStripInput {
  now: number;
  /** Wejście i wyjście z budowy dziś. */
  record?: { at?: number; leftAt?: number };
  /** Wpisy tej budowy z dziś. */
  today: readonly JournalEntry[];
  /** Wpisy tej budowy (próba w toku może być ze wczoraj). */
  all: readonly JournalEntry[];
  shortages: readonly Shortage[];
}

const hm = (t: number) => { const d = new Date(t); return `${d.getHours()}:${String(d.getMinutes()).padStart(2, "0")}`; };
const DAY = 24 * 60 * 60 * 1000;
const startOfDay = (t: number) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };

function dayWord(due: number, now: number): string {
  const diff = Math.round((startOfDay(due) - startOfDay(now)) / DAY);
  if (diff === 0) return "dziś";
  if (diff === 1) return "jutro";
  const d = new Date(due);
  return `${d.getDate()}.${String(d.getMonth() + 1).padStart(2, "0")}`;
}

/** Części paska w kolejności wyświetlania; puste części pominięte. */
export function dayStrip(s: DayStripInput): string[] {
  const parts: string[] = [];
  if (s.record?.at !== undefined) parts.push(s.record.leftAt !== undefined ? `Na budowie ${hm(s.record.at)}–${hm(s.record.leftAt)}` : `Na budowie od ${hm(s.record.at)}`);
  const photos = s.today.reduce((n, e) => n + e.images.length, 0);
  if (photos > 0 || s.today.length > 0) {
    parts.push(`Dziś: ${photos} ${pluralPl(photos, ["zdjęcie", "zdjęcia", "zdjęć"])}, ${s.today.length} ${pluralPl(s.today.length, ["wpis", "wpisy", "wpisów"])}`);
  }
  const test = s.all.map((e) => e.test).find((t) => t && isRunning(t));
  const ends = test ? runEndsAt(test) : null;
  if (test) parts.push(ends !== null && ends > s.now ? `Próba do ${hm(ends)}` : "Próba: odczytaj wynik");
  // Najwcześniejsza zamówiona dostawa — spóźniona też (jest najpilniejsza), z dniem, w którym miała być.
  const delivery = s.shortages
    .filter((x) => x.status === "ordered" && x.due !== undefined)
    .sort((a, b) => a.due! - b.due!)[0];
  if (delivery) {
    const late = startOfDay(delivery.due!) < startOfDay(s.now);
    parts.push(late ? `Dostawa spóźniona (miała być ${dayWord(delivery.due!, s.now)}): ${delivery.text}` : `Dostawa ${dayWord(delivery.due!, s.now)}: ${delivery.text}`);
  }
  return parts;
}
