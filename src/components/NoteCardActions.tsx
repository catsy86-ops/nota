import { Children, type ComponentProps, type ReactNode } from "react";
import { Star, Pin, Palette, Archive, ArchiveRestore, ImagePlus, Copy, ClipboardCopy, PenTool, Trash, Maximize2, Lock, LockOpen, FilePlusCorner, MoveHorizontal, ZoomIn } from "lucide-react";
import { toast } from "sonner";
import { toastWithUndo } from "@/lib/undoToast";
import { isNoteTextEditOpen, type Note } from "@/hooks/useNotes";
import type { useNoteViewActions } from "@/hooks/NoteViewActionsContext";
import { addSubpage } from "@/lib/subpageActions";
import { haptic } from "@/lib/haptics";
import { markPinned } from "@/lib/cardMotion";
import { repeatUpdate } from "@/lib/reminderRepeat";
import { copyNoteToClipboard } from "@/lib/noteMarkdown";
import { sparkle } from "@/lib/celebrate";
import { cn } from "@/lib/utils";
import { ReminderPicker } from "./ReminderPicker";
import { PriorityPicker } from "./PriorityPicker";
import { LabelPicker } from "./LabelPicker";
import { FolderPicker } from "./FolderPicker";
import { AliasPicker } from "./AliasPicker";
import { PrivateNoteButton } from "./vault/PrivateNoteButton";
import { ShareNote } from "./ShareNote";
import { VersionHistory } from "./VersionHistory";
import { NoteLookPicker } from "./NoteLookPicker";

type Actions = ReturnType<typeof useNoteViewActions>;

/** Przycisk akcji na stopce kafla (ikona, bez tekstu; podpowiedź w `data-tip`). */
export function ActionBtn({ icon, onClick, title, keys, className = "", "aria-expanded": ariaExpanded, "aria-pressed": ariaPressed }: { icon: ReactNode; onClick: (e: React.MouseEvent<HTMLButtonElement>) => void; title: string; /** Klawisz na siatce (5.4), pokazany w dymku jako <kbd>. */ keys?: string; className?: string; "aria-expanded"?: boolean; "aria-pressed"?: boolean }) {
  return (
    // Podpowiedź przez wspólny `HoverTip` (`data-tip`), nie osobny Radix Tooltip na każdy przycisk każdej karty.
    // `aria-pressed` podaje czytnikowi stan przełącznika (ulubione, szerokość, większy tekst, blokada).
    <button
      type="button"
      onClick={(e) => { e.stopPropagation(); onClick(e); }}
      aria-label={title}
      aria-expanded={ariaExpanded}
      aria-pressed={ariaPressed}
      data-tip={title}
      data-tip-keys={keys}
      className={cn("card-action text-muted-foreground", className)}
    >
      {icon}
    </button>
  );
}

/**
 * Główne akcje kafla: przypnij, kolor, przypomnienie, priorytet, archiwum, usuń.
 * Używane w stopce (mysz) i w arkuszu „⋯” (dotyk, `inSheet`). W arkuszu kolor jest
 * osobną sekcją, więc przycisku koloru tu nie ma.
 */
export function PrimaryActions({
  note,
  isArchived,
  inSheet,
  pinSparkle,
  onClose,
  onToggleColors,
  onAskDeleteConfirm,
  onUpdate,
  onTogglePin,
  onArchive,
  onUnarchive,
  onDelete,
}: {
  note: Note;
  isArchived?: boolean;
  inSheet: boolean;
  /** Iskry przy przypięciu (już po sprawdzeniu ustawień efektów i ruchu). */
  pinSparkle?: boolean;
  /** Zamyka arkusz po akcji (tylko w arkuszu). */
  onClose?: () => void;
  onToggleColors?: () => void;
  /** Usunięcie notatki z kosza wymaga potwierdzenia — dialog trzyma `NoteCard`. */
  onAskDeleteConfirm: () => void;
} & Pick<Actions, "onUpdate" | "onTogglePin" | "onArchive" | "onUnarchive" | "onDelete">) {
  return (
    <>
      {!isArchived && (
        <ActionBtn
          icon={<Pin className={cn("size-4", note.pinned && "fill-current")} />}
          onClick={(e) => {
            if (!note.pinned) {
              if (pinSparkle) markPinned(note.id);
              const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
              sparkle(r.left + r.width / 2, r.top + r.height / 2);
            }
            haptic("tap");
            onTogglePin?.(note.id);
            if (inSheet) onClose?.();
          }}
          title={note.pinned ? "Odepnij" : "Przypnij"}
          keys={inSheet ? undefined : "P"}
        />
      )}
      {!inSheet && <ActionBtn icon={<Palette className="size-4" />} onClick={() => onToggleColors?.()} title="Kolor" />}
      {!isArchived && (
        <ReminderPicker
          note={note}
          reminder={note.reminder}
          reminderRepeat={note.reminderRepeat}
          reminderRule={note.reminderRule}
          reminderRepeatUntil={note.reminderRepeatUntil}
          reminderAllDay={note.reminderAllDay}
          reminderLead={note.reminderLead}
          onSet={(r, repeat, until, allDay, lead, duration) => onUpdate?.(note.id, { reminder: r, ...repeatUpdate(repeat), reminderRepeatUntil: until, reminderAllDay: allDay, reminderLead: lead, reminderDuration: duration })}
        />
      )}
      {!isArchived && (
        <PriorityPicker
          priority={note.priority ?? "none"}
          onSet={(p) => { const prev = note.priority; onUpdate?.(note.id, { priority: p }); if (prev !== p) toastWithUndo("Zmieniono priorytet", () => onUpdate?.(note.id, { priority: prev })); }}
        />
      )}
      {isArchived && onUnarchive ? (
        <ActionBtn icon={<ArchiveRestore className="size-4" />} onClick={() => { onUnarchive(note.id); if (inSheet) onClose?.(); }} title="Przywróć" />
      ) : onArchive ? (
        <ActionBtn icon={<Archive className="size-4" />} onClick={() => { haptic("tap"); onArchive(note.id); if (inSheet) onClose?.(); }} title="Archiwizuj" keys={inSheet ? undefined : "A"} />
      ) : null}
      <ActionBtn
        icon={<Trash className="size-4" />}
        onClick={() => { if (note.trashed) onAskDeleteConfirm(); else { haptic("warn"); onDelete(note.id); } if (inSheet) onClose?.(); }}
        title="Usuń"
        keys={inSheet ? undefined : "Del"}
        className="hover:text-destructive-ink"
      />
    </>
  );
}

/**
 * Akcje rzadziej używane: ikona, okładka, ulubione, szerokość, tekst, blokada, podstrona,
 * obraz, rysunek, etykiety, folder, prywatność, udostępnianie, wersje, prezentacja, duplikat.
 * Te same w rozwinięciu „Więcej opcji” i w arkuszu.
 */
/** Grupa w menu „Więcej” (A4): nagłówek i przyciski; pusta grupa znika w całości. */
function MoreGroup({ title, children }: { title: string; children: ReactNode }) {
  if (Children.toArray(children).length === 0) return null;
  return (
    <div className="contents">
      <h3 className="col-span-full w-full px-1 pb-1 pt-3 section-caps first:pt-0">{title}</h3>
      {children}
    </div>
  );
}

export function MoreActions({
  note,
  isArchived,
  noteVersions,
  folders,
  allLabels,
  onCreateLabel,
  onAddImage,
  onDraw,
  onUpdate,
  onMoveToFolder,
  onRestoreVersion,
  onPresent,
  onDuplicate,
  onOpenNote,
}: {
  note: Note;
  isArchived?: boolean;
  noteVersions: ComponentProps<typeof VersionHistory>["versions"] | undefined;
  folders: ComponentProps<typeof FolderPicker>["folders"] | undefined;
  allLabels: ComponentProps<typeof LabelPicker>["allLabels"];
  onCreateLabel: ComponentProps<typeof LabelPicker>["onCreateLabel"];
  onAddImage: () => void;
  onDraw: () => void;
} & Pick<Actions, "onUpdate" | "onMoveToFolder" | "onRestoreVersion" | "onPresent" | "onDuplicate" | "onOpenNote">) {
  function handleLabelToggle(label: string) {
    const labels = note.labels.includes(label) ? note.labels.filter((l) => l !== label) : [...note.labels, label];
    onUpdate?.(note.id, { labels });
  }

  return (
    <>
      <MoreGroup title="Wygląd">
      <NoteLookPicker icon={note.icon} cover={note.cover} onChange={(patch) => onUpdate?.(note.id, patch)} />
      {!isArchived && (
        <ActionBtn
          icon={<Star className={cn("size-4", note.favorite && "fill-current")} />}
          onClick={() => { haptic("tap"); onUpdate?.(note.id, { favorite: note.favorite ? undefined : true }); }}
          title={note.favorite ? "Usuń z ulubionych" : "Dodaj do ulubionych"}
          aria-pressed={!!note.favorite}
          className={cn(note.favorite && "text-primary-ink")}
        />
      )}
      {!isArchived && (
        <ActionBtn
          icon={<MoveHorizontal className="size-4" />}
          onClick={() => { haptic("tap"); onUpdate?.(note.id, { wide: note.wide ? undefined : true }); }}
          title={note.wide ? "Zwiń do jednej kolumny" : "Rozciągnij na dwie kolumny"}
          aria-pressed={!!note.wide}
          className={cn(note.wide && "text-primary-ink")}
        />
      )}
      {!isArchived && (
        <ActionBtn
          icon={<ZoomIn className="size-4" />}
          onClick={() => { haptic("tap"); onUpdate?.(note.id, { largeText: note.largeText ? undefined : true }); }}
          title={note.largeText ? "Zwykły rozmiar tekstu" : "Większy tekst"}
          aria-pressed={!!note.largeText}
          className={cn(note.largeText && "text-primary-ink")}
        />
      )}
      </MoreGroup>
      <MoreGroup title="Porządek">
      {!isArchived && (
        <ActionBtn
          icon={note.readOnly ? <Lock className="size-4" /> : <LockOpen className="size-4" />}
          onClick={() => { haptic("tap"); onUpdate?.(note.id, { readOnly: note.readOnly ? undefined : true }); }}
          title={note.readOnly ? "Odblokuj edycję" : "Zablokuj edycję"}
          aria-pressed={!!note.readOnly}
          className={cn(note.readOnly && "text-primary-ink")}
        />
      )}
      {!isArchived && !note.locked && (
        <ActionBtn
          icon={<FilePlusCorner className="size-4" />}
          onClick={() => {
            haptic("tap");
            const id = addSubpage(note.id);
            if (id) toast("Dodano podstronę", { action: { label: "Otwórz", onClick: () => onOpenNote?.(id) } });
          }}
          title="Dodaj podstronę"
        />
      )}
      {!note.locked && <ActionBtn icon={<ImagePlus className="size-4" />} onClick={onAddImage} title="Dodaj obrazek" />}
      {!note.locked && <ActionBtn icon={<PenTool className="size-4" />} onClick={onDraw} title="Rysuj" />}
      {!isArchived && (
        <LabelPicker allLabels={allLabels} selected={note.labels} onToggle={handleLabelToggle} onCreateLabel={onCreateLabel} />
      )}
      {onMoveToFolder && folders && folders.length > 0 && (
        <FolderPicker folders={folders} currentFolderId={note.folderId} onSelect={(fId) => { const prev = note.folderId; onMoveToFolder(note.id, fId); if (prev !== fId) toastWithUndo("Przeniesiono do folderu", () => onMoveToFolder(note.id, prev), { icon: "📁" }); }} />
      )}
      {onDuplicate && (
        <ActionBtn icon={<Copy className="size-4" />} onClick={() => onDuplicate(note.id)} title="Duplikuj" keys="D" />
      )}
      </MoreGroup>
      <MoreGroup title="Udostępnij">
      {!note.locked && <ShareNote note={note} />}
      {/* Prywatnej notatki nie kopiujemy: jej treść w projekcji jest pusta (szyfrogram). */}
      {!note.locked && (
        <ActionBtn
          icon={<ClipboardCopy className="size-4" />}
          onClick={() => { haptic("tap"); void copyNoteToClipboard(note, "markdown"); }}
          title="Kopiuj jako Markdown"
        />
      )}
      {!note.locked && onPresent && (
        <ActionBtn icon={<Maximize2 className="size-4" />} onClick={() => onPresent(note.id)} title="Prezentacja" />
      )}
      </MoreGroup>
      <MoreGroup title="Zaawansowane">
      {!isArchived && !note.locked && (
        <AliasPicker title={note.title} aliases={note.aliases ?? []} onSave={(aliases) => onUpdate?.(note.id, { aliases })} />
      )}
      <PrivateNoteButton noteId={note.id} locked={!!note.locked} />
      {!note.locked && noteVersions && onRestoreVersion && (
        <VersionHistory versions={noteVersions} onRestore={(v) => onRestoreVersion(note.id, v)} current={note.content}
          onRestoreContent={onUpdate ? (content) => {
            if (isNoteTextEditOpen(note.id)) { toast.info("Zakończ edycję notatki, zanim przywrócisz akapit"); return; }
            const before = note.content;
            onUpdate(note.id, { content });
            toastWithUndo("Przywrócono akapit z wersji", () => onUpdate(note.id, { content: before }));
          } : undefined} />
      )}
      </MoreGroup>
    </>
  );
}
