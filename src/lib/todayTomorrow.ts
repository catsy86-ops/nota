import { dayShifts, isWorkType, type DayEntry, type ShiftType } from "@/lib/shifts/model";
import { dayShiftNotes } from "@/lib/shifts/eveningNudge";
import { pluralPl } from "@/lib/plural";

/**
 * Dziś 2.2: wieczorem podgląd jutra na karcie zmiany — „Jutro: R 06:00–14:00 · 2 terminy”.
 * Podgląd jest też od razu po dzisiejszej zmianie. Bez niej godzina startu to godzina wieczornego przypomnienia o Grafiku (`readEveningNudgeTime`), a bez niego 18:00.
 */
const TOMORROW_DEFAULT_FROM = "18:00";

/** Czy już pora na podgląd jutra (od `from`, „HH:mm”, do północy). */
export function isTomorrowPreviewTime(now: Date, from: string | null): boolean {
  const [h, m] = (from ?? TOMORROW_DEFAULT_FROM).split(":").map(Number);
  return now.getHours() * 60 + now.getMinutes() >= h * 60 + m;
}

/** Terminy na dzień zaczynający się o `dayStart` (bez kosza). Seria liczy się po swoim najbliższym terminie. */
export function countRemindersOn(notes: readonly { reminder: number | null; trashed?: boolean }[], dayStart: Date): number {
  const start = new Date(dayStart); start.setHours(0, 0, 0, 0);
  const end = new Date(start); end.setDate(end.getDate() + 1);
  return notes.filter((n) => !n.trashed && n.reminder !== null && n.reminder >= start.getTime() && n.reminder < end.getTime()).length;
}

/** Tekst wiersza. Zmiana (albo dwie): skrót z godzinami albo nazwa nieobecności, z notatką dnia (np. adres); bez wpisu w Grafiku — „wolne”. */
export function tomorrowLine(entry: DayEntry | undefined, types: readonly ShiftType[], terms: number, second?: DayEntry): string {
  const day = dayShifts({ days: entry ? { d: entry } : {}, second: second && { d: second } }, new Map(types.map((t) => [t.id, t])), "d");
  const parts = [day.map(({ type: t }) => (!isWorkType(t) ? t.name : `${t.short} ${t.start}–${t.end}`)).join(" i ") || "wolne"];
  const note = dayShiftNotes(day) || entry?.note?.trim();
  if (note) parts.push(note);
  if (terms > 0) parts.push(`${terms} ${pluralPl(terms, ["termin", "terminy", "terminów"])}`);
  return `Jutro: ${parts.join(" · ")}`;
}
