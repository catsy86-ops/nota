import { toast } from "sonner";
import type { Folder, Note } from "@/hooks/useNotes";
import type { PropDef } from "@/lib/noteProps";

interface Args {
  notes: Note[];
  archivedNotes: Note[];
  trashedNotes: Note[];
  selectedIds: ReadonlySet<string>;
  folders: Folder[];
  propDefs: PropDef[];
}

/**
 * Eksport zaznaczonych notatek z paska zbiorczego: HTML i PDF (biblioteki ładowane leniwie, prywatne pomijane, bo ich
 * treść jest zaszyfrowana) oraz ZIP z plikami `.md` i zdjęciami (też leniwie).
 */
export function useNoteExport({ notes, archivedNotes, trashedNotes, selectedIds, folders, propDefs }: Args) {
  async function exportSelectedAs(kind: "html" | "pdf") {
    const chosen = [...notes, ...archivedNotes, ...trashedNotes].filter((n) => selectedIds.has(n.id) && !n.locked);
    if (chosen.length === 0) { toast.info("Nic do eksportu", { description: "Zaznaczone notatki są prywatne." }); return; }
    if (kind === "html") (await import("@/lib/backup/download")).exportToHTML(chosen);
    else (await import("@/lib/exportPdf")).exportToPDF(chosen);
  }

  async function exportSelectedZip() {
    const ids = selectedIds;
    const chosen = [...notes, ...archivedNotes, ...trashedNotes].filter((n) => ids.has(n.id));
    await (await import("@/lib/notesZip")).exportNotesZip(chosen, folders, propDefs);
  }

  return { exportSelectedAs, exportSelectedZip };
}
