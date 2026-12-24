import { yjsStore } from "@/lib/yjsStore";
import { versionsStore } from "@/lib/versionsStore";
import { imageStore } from "@/lib/imageStore";
import { readSeenPrivate } from "@/lib/private/traces";
import { safeFileName } from "@/lib/exportZip";
import type { Folder } from "@/lib/types/note";
import type { FolderSyncStore } from "./run";

/** Folder po nazwach katalogów od korzenia; brakujące poziomy powstają. Nazwy porównane po `safeFileName`, bez wielkości liter. */
function ensureFolder(names: string[]): string | null {
  let parentId: string | null = null;
  for (const name of names) {
    const key = name.toLowerCase();
    const found: Folder | undefined = yjsStore.projectFolders().find((f) => (f.parentId ?? null) === parentId && safeFileName(f.name, "Folder").toLowerCase() === key);
    if (found) { parentId = found.id; continue; }
    const now = Date.now();
    const folder: Folder = { id: crypto.randomUUID(), name, color: "default", emoji: null, parentId, order: 0, createdAt: now, updatedAt: now };
    yjsStore.upsertFolder(folder);
    parentId = folder.id;
  }
  return parentId;
}

/** Synchronizacja folderu przez te same zapisy co edycja w aplikacji — zmiany z dysku idą do innych urządzeń jak zwykłe. */
export const yjsFolderSyncStore: FolderSyncStore = {
  notes: () => yjsStore.projectNotes(),
  folders: () => yjsStore.projectFolders(),
  propDefs: () => yjsStore.projectPropDefs(),
  patch: (id, updates) => {
    // Przed nadpisaniem treści z dysku poprzednia treść trafia do historii (jak przy każdej większej zmianie).
    const before = yjsStore.projectNotes().find((n) => n.id === id);
    if (before && !before.locked && updates.content !== undefined && updates.content !== before.content) versionsStore.add(id, before.title, before.content);
    yjsStore.patchNote(id, updates);
  },
  create: (note) => yjsStore.upsertNote(note),
  trash: (id) => yjsStore.patchNotes([id], { trashed: true, trashedAt: Date.now(), pinned: false, archived: false }),
  ensureFolder,
  saveVersion: (id, title, content) => versionsStore.add(id, title, content),
  privateIds: readSeenPrivate,
  isEditing: (id) => yjsStore.isTextEditOpen(id),
  // F-1: bajty obrazu do `_zalaczniki/` (tylko odczyt magazynu).
  hasImage: async (hash) => (await imageStore.get(hash)) !== undefined,
  putImage: (blob) => imageStore.putBlob(blob),
  image: async (hash) => {
    const rec = await imageStore.get(hash);
    return rec ? new Blob([rec.bytes], { type: rec.type }) : undefined;
  },
};
