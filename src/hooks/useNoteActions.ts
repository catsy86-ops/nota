import { useCallback } from "react";
import type { Note, NoteColor } from "@/hooks/useNotes";
import { pushAction } from "@/lib/actionHistory";
import { toastWithUndo } from "@/lib/undoToast";
import { glowAtNote, glowPulse, pointOfNote } from "@/lib/glowTrail";
import type { ConfirmFn } from "@/lib/confirmGate";
import { useLatestRef } from "@/hooks/useLatestRef";

export interface NoteActionsDeps {
  notes: Note[];
  archivedNotes: Note[];
  selectedIds: Set<string>;
  confirmAction: ConfirmFn;
  clearSelection: () => void;
  trashNote: (id: string) => void;
  restoreFromTrash: (id: string) => void;
  archiveNote: (id: string) => void;
  unarchiveNote: (id: string) => void;
  bulkTrash: (ids: string[]) => void;
  bulkArchive: (ids: string[]) => void;
  bulkSetColor: (ids: string[], color: NoteColor) => void;
  bulkRestore: (ids: string[]) => void;
  setSelectedIds: (ids: Set<string>) => void;
  updateNote: (id: string, patch: Partial<Note>) => void;
  displayNotes: Note[];
}

/** Bulk & single trash/archive/color actions, each wired to undo + a confirmation prompt. */
export function useNoteActions({
  notes, archivedNotes, selectedIds, confirmAction, clearSelection,
  trashNote, restoreFromTrash, archiveNote, unarchiveNote,
  bulkTrash, bulkArchive, bulkSetColor, bulkRestore, setSelectedIds, displayNotes, updateNote,
}: NoteActionsDeps) {
  // Pojedyncze akcje trafiają do każdej karty — czytają notatki przez ref,
  // żeby zmiana jednej notatki nie dawała nowych callbacków dla wszystkich.
  const notesRef = useLatestRef(notes);
  const archivedRef = useLatestRef(archivedNotes);
  const bulkPreview = useCallback((ids: string[]) => {
    const all = [...notes, ...archivedNotes];
    return ids
      .map((i) => {
        const n = all.find((x) => x.id === i);
        return (n?.title?.trim() || n?.content?.trim() || "").replace(/\s+/g, " ").slice(0, 40);
      })
      .filter(Boolean)
      .slice(0, 4)
      .join(" • ");
  }, [notes, archivedNotes]);

  // Kosz zdejmuje przypięcie i archiwum, a archiwum przypięcie. „Cofnij” oddaje notatkę tam, skąd zniknęła (3.8).
  const putBack = useCallback((before: (Note | undefined)[]) => {
    for (const n of before) if (n?.pinned || n?.archived) updateNote(n.id, { pinned: n.pinned, archived: n.archived });
  }, [updateNote]);

  const handleTrashSingle = useCallback((id: string) => {
    const note = notesRef.current.find((n) => n.id === id) || archivedRef.current.find((n) => n.id === id);
    const title = note?.locked ? "Notatka prywatna" : note?.title?.trim() || note?.content?.trim().slice(0, 60) || "Bez tytułu";
    const preview = note?.content?.trim().replace(/\s+/g, " ").slice(0, 140) || "";
    confirmAction({
      kind: "trash",
      title,
      description: `„${title}” trafi do kosza i zostanie automatycznie usunięta po 30 dniach.`,
      run: () => {
        glowAtNote(id, "trash");
        trashNote(id);
        const undo = () => { restoreFromTrash(id); putBack([note]); };
        pushAction({ kind: "trash", label: title, count: 1, noteIds: [id], preview, undo });
        toastWithUndo("Przeniesiono do kosza", undo, {
          description: title,
          icon: "🗑️",
          rows: [id],
        });
      },
    });
  }, [trashNote, restoreFromTrash, putBack, notesRef, archivedRef, confirmAction]);

  const handleArchiveSingle = useCallback((id: string) => {
    const note = notesRef.current.find((n) => n.id === id);
    const title = note?.locked ? "Notatka prywatna" : note?.title?.trim() || note?.content?.trim().slice(0, 60) || "Bez tytułu";
    const preview = note?.content?.trim().replace(/\s+/g, " ").slice(0, 140) || "";
    confirmAction({
      kind: "archive",
      title,
      description: `„${title}” zniknie z listy notatek i znajdziesz ją w Archiwum.`,
      run: () => {
        glowAtNote(id, "archive");
        archiveNote(id);
        const undo = () => { unarchiveNote(id); putBack([note]); };
        pushAction({ kind: "archive", label: title, count: 1, noteIds: [id], preview, undo });
        toastWithUndo("Zarchiwizowano", undo, {
          description: title,
          icon: "📦",
          rows: [id],
        });
      },
    });
  }, [archiveNote, unarchiveNote, putBack, notesRef, confirmAction]);

  const handleBulkTrash = useCallback(() => {
    const ids = Array.from(selectedIds);
    const preview = bulkPreview(ids);
    const before = [...notes, ...archivedNotes].filter((n) => selectedIds.has(n.id));
    confirmAction({
      kind: "trash",
      title: `${ids.length} notatek`,
      description: `Przeniesiesz ${ids.length} notatek do kosza.`,
      run: () => {
        ids.slice(0, 6).map((nid) => pointOfNote(nid))
          .forEach((p, i) => { if (p) window.setTimeout(() => glowPulse(p, "trash"), i * 55); });
        bulkTrash(ids);
        clearSelection();
        const undo = () => { bulkRestore(ids); putBack(before); };
        pushAction({ kind: "trash", label: `${ids.length} notatek`, count: ids.length, noteIds: ids, preview, undo });
        toastWithUndo(`Przeniesiono ${ids.length} do kosza`, undo, {
          description: "Kliknij Cofnij, aby przywrócić",
          icon: "🗑️",
          rows: ids,
        });
      },
    });
  }, [notes, archivedNotes, selectedIds, bulkTrash, bulkRestore, putBack, clearSelection, confirmAction, bulkPreview]);

  const handleBulkArchive = useCallback(() => {
    const ids = Array.from(selectedIds);
    const preview = bulkPreview(ids);
    const before = [...notes, ...archivedNotes].filter((n) => selectedIds.has(n.id));
    confirmAction({
      kind: "archive",
      title: `${ids.length} notatek`,
      description: `Zarchiwizujesz ${ids.length} notatek.`,
      run: () => {
        ids.slice(0, 6).map((nid) => pointOfNote(nid))
          .forEach((p, i) => { if (p) window.setTimeout(() => glowPulse(p, "archive"), i * 55); });
        bulkArchive(ids);
        clearSelection();
        const undo = () => { ids.forEach(unarchiveNote); putBack(before); };
        pushAction({ kind: "archive", label: `${ids.length} notatek`, count: ids.length, noteIds: ids, preview, undo });
        toastWithUndo(`Zarchiwizowano ${ids.length}`, undo, {
          description: "Kliknij Cofnij, aby przywrócić",
          icon: "📦",
          rows: ids,
        });
      },
    });
  }, [notes, archivedNotes, selectedIds, bulkArchive, unarchiveNote, putBack, clearSelection, confirmAction, bulkPreview]);

  const handleBulkColor = useCallback((c: NoteColor) => {
    const ids = Array.from(selectedIds);
    // Poprzednie kolory zapamiętujemy, żeby „Cofnij” przywrócił każdą notatkę osobno (plan 3.1).
    const all = [...notes, ...archivedNotes];
    const before = ids.map((id) => ({ id, color: all.find((n) => n.id === id)?.color })).filter((b): b is { id: string; color: NoteColor } => b.color !== undefined);
    bulkSetColor(ids, c);
    clearSelection();
    toastWithUndo(`Zmieniono kolor ${ids.length} notatek`, () => {
      const groups = new Map<NoteColor, string[]>();
      for (const b of before) groups.set(b.color, [...(groups.get(b.color) ?? []), b.id]);
      groups.forEach((group, color) => bulkSetColor(group, color));
    }, { icon: "🎨" });
  }, [selectedIds, notes, archivedNotes, bulkSetColor, clearSelection]);

  const handleSelectAll = useCallback(() => {
    setSelectedIds(new Set(displayNotes.map((n) => n.id)));
  }, [displayNotes, setSelectedIds]);

  return { handleTrashSingle, handleArchiveSingle, handleBulkTrash, handleBulkArchive, handleBulkColor, handleSelectAll, bulkPreview };
}
