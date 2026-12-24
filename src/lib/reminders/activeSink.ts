import { isNativeShell } from "@/lib/native/platform";
import { uploadSchedule } from "@/lib/push/client";
import { pushPrefs } from "@/lib/push/prefs";
import { loadNativeSink, nativeAlarmPrefs, type ReminderSink } from "./sink";

/**
 * Osobno od `sink.ts`: klient Web Push wchodzi do leniwej paczki `PushScheduleSync`, nie do startowej. Import jest
 * statyczny, żeby wysyłka przy chowaniu aplikacji (`keepalive`) nie czekała na pobranie kodu.
 */
const webpushSink: ReminderSink = {
  id: "webpush",
  available: async () => pushPrefs.get().enabled,
  replace: (items, keepalive = false) => uploadSchedule([...items], keepalive),
  clear: async () => undefined, // wyłączenie robi `disablePush` (wypisuje subskrypcję na serwerze)
};

/** Ujście dla tego urządzenia albo `null`, gdy przypomnienia przy zamkniętej aplikacji są wyłączone. */
export async function activeSink(): Promise<ReminderSink | null> {
  if (isNativeShell()) return nativeAlarmPrefs.get().enabled ? (await loadNativeSink()).nativeSink : null;
  return pushPrefs.get().enabled ? webpushSink : null;
}
