import { yjsStore } from "@/lib/yjsStore";
import { buildDemoPackage, DEMO_SITE_ID, DEMO_SITE_NAME } from "./demoSite";
import { yStudy } from "./data";
import { cutSite, restoreCut, type SiteCut } from "./siteRemoval";
import { applySitePackage } from "./sitePackageIo";

/**
 * P0.1 Wczytanie i usunięcie przykładowej budowy (`demoSite.ts`). Wczytanie idzie drogą paczki `.budowa`
 * z celem o stałym id, więc drugie wczytanie scala się z tym, co już jest (bez duplikatów wpisów).
 */
export async function showDemoSite(now: number = Date.now()): Promise<void> {
  const exists = !!yStudy.get().sites[DEMO_SITE_ID];
  await applySitePackage(buildDemoPackage(now), { id: DEMO_SITE_ID, name: DEMO_SITE_NAME, exists });
}

/**
 * Usuwa przykładową budowę ze wszystkim, co do niej należy (karta, listy, wpisy, punkty, rozliczenie, zlecenie,
 * rejestr wejść), jednym zapisem. Zwraca zrzut dla „Cofnij” — przywraca też zmiany, które użytkownik zrobił w przykładzie.
 */
export function removeDemoSite(): SiteCut {
  return cutSite(yjsStore.doc, yStudy, DEMO_SITE_ID);
}

export function restoreDemoSite(cut: SiteCut): void {
  restoreCut(yjsStore.doc, yStudy, cut);
}
