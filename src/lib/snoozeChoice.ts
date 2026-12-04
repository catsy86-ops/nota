/**
 * C5 planu powiadomień: na ile odkłada przycisk „Odłóż” w powiadomieniu (strona, Web Push, alarmy telefonu).
 * Lekki moduł bez zależności — czyta go `push/prefs.ts`, który jest w paczce startowej.
 */
export type SnoozeKind = "in10" | "inHour" | "evening" | "tomorrow9";

export const SNOOZE_KINDS: readonly SnoozeKind[] = ["in10", "inHour", "evening", "tomorrow9"];

/** Napis na przycisku powiadomienia. Krótki — Android ucina dłuższe. */
export const SNOOZE_BUTTON_LABEL: Record<SnoozeKind, string> = {
  in10: "Odłóż 10 min",
  inHour: "Odłóż 1 h",
  evening: "Odłóż do 18:00",
  tomorrow9: "Odłóż do jutra 9:00",
};

/** Nazwa w Ustawieniach. */
export const SNOOZE_CHOICE_LABEL: Record<SnoozeKind, string> = {
  in10: "10 minut",
  inHour: "1 godzina",
  evening: "Wieczorem (18:00)",
  tomorrow9: "Jutro rano (9:00)",
};

export const cleanSnoozeKind = (raw: unknown): SnoozeKind | undefined =>
  typeof raw === "string" && (SNOOZE_KINDS as readonly string[]).includes(raw) ? (raw as SnoozeKind) : undefined;
