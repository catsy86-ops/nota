import { toast } from "@/lib/notify";
import type { Note } from "@/lib/types/note";
import { planMerge } from "@/lib/mergeNotes";
import { isNoteTextEditOpen } from "@/hooks/useNotes";
import { toastWithUndo } from "@/lib/undoToast";
import { yjsStore } from "@/lib/yjsStore";
import { pushAction } from "@/lib/actionHistory";

/** Operacje magazynu notatek potrzebne do scalenia i jego cofnięcia. */
export interface MergeOps {
  updateNote: (id: string, patch: Partial<Note>) => void;
  bulkTrash: (ids: string[]) => void;
  bulkRestore: (ids: string[]) => void;
}

/**
 * Scalenie notatek (pierwsza zostaje, reszta do kosza) z „Cofnij” w dymku i w historii akcji (Ctrl+Z). Wspólne dla
 * zaznaczenia wielu notatek (`useBulkNoteOps`) i par „podobna treść” (A-1 planu końcowego). `true` — scalono.
 */
export function runMerge(chosen: readonly Note[], all: readonly Note[], ops: MergeOps): boolean {
  const res = planMerge(chosen, (id) => all.some((n) => n.parentId === id));
  if (!res.ok) { toast.info("Nie scalono", { description: res.reason }); return false; }
  const { targetId, patch, sourceIds } = res.plan;
  const target = chosen.find((n) => n.id === targetId);
  if (!target) return false;
  if (isNoteTextEditOpen(targetId)) {
    toast.info("Nie scalono", { description: "Zamknij edycję pierwszej notatki, zanim ją scalisz." });
    return false;
  }
  // Poprzednie wartości tylko dla pól, które scalenie zmienia (brak załączników i aliasów = pusta lista).
  const keys = Object.keys(patch) as (keyof typeof patch)[];
  const prev = Object.fromEntries(keys.map((k) => [k, k === "attachments" || k === "aliases" ? (target[k] ?? []) : target[k]])) as typeof patch;
  /** Stan pól scalenia w dokumencie — porównanie mówi, czy po scaleniu ktoś coś dopisał. */
  const state = () => { const n = yjsStore.projectNotes().find((x) => x.id === targetId); return n && JSON.stringify(keys.map((k) => n[k] ?? null)); };
  ops.updateNote(targetId, patch);
  const merged = state();
  ops.bulkTrash(sourceIds);
  const message = `Scalono ${chosen.length} notatek`;
  // „Cofnij” działa też długo po scaleniu (historia akcji): tekstu dopisanego w tym czasie nie może skasować.
  const undo = () => {
    if (state() === merged && !isNoteTextEditOpen(targetId)) ops.updateNote(targetId, prev);
    else toast.info("Notatki wróciły z kosza", { description: "Scalona notatka zostaje, bo od scalenia coś w niej zmieniono." });
    ops.bulkRestore(sourceIds);
  };
  toastWithUndo(message, undo, { icon: "🧩", rows: sourceIds, description: `Pozostałe ${sourceIds.length} są w koszu. Cofnij je przywraca.` });
  pushAction({ kind: "bulk", label: message, count: 1, noteIds: [], undo });
  return true;
}
