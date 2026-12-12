import { useMemo } from "react";
import { useNotesContext } from "@/hooks/NotesProvider";
import type { Note } from "@/lib/types/note";
import { embeddable } from "@/lib/ai/passages";

/**
 * Faza 9: notatki, które wolno pokazać jako wynik znaczeniowy (jawne, poza koszem), po id — wspólne dla „Podobnych
 * notatek” i podpowiedzi w Skrzynce. Sąsiad zablokowany albo usunięty po ostatnim zapytaniu znika od razu.
 */
export function useEmbeddableById(): ReadonlyMap<string, Note> {
  const { notes, archivedNotes } = useNotesContext();
  return useMemo(() => {
    const m = new Map<string, Note>();
    for (const list of [notes, archivedNotes]) for (const n of list) if (embeddable(n)) m.set(n.id, n);
    return m;
  }, [notes, archivedNotes]);
}
