import { localDayKey } from "@/lib/dayDone";
import { addDaysToKey } from "@/lib/week";

/** Najdalej wstecz, jak daleko da się wpisać zapomniany posiłek albo trening (B2.11 planu końcowego). */
export const ENTRY_DAYS_BACK = 60;

/** „wczoraj”, „na 12.12” — do komunikatu po zapisie; `undefined` (dziś) — pusto. */
export function entryDayPhrase(day: string | undefined, today = localDayKey()): string {
  if (!day || day === today) return "";
  if (day === addDaysToKey(today, -1)) return " do wczoraj";
  const [, m, d] = day.split("-");
  return ` na ${Number(d)}.${m}`;
}

