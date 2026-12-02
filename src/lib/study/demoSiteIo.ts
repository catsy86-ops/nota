import { buildDemoPackage, DEMO_SITE_ID, DEMO_SITE_NAME } from "./demoSite";
import { yStudy } from "./data";
import { getSitePoints, removeRoom } from "./pointsStore";
import { applySitePackage } from "./sitePackageIo";

/**
 * P0.1 Wczytanie i usunięcie przykładowej budowy (`demoSite.ts`). Wczytanie idzie drogą paczki `.budowa`
 * z celem o stałym id, więc drugie wczytanie scala się z tym, co już jest (bez duplikatów wpisów).
 */
export async function showDemoSite(now: number = Date.now()): Promise<void> {
  const exists = !!yStudy.get().sites[DEMO_SITE_ID];
  await applySitePackage(buildDemoPackage(now), { id: DEMO_SITE_ID, name: DEMO_SITE_NAME, exists });
}

/** Usuwa przykładową budowę z kartą, listami, wpisami i punktami. Zwraca liczbę usuniętych wpisów. */
export function removeDemoSite(): number {
  for (const room of getSitePoints(DEMO_SITE_ID).rooms) removeRoom(DEMO_SITE_ID, room.id);
  return yStudy.removeSite(DEMO_SITE_ID);
}
