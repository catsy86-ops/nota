import { dateTimeWdMon } from "@/lib/dateFormat";
import type { Note } from "@/lib/types/note";
import { eveningTime, snoozeTimes } from "@/lib/reminderAgenda";
import { doneTarget, endOfDay, seriesDay, snoozeTarget } from "@/lib/reminderRepeat";
import { REMINDER_FIELDS } from "@/lib/reminderSpec";

/**
 * Akcje na terminie („Gotowe”, „Jutro”, „+1 h”) bez otwierania notatki. Wspólne dla kafla
 * (`NoteCardBody`), listy „Dziś” i Kalendarza, żeby każde miejsce zapisywało to samo.
 * Funkcje tylko liczą zmianę; zapis, cofnięcie i komunikat robi `ReminderQuickActions`.
 */

/** Wszystkie pola przypomnienia — migawka do cofnięcia musi objąć każde, które akcja może zmienić lub wyczyścić. */
export type ReminderFields = Pick<Note, (typeof REMINDER_FIELDS)[number]>;

import type { SnoozeKind } from "@/lib/snoozeChoice";

export type { SnoozeKind };

interface ReminderUpdate {
  patch: Partial<ReminderFields>;
  /** Komunikat z cofnięciem (`toastWithUndo`). */
  message: string;
}

/** Stan sprzed akcji — do cofnięcia. */
export function reminderFields(note: Note): ReminderFields {
  // Jawne `undefined` też trafia do migawki: przy cofnięciu czyści pole, które akcja dodała (`mergeSpec`).
  const out: Record<string, unknown> = {};
  for (const f of REMINDER_FIELDS) out[f] = note[f];
  return out as ReminderFields;
}

/**
 * „Gotowe”: w serii przechodzi do następnego wystąpienia, koniec serii albo zwykły termin zdejmuje przypomnienie.
 */
export function doneReminderUpdate(note: Note, now: number): ReminderUpdate {
  const next = doneTarget(note, now);
  if (next === null) return { patch: { reminder: null }, message: "Przypomnienie odhaczone" };
  return {
    patch: { reminder: next, reminderDay: seriesDay(note), reminderBase: undefined },
    message: "Wystąpienie odhaczone — następne w serii",
  };
}

/**
 * „Jutro 9:00” albo „Za godzinę”: odkłada jedno wystąpienie serii (`snoozeTarget`), nie całą serię.
 * `reminderDay` zostaje jawnie — bez tego zapis wyprowadziłby dzień serii z nowej godziny.
 */
/** Chwila odłożenia danego rodzaju; „wieczorem” po 17:30 — jutro 9:00. */
export function snoozeAt(kind: SnoozeKind, now: number): number {
  const times = snoozeTimes(now);
  return kind === "in10" ? now + 10 * 60_000 : kind === "inHour" ? times.inHour : kind === "evening" ? (eveningTime(now) ?? times.tomorrow9) : times.tomorrow9;
}

/**
 * Chwila odłożenia z przycisku powiadomienia (C5). Napis „Odłóż do 18:00” jest wklejany do powiadomienia z góry
 * (alarm telefonu, worker), więc „wieczorem” znaczy tu zawsze najbliższą 18:00 — dziś albo jutro — a nie
 * zastępstwo z menu w aplikacji (`snoozeAt`: po 17:30 jutro 9:00).
 */
export function notificationSnoozeAt(kind: SnoozeKind, now: number): number {
  if (kind !== "evening") return snoozeAt(kind, now);
  const d = new Date(now);
  d.setHours(18, 0, 0, 0);
  if (d.getTime() <= now) d.setDate(d.getDate() + 1);
  return d.getTime();
}

export function snoozeReminderUpdate(note: Note, kind: SnoozeKind, now: number): ReminderUpdate {
  const at = snoozeAt(kind, now);
  const snz = snoozeTarget(note, at, now);
  return {
    patch: { reminder: snz.reminder, reminderDay: note.reminderDay, reminderBase: snz.reminderBase },
    message: SNOOZE_MESSAGE[kind],
  };
}

/**
 * „Wszystkie na jutro” (DZ4): zaległe terminy na jutro 9:00, każdy tą samą regułą co „Jutro” przy wierszu
 * (seria przesuwa tylko jedno wystąpienie). `prev` to migawki do jednego wspólnego „Cofnij”.
 */
export function rescheduleOverdue(notes: readonly Note[], now: number): { id: string; patch: Partial<ReminderFields>; prev: ReminderFields }[] {
  return notes
    .filter((n) => n.reminder !== null && n.reminder <= now)
    .map((n) => ({ id: n.id, patch: snoozeReminderUpdate(n, "tomorrow9", now).patch, prev: reminderFields(n) }));
}

/** Pozycje menu „Odłóż” poza przyciskami w rzędzie (2.1): nazwa i chwila odłożenia. */
const SNOOZE_MENU: { kind: SnoozeKind; label: string }[] = [
  { kind: "in10", label: "Za 10 minut" },
  { kind: "evening", label: "Wieczorem (18:00)" },
];

/** Pozycje menu dostępne teraz: „Wieczorem” znika po 17:30 (`eveningTime`). */
export function snoozeMenuAt(now: number): { kind: SnoozeKind; label: string }[] {
  return SNOOZE_MENU.filter((o) => o.kind !== "evening" || eveningTime(now) !== null);
}

const SNOOZE_MESSAGE: Record<SnoozeKind, string> = {
  in10: "Przesunięto o 10 minut",
  inHour: "Przesunięto o godzinę",
  evening: "Przesunięto na wieczór, 18:00",
  tomorrow9: "Przesunięto na jutro, 9:00",
};

/**
 * „Zakończ serię” (2.4): koniec serii na bieżącym wystąpieniu. Termin zostaje do „Gotowe”, po którym
 * seria nie ma następnego wystąpienia, więc notatka nie ma już terminu. Cofnięcie w toaście.
 */
export function endSeriesUpdate(note: Note): ReminderUpdate | null {
  if (note.reminder === null || !note.reminderRepeat || note.reminderRepeat === "none") return null;
  return {
    patch: { reminderRepeatUntil: endOfDay(new Date(note.reminder)) },
    message: "Seria zakończona na tym wystąpieniu",
  };
}

/**
 * „Odłóż do…” (2.2): jedno wystąpienie na wybraną chwilę (np. z parsera „piątek 8:00”).
 * Ten sam zapis co przy „Jutro”, czyli `snoozeTarget` — seria nie przesuwa się w całości.
 */
export function snoozeToUpdate(note: Note, at: number, now: number): ReminderUpdate {
  const snz = snoozeTarget(note, at, now);
  return {
    patch: { reminder: snz.reminder, reminderDay: note.reminderDay, reminderBase: snz.reminderBase },
    message: `Odłożono do ${dateTimeWdMon(new Date(at))}`,
  };
}
