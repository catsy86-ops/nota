import { jsonKey, readKey, removeKey, writeKey } from "@/lib/storage/keys";
import { CWICZENIA } from "@/lib/storage/names";
import { cleanHealth, EMPTY_HEALTH, mergeDays, type HealthDay, type HealthState } from "./model";

/** Klucz `sensitive`: poza kopią JSON, Yjs i raportem diagnostycznym. */
const KEY = jsonKey<HealthState>(CWICZENIA.health, cleanHealth, EMPTY_HEALTH, { sensitive: true });

export const getHealth = (): HealthState => readKey(KEY);

/** Dopisuje odczyty z telefonu (nowsze nadpisują dzień po dniu) i zapisuje czas odczytu. */
export function saveHealthDays(days: readonly HealthDay[], now = Date.now()): HealthState {
  const prev = getHealth();
  const next: HealthState = { days: mergeDays(prev.days, days), syncedAt: now };
  writeKey(KEY, next);
  return next;
}

/** „Zapomnij dane zdrowotne” — kasuje wszystko z tego urządzenia. */
export const clearHealth = (): void => removeKey(KEY);
