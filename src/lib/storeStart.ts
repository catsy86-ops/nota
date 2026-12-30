import { applyPurpose } from "@/lib/purpose";
import { POWLOKA } from "@/lib/storage/names";
import { hasStored } from "@/lib/storage/keys";
import { isStoreBuild } from "@/lib/native/platform";

/** Ślady wcześniejszego używania: zamknięty samouczek albo własny wybór działów, paska lub działu startowego. */
const USED_KEYS = [POWLOKA.tourSeen, POWLOKA.hiddenViews, POWLOKA.bottomSlot, POWLOKA.startView];

/**
 * Wersja z Google Play zaczyna od Pracy (`monety.md`, część A): nowa instalacja dostaje układ odpowiedzi „Praca na budowie”,
 * zanim router przeczyta adres. Aktualizacja starszego APK wersją ze sklepu niczego nie chowa, bo ślady już są.
 */
export function applyStoreStart(): void {
  if (!isStoreBuild()) return;
  try {
    if (USED_KEYS.some(hasStored)) return;
  } catch {
    return;
  }
  applyPurpose("work");
}
