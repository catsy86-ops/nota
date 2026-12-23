import { m as motion, AnimatePresence } from "framer-motion";
import { useState } from "react";
import { Archive, ArchiveRestore, Download, Trash, Palette, X, SquareCheckBig, Undo2, Pin, FolderInput, Tag, Combine, Star, FileText, FileDown } from "lucide-react";
import { PriorityPicker } from "./PriorityPicker";
import type { NotePriority } from "@/lib/notePriority";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ColorPicker } from "./ColorPicker";
import type { Folder, Note, NoteColor } from "@/hooks/useNotes";
import { BulkReminderMenu } from "./BulkReminderMenu";
import { IconButton } from "@/components/ui/icon-button";
import { spring } from "@/lib/motion";

interface Props {
  count: number;
  totalVisible: number;
  onSelectAll: () => void;
  onClear: () => void;
  onArchive: () => void;
  onTrash: () => void;
  onColor: (c: NoteColor) => void;
  /** Widok, w którym leży zaznaczenie — w Koszu i Archiwum akcje są inne niż na liście notatek. */
  view?: "trash" | "archive" | "other";
  /** Przywrócenie z Kosza albo Archiwum. */
  onRestore?: () => void;
  /** Trwałe usunięcie (tylko Kosz) — po potwierdzeniu. */
  onDeleteForever?: () => void;
  /** Eksport zaznaczonych do ZIP z osobnymi plikami `.md` i zdjęciami. */
  onExport?: () => void;
  /** Foldery i etykiety do zbiorczego przenoszenia / etykietowania (tylko na liście notatek). */
  folders?: Folder[];
  allLabels?: string[];
  onPin?: () => void;
  onMoveToFolder?: (folderId: string | null) => void;
  onAddLabel?: (label: string) => void;
  /** Scalenie zaznaczonych w jedną notatkę (`lib/mergeNotes.ts`); odmowy pokazuje handler. */
  onMerge?: () => void;
  /** Ulubione zaznaczonych (przełącznik dla całego zaznaczenia). */
  onFavorite?: () => void;
  /** Eksport zaznaczonych do jednego pliku HTML albo PDF (bez prywatnych). */
  onExportHtml?: () => void;
  onExportPdf?: () => void;
  /** Priorytet dla wszystkich zaznaczonych. */
  onPriority?: (p: NotePriority) => void;
  /** Zaznaczone notatki z terminem i zapis — menu „Terminy zaznaczonych” (T3); bez nich menu się nie pokazuje. */
  dueNotes?: Note[];
  onUpdateNote?: (id: string, patch: Partial<Note>) => void;
}

export function BulkActionBar({ count, totalVisible, onSelectAll, onClear, onArchive, onTrash, onColor, view = "other", onRestore, onDeleteForever, onExport, folders = [], allLabels = [], onPin, onMoveToFolder, onAddLabel, onMerge, onFavorite, onPriority, onExportHtml, onExportPdf, dueNotes = [], onUpdateNote }: Props) {
  const [newLabel, setNewLabel] = useState("");
  const inTrash = view === "trash";
  const inArchive = view === "archive";
  return (
    <AnimatePresence>
      {count > 0 && (
        // Zewnętrzny kontener centruje (framer nadpisuje `transform` na elemencie z `y`,
        // więc `-translate-x-1/2` na nim znikało i pasek wychodził poza ekran telefonu).
        <div className="pointer-events-none fixed inset-x-2 bottom-[calc(88px+env(safe-area-inset-bottom))] md:bottom-4 z-overlay flex justify-center">
        <motion.div
          initial={{ y: 60, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: 60, opacity: 0 }}
          transition={spring.soft}
          // Telefon: akcje zawijają się w drugi rząd — przy celach 44 px nie mieszczą się w 390 px,
          // a przewijany w bok pasek chował archiwum i kosz poza ekranem (e2e/mobile-layout.spec.ts).
          className="pointer-events-auto flex max-w-full items-center gap-1 overflow-x-auto rounded-card border border-border/60 bg-card/95 backdrop-blur-md shadow-elevation-3 px-3 py-2 *:shrink-0 max-sm:flex-wrap max-sm:justify-center max-sm:overflow-visible max-sm:px-2"
        >
          <IconButton onClick={onClear} title="Wyczyść zaznaczenie" aria-label="Wyczyść zaznaczenie">
            <X className="size-4" />
          </IconButton>
          <span className="text-sm font-medium px-2 select-none">
            {count} <span className="text-muted-foreground max-sm:sr-only">zaznaczono</span>
          </span>
          <div className="w-px h-5 bg-border mx-1 max-sm:hidden" />
          <button onClick={onSelectAll} className="pressable text-xs font-medium px-2 py-1 coarse:py-2 rounded-field text-muted-foreground hover:bg-muted hover:text-foreground" title="Zaznacz wszystko">
            <SquareCheckBig className="size-3.5 inline mr-1" />
            <span className="max-sm:sr-only">Wszystko </span>({totalVisible})
          </button>
          <div className="w-px h-5 bg-border mx-1 max-sm:hidden" />
          {!inTrash && (
            <Popover>
              <PopoverTrigger asChild>
                <IconButton title="Zmień kolor" aria-label="Zmień kolor">
                  <Palette className="size-4" />
                </IconButton>
              </PopoverTrigger>
              <PopoverContent side="top" className="w-auto p-2">
                <ColorPicker selected="default" onSelect={(c: NoteColor) => onColor(c)} />
              </PopoverContent>
            </Popover>
          )}
          {!inTrash && !inArchive && onUpdateNote && dueNotes.length > 0 && <BulkReminderMenu notes={dueNotes} onUpdate={onUpdateNote} onDone={onClear} />}
          {!inTrash && !inArchive && onFavorite && (
            <IconButton onClick={onFavorite} title="Ulubione: dodaj albo zdejmij zaznaczone" aria-label="Ulubione zaznaczone">
              <Star className="size-4" />
            </IconButton>
          )}
          {!inTrash && !inArchive && onPriority && <PriorityPicker priority="none" onSet={onPriority} />}
          {onExportHtml && (
            <IconButton onClick={onExportHtml} title="Eksport zaznaczonych do HTML" aria-label="Eksport zaznaczonych do HTML">
              <FileText className="size-4" />
            </IconButton>
          )}
          {onExportPdf && (
            <IconButton onClick={onExportPdf} title="Eksport zaznaczonych do PDF" aria-label="Eksport zaznaczonych do PDF">
              <FileDown className="size-4" />
            </IconButton>
          )}
          {!inTrash && !inArchive && onPin && (
            <IconButton onClick={onPin} title="Przypnij / odepnij zaznaczone" aria-label="Przypnij zaznaczone">
              <Pin className="size-4" />
            </IconButton>
          )}
          {!inTrash && !inArchive && onMoveToFolder && (
            <Popover>
              <PopoverTrigger asChild>
                <IconButton title="Przenieś do folderu" aria-label="Przenieś do folderu">
                  <FolderInput className="size-4" />
                </IconButton>
              </PopoverTrigger>
              <PopoverContent side="top" className="w-56 p-1 max-h-64 overflow-y-auto">
                <button onClick={() => onMoveToFolder(null)} className="w-full text-left text-sm px-2 py-1.5 coarse:py-2.5 rounded-control hover:bg-muted text-muted-foreground">
                  Bez folderu
                </button>
                {folders.map((f) => (
                  <button key={f.id} onClick={() => onMoveToFolder(f.id)} className="w-full text-left text-sm px-2 py-1.5 coarse:py-2.5 rounded-control hover:bg-muted truncate">
                    {f.emoji ? `${f.emoji} ` : ""}{f.name}
                  </button>
                ))}
              </PopoverContent>
            </Popover>
          )}
          {!inTrash && !inArchive && onAddLabel && (
            <Popover>
              <PopoverTrigger asChild>
                <IconButton title="Dodaj etykietę" aria-label="Dodaj etykietę">
                  <Tag className="size-4" />
                </IconButton>
              </PopoverTrigger>
              <PopoverContent side="top" className="w-56 p-1">
                <form
                  className="p-1"
                  onSubmit={(e) => { e.preventDefault(); if (newLabel.trim()) { onAddLabel(newLabel); setNewLabel(""); } }}
                >
                  <input
                    value={newLabel}
                    onChange={(e) => setNewLabel(e.target.value)}
                    placeholder="Nowa etykieta…"
                    aria-label="Nowa etykieta"
                    className="w-full rounded-control border border-input bg-background px-2 py-1.5 text-sm outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
                  />
                </form>
                <div className="max-h-48 overflow-y-auto">
                  {allLabels.map((l) => (
                    <button key={l} onClick={() => onAddLabel(l)} className="w-full text-left text-sm px-2 py-1.5 coarse:py-2.5 rounded-control hover:bg-muted truncate">
                      #{l}
                    </button>
                  ))}
                </div>
              </PopoverContent>
            </Popover>
          )}
          {!inTrash && !inArchive && onMerge && (
            <IconButton onClick={onMerge} title="Scal zaznaczone w jedną notatkę" aria-label="Scal zaznaczone w jedną notatkę">
              <Combine className="size-4" />
            </IconButton>
          )}
          {(inTrash || inArchive) && onRestore && (
            <IconButton onClick={onRestore} title={inTrash ? "Przywróć z kosza" : "Przywróć z archiwum"} aria-label={inTrash ? "Przywróć z kosza" : "Przywróć z archiwum"}>
              {inTrash ? <Undo2 className="size-4" /> : <ArchiveRestore className="size-4" />}
            </IconButton>
          )}
          {onExport && (
            <IconButton onClick={onExport} title="Eksportuj zaznaczone (ZIP z plikami .md i zdjęciami)" aria-label="Eksportuj zaznaczone">
              <Download className="size-4" />
            </IconButton>
          )}
          {!inTrash && !inArchive && (
            <IconButton onClick={onArchive} title="Archiwizuj" aria-label="Archiwizuj">
              <Archive className="size-4" />
            </IconButton>
          )}
          {inTrash ? (
            <IconButton tone="destructive" onClick={onDeleteForever} title="Usuń trwale" aria-label="Usuń trwale">
              <Trash className="size-4" />
            </IconButton>
          ) : (
            <IconButton tone="destructive" onClick={onTrash} title="Przenieś do kosza" aria-label="Przenieś do kosza">
              <Trash className="size-4" />
            </IconButton>
          )}
        </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
