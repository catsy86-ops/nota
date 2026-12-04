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

export async function readReliability(): Promise<ReliabilityStatus> {
  const [s, exact] = await Promise.all([
    Reliability.status(),
    LocalNotifications.checkExactNotificationSetting().then((r) => r.exact_alarm === "granted", () => true),
  ]);
  return { notifications: s.notifications, battery: s.battery, manufacturer: s.manufacturer, exact };
}

/** Otwiera ekran telefonu, na którym użytkownik naprawi dany punkt. */
export async function openReliability(target: ReliabilityTarget): Promise<void> {
  if (target === "exact") await LocalNotifications.changeExactNotificationSetting();
  else await Reliability.open({ target });
}
