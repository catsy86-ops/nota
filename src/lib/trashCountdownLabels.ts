/**
 * Centralised formatting for the "trash auto-delete countdown" badge.
 *
 * Adding a new language = add an entry to LABELS below. The shape mirrors
 * Intl.PluralRules categories ("zero", "one", "few", "many", "other") so the
 * formatter can pick the correct variant per locale without changing call sites.
 */

import { pluralRules } from "@/lib/locale";

export type TrashCountdownLocale = "pl" | "en";

type PluralForms = Partial<Record<Intl.LDMLPluralRule, string>> & { other: string };

interface LocaleLabels {
  /** Used when days === 0 (delete happens today). */
  today: string;
  /** Used when days === 1 (delete happens tomorrow). */
  tomorrow: string;
  /**
   * Used when days >= 2. Use `{days}` as the placeholder.
   * Provide the plural forms required by the locale.
   */
  inDays: PluralForms;
}

const LABELS: Record<TrashCountdownLocale, LocaleLabels> = {
  pl: {
    today: "Usunięcie dzisiaj",
    tomorrow: "Zostanie usunięta jutro",
    inDays: {
      few: "Usunięcie za {days} dni",
      many: "Usunięcie za {days} dni",
      other: "Usunięcie za {days} dni",
    },
  },
  en: {
    today: "Deletes today",
    tomorrow: "Deletes tomorrow",
    inDays: {
      one: "Deletes in {days} day",
      other: "Deletes in {days} days",
    },
  },
};

/** Tekst plakietki na kaflu: pełny opis nie mieści się w dwóch kolumnach telefonu. */
export const trashCountdownShort = (days: number): string => (days <= 0 ? "dzisiaj" : days === 1 ? "jutro" : `${days} dni`);

/**
 * Format the countdown badge label for the given number of days.
 * Single source of truth for the badge text — extend LABELS to add a language.
 */
export function formatTrashCountdownLabel(days: number, locale: TrashCountdownLocale = "pl"): string {
  const labels = LABELS[locale] ?? LABELS.pl;
  if (days <= 0) return labels.today;
  if (days === 1) return labels.tomorrow;

  const category = pluralRules(undefined, locale).select(days) as Intl.LDMLPluralRule;
  const template = labels.inDays[category] ?? labels.inDays.other;
  return template.replace("{days}", String(days));
}
