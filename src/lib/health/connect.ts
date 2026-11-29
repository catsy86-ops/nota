import { localDayKey } from "@/lib/dayDone";
import { cleanHealth, type HealthDay } from "./model";

/**
 * C5.1: odczyt kroków i tętna z Health Connect (tylko APK). Wtyczka `@capgo/capacitor-health` ładuje się dynamicznie
 * dopiero tu — nie wchodzi do paczki startowej PWA. Prosimy wyłącznie o odczyt `steps` i `heartRate` (manifest aplikacji
 * ma tylko te dwa uprawnienia, resztę usuwa `tools:node="remove"`; pilnuje tego `androidManifest.test.ts`).
 */

const READ = ["steps", "heartRate"] as const;
export const HEALTH_WINDOW_DAYS = 7;

/** `unavailable` — brak Health Connect; `error` — wtyczka zgłosiła błąd (nie mylić z brakiem aplikacji). */
export type HealthAccess = "unavailable" | "denied" | "granted" | "error";

async function plugin() {
  return (await import("@capgo/capacitor-health")).Health;
}

/** Czy na tym telefonie jest Health Connect (na Androidzie 14+ wbudowany, wcześniej z Play). */
export async function healthAvailable(): Promise<boolean> {
  try { return (await (await plugin()).isAvailable()).available; } catch { return false; }
}

/** Stan zgód bez pytania użytkownika. */
export async function healthAccess(): Promise<HealthAccess> {
  try {
    const h = await plugin();
    if (!(await h.isAvailable()).available) return "unavailable";
    const s = await h.checkAuthorization({ read: [...READ] });
    return s.readAuthorized.includes("steps") || s.readAuthorized.includes("heartRate") ? "granted" : "denied";
  } catch { return "error"; }
}

/** Okno zgód Health Connect (tylko po stuknięciu użytkownika). `granted`, gdy dostaliśmy chociaż jeden z dwóch odczytów. */
export async function requestHealthAccess(): Promise<HealthAccess> {
  try {
    const h = await plugin();
    if (!(await h.isAvailable()).available) return "unavailable";
    const s = await h.requestAuthorization({ read: [...READ] });
    return s.readAuthorized.length > 0 ? "granted" : "denied";
  } catch { return "error"; }
}

/** Ekran zarządzania zgodami w Health Connect (cofanie dostępu). */
export async function openHealthSettings(): Promise<void> {
  try { await (await plugin()).openHealthConnectSettings(); } catch { /* brak Health Connect */ }
}

/** Kroki (suma) i tętno (średnia) za ostatnie `HEALTH_WINDOW_DAYS` dni, po dniu lokalnym; wynik przechodzi przez `cleanHealth`. */
export async function readHealthDays(now = new Date()): Promise<HealthDay[]> {
  const h = await plugin();
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (HEALTH_WINDOW_DAYS - 1)).toISOString();
  const end = now.toISOString();
  const byDay = new Map<string, HealthDay>();
  const put = (iso: string, patch: Partial<HealthDay>) => {
    const day = localDayKey(new Date(iso));
    byDay.set(day, { ...byDay.get(day), day, ...patch });
  };
  const [steps, hr] = await Promise.all([
    h.queryAggregated({ dataType: "steps", startDate: start, endDate: end, bucket: "day", aggregation: "sum" }).catch(() => null),
    h.queryAggregated({ dataType: "heartRate", startDate: start, endDate: end, bucket: "day", aggregation: "average" }).catch(() => null),
  ]);
  // Obie kwerendy padły (np. cofnięta zgoda): to błąd, nie „brak danych” — wywołujący nie zapisze pustego odczytu jako świeżego.
  if (steps === null && hr === null) throw new Error("Odczyt z Health Connect nie powiódł się");
  for (const s of steps?.samples ?? []) put(s.startDate, { steps: s.value });
  for (const s of hr?.samples ?? []) put(s.startDate, { avgHr: s.value });
  return cleanHealth({ days: [...byDay.values()] })?.days ?? [];
}
