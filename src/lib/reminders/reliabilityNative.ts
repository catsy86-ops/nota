import { registerPlugin } from "@capacitor/core";
import { LocalNotifications } from "@capacitor/local-notifications";
import type { ReliabilityStatus, ReliabilityTarget } from "./reliability";

/** Wtyczka z `android/app/src/main/java/pl/kaczy/notki/ReliabilityPlugin.java`. Moduł wczytywany tylko w powłoce. */
interface ReliabilityPlugin {
  status(): Promise<{ notifications: boolean; battery: boolean; manufacturer: string }>;
  open(options: { target: "notifications" | "battery" | "app" }): Promise<void>;
  alarmChannel(options: { id: string; name: string; description: string }): Promise<void>;
}

export const Reliability = registerPlugin<ReliabilityPlugin>("Reliability");

/**
 * Stan z telefonu. Bez wtyczki Java (starsze APK) zostaje to, co wie wtyczka powiadomień: zgoda i dokładne alarmy —
 * bez oszczędzania baterii i producenta, ale ostrzeżenie o dokładnych alarmach nie znika.
 */
export async function readReliability(): Promise<ReliabilityStatus> {
  const exact = LocalNotifications.checkExactNotificationSetting().then((r) => r.exact_alarm === "granted", () => true);
  try {
    const s = await Reliability.status();
    return { notifications: s.notifications, battery: s.battery, manufacturer: s.manufacturer, exact: await exact };
  } catch {
    const display = (await LocalNotifications.checkPermissions()).display === "granted";
    return { notifications: display, battery: null, manufacturer: "", exact: await exact };
  }
}

/** Otwiera ekran telefonu, na którym użytkownik naprawi dany punkt. */
export async function openReliability(target: ReliabilityTarget): Promise<void> {
  if (target === "exact") await LocalNotifications.changeExactNotificationSetting();
  else await Reliability.open({ target });
}
