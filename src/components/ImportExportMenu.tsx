import type { ReactElement } from "react";
import { FileBraces, FileText, NotebookPen, Upload } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useNotesContext } from "@/hooks/NotesProvider";
/** Eksport poza paczką startową (Plan-nowy 1.5). Ładowany przy otwarciu menu, żeby klik działał w geście użytkownika. */
const loadExport = () => import("@/lib/backup/download");
const loadNotesZip = () => import("@/lib/notesZip");
import { OPEN_EXTERNAL_IMPORT_EVENT } from "@/hooks/useImportExport";

interface ImportExportMenuProps {
  /** Przycisk otwierający menu (musi przyjmować `ref`). */
  children: ReactElement;
  onImport: () => void;
  /** Po wybraniu pozycji — np. zamknięcie arkusza „Więcej”. */
  onDone?: () => void;
  align?: "start" | "end";
}

/** Eksport notatek (JSON, PDF, Markdown, HTML) import z JSON oraz z Google Keep / Markdown — w nagłówku i w „Więcej” na telefonie. */
export function ImportExportMenu({ children, onImport, onDone, align = "end" }: ImportExportMenuProps) {
  const { notes, archivedNotes, folders, propDefs } = useNotesContext();
  const all = () => [...notes, ...archivedNotes];
  const run = (fn: () => void) => () => { fn(); onDone?.(); };
  return (
    <DropdownMenu onOpenChange={(open) => { if (open) { void loadExport(); void loadNotesZip(); } }}>
      <DropdownMenuTrigger asChild>{children}</DropdownMenuTrigger>
      <DropdownMenuContent align={align} className="w-60">
        {/* Same notatki, bez Pracy, Długów i Grafiku: nie liczy się jako kopia (`markBackup`), więc przypomnienie zostaje. */}
        <DropdownMenuItem onClick={run(() => { void loadExport().then((m) => m.exportToJSON(all())); })}>
          <FileBraces className="size-4 mr-2" />
          Eksportuj notatki (JSON)
        </DropdownMenuItem>
        <DropdownMenuItem onClick={run(() => { import("@/lib/exportPdf").then((m) => m.exportToPDF(all())); })}>
          <FileText className="size-4 mr-2" />
          Eksportuj jako PDF
        </DropdownMenuItem>
        <DropdownMenuItem onClick={run(() => { void loadExport().then((m) => m.exportToMarkdown(all(), propDefs)); })}>
          <FileText className="size-4 mr-2" />
          Eksportuj jako Markdown
        </DropdownMenuItem>
        <DropdownMenuItem onClick={run(() => { void loadNotesZip().then((m) => m.exportNotesZip(all(), folders, propDefs)); })}>
          <FileText className="size-4 mr-2" />
          Eksportuj jako ZIP z plikami .md
        </DropdownMenuItem>
        <DropdownMenuItem onClick={run(() => { void loadExport().then((m) => m.exportToHTML(all())); })}>
          <FileText className="size-4 mr-2" />
          Eksportuj jako HTML
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={run(onImport)}>
          <Upload className="size-4 mr-2" />
          Importuj z JSON
        </DropdownMenuItem>
        <DropdownMenuItem onClick={run(() => window.dispatchEvent(new Event(OPEN_EXTERNAL_IMPORT_EVENT)))}>
          <NotebookPen className="size-4 mr-2" />
          Z Google Keep / Markdown
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
