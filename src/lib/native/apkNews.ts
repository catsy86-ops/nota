import { APP_VERSION } from "@/content/changelog";
import { createPersistedStore } from "@/lib/persistedStore";
import { POWLOKA } from "@/lib/storage/names";
import { isPackagedApp, isStoreBuild } from "./platform";

/** Co aplikacja wie o wydaniach APK. Osobno od `apkUpdate.ts`, bo kropkę na „Więcej” rysuje kod startowy. */
interface ApkCheck {
  /** Ostatnie udane pytanie (ms). */
  at: number;
  /** Wersja, o której dymek już był. */
  told: string;
  /** Najnowsze znane wydanie; starsze zapisy go nie mają. */
  latest: string;
}

const text = (v: unknown, def: string) => (typeof v === "string" ? v : def);

export const apkStore = createPersistedStore<ApkCheck>(POWLOKA.apkUpdate, { at: 0, told: "", latest: "" }, {
  merge: (def, s) => {
    const v = s as Partial<ApkCheck> | null;
    return { at: typeof v?.at === "number" ? v.at : def.at, told: text(v?.told, def.told), latest: text(v?.latest, def.latest) };
  },
});

/** Czy `a` jest nowsza niż `b`: części oddzielone kropkami porównywane jak liczby (`2026.12.28.1` > `2026.12.28`). */
export function isNewer(a: string, b: string): boolean {
  const x = a.split(".").map(Number), y = b.split(".").map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] ?? 0) - (y[i] ?? 0);
    if (d !== 0) return d > 0;
  }
  return false;
}

/** Numer wydania nowszego niż zainstalowane albo `null` (w wersji ze sklepu zawsze). Po instalacji znika sam, bo porównuje z wersją aplikacji. */
export function useNewApk(): string | null {
  const { latest } = apkStore.use();
  return isPackagedApp() && !isStoreBuild() && latest && isNewer(latest, APP_VERSION) ? latest : null;
}
