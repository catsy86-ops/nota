import { getNotificationPermission } from "@/lib/notificationPermission";
import { isNativeShell } from "@/lib/native/platform";
import { pushSupport } from "@/lib/push/client";
import { pushPrefs } from "@/lib/push/prefs";
import { nativeAlarmPrefs } from "@/lib/reminders/sink";

/**
 * Kiedy przypomnienie naprawdę się odezwie na tym urządzeniu (krok 4.3). `always` — także przy zamkniętej aplikacji
 * (alarmy telefonu w APK albo Web Push); reszta wymaga otwartej aplikacji.
 */
export type NotificationReach = "always" | "apk-off" | "ios" | "blocked" | "open";

export const REACH_TEXT: Record<NotificationReach, string> = {
  always: "Powiadomienie przyjdzie także przy zamkniętej aplikacji.",
  "apk-off": "Alarmy telefonu są wyłączone, więc powiadomienie przyjdzie tylko przy otwartej aplikacji.",
  ios: "W Safari powiadomienia nie działają. Dodaj NOTKI do ekranu początkowego albo zapisz termin w kalendarzu telefonu.",
  blocked: "Powiadomienia są zablokowane. Termin zobaczysz tylko w otwartej aplikacji.",
  open: "Powiadomienie przyjdzie tylko przy otwartej aplikacji.",
};

export function notificationReach(): NotificationReach {
  if (isNativeShell()) return nativeAlarmPrefs.get().enabled ? "always" : "apk-off";
  if (pushSupport() === "ios-browser") return "ios";
  const permission = getNotificationPermission();
  if (permission === "denied" || permission === "unsupported") return "blocked";
  return pushPrefs.get().enabled && permission === "granted" ? "always" : "open";
}
