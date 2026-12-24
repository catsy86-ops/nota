import type { Folder } from "@/lib/types/note";

/**
 * Foldery najwyższego poziomu do list. Także osierocone: gdy jeden telefon usunie folder, a drugi w tym czasie bez łączności
 * doda w nim podfolder, w danych zostaje `parentId` wskazujące na nic. Bez tego podfolder i jego notatki znikały z drzewa.
 */
export function rootFolders<T extends Pick<Folder, "id" | "parentId">>(folders: readonly T[]): T[] {
  const ids = new Set(folders.map((f) => f.id));
  return folders.filter((f) => !f.parentId || !ids.has(f.parentId));
}
