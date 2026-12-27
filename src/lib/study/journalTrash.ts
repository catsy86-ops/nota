import { useMemo, useSyncExternalStore } from "react";
import { imageStore } from "@/lib/imageStore";
import { yjsStore } from "@/lib/yjsStore";
import { studyReady, yStudy } from "./data";
import type { JournalEntry } from "./journalEntry";
import { entryFileRefs } from "./journalRefs";
import { createYJournalTrash, visibleTrash, type TrashedEntry } from "./yJournalTrash";

/** Kosz wpisów z budowy (`yJournalTrash.ts`): akcje i lista dla widoków. Ładuje się z Pracą, nie przy starcie. */
const yTrash = createYJournalTrash(yjsStore.doc, yStudy);

/** Dopisek pod „Usunięto wpis”: gdzie szukać wpisu, gdy dymek z „Cofnij” już zniknie. */
export const TRASHED_HINT = "Przywrócisz go przez 30 dni: Narzędzia → Kosz wpisów.";

export function useJournalTrash(now: number): TrashedEntry[] {
  const items = useSyncExternalStore(yTrash.subscribe, yTrash.get);
  return useMemo(() => visibleTrash(items, now), [items, now]);
}

/** Usunięcie wpisu przez użytkownika: wpis idzie do kosza. `null` = nie ma takiego wpisu. */
export function trashJournalEntry(id: string, now: number = Date.now()): JournalEntry | null {
  const removed = yTrash.move(id, now);
  // Starsza wersja aplikacji na tym urządzeniu nie zna kosza: świeża karencja daje jej plikom jeszcze 7 dni.
  if (removed) void imageStore.touch(entryFileRefs(removed));
  return removed;
}

export const restoreTrashedEntry = (id: string): boolean => yTrash.restore(id);

/** „Cofnij” po usunięciu. Gdy kosz opróżniono w międzyczasie na drugim urządzeniu, wpis wraca z pamięci dymku. */
export function undoTrashEntry(removed: JournalEntry): void {
  if (!yTrash.restore(removed.id)) yStudy.restoreEntry(removed);
}

/** Usuwa wpisy z kosza na dobre; ich zdjęcia sprząta potem zwykłe odśmiecanie. Zwraca liczbę usuniętych. */
export async function deleteTrashedEntries(ids: readonly string[]): Promise<number> {
  const gone = yTrash.remove(ids);
  await imageStore.touch([...new Set(gone.flatMap(entryFileRefs))]);
  return gone.length;
}

/** Automatyczne sprzątanie po 30 dniach. Woła je odśmiecanie po starcie, po sprawdzeniu zegara (`clockGuard.ts`). */
export async function purgeJournalTrash(now: number): Promise<number> {
  await studyReady();
  if (!yjsStore.loadedFromDisk()) return 0;
  const ids = yTrash.expiredIds(now);
  return ids.length ? deleteTrashedEntries(ids) : 0;
}
