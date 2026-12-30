import { useState } from "react";
import { ReminderQuickAddDialog } from "@/components/calendar/ReminderQuickAddDialog";
import { useShiftOf } from "@/components/calendar/useShiftOf";
import { useNotesContext } from "@/hooks/NotesProvider";
import { durationOf } from "@/lib/reminderDuration";
import { reminderFields } from "@/lib/reminderActions";
import { ruleOf } from "@/lib/reminderRepeat";
import { defaultReminderTimeFor, composeReminderTimestamp, formatReminderShort } from "@/lib/reminderTime";
import { toastWithUndo } from "@/lib/undoToast";
import { getViewPrefs } from "@/lib/viewPrefs";
import { reminderWriters } from "@/lib/reminderWriters";

/**
 * T5: termin z palety poleceń, z każdego widoku — nowy (`noteId: null`) albo dla bieżącej notatki. To samo okno co
 * w Terminach i Kalendarzu. Wyniku nie widać na ekranie, więc każdy zapis kończy się dymkiem z „Cofnij”.
 */
export function PaletteReminderDialog({ noteId, onClose }: { noteId: string | null; onClose: () => void }) {
  const { notes, archivedNotes, addNote, updateNote, trashNote } = useNotesContext();
  const [today] = useState(() => new Date());
  const shiftOf = useShiftOf();
  const all = [...notes, ...archivedNotes];
  const note = noteId === null ? undefined : all.find((n) => n.id === noteId);
  const { createReminderNote, attachReminder } = reminderWriters(addNote, updateNote, getViewPrefs().defaultNoteColor);
  // Notatka zniknęła (np. usunięta na drugim urządzeniu), zanim okno się otworzyło.
  if (noteId !== null && !note) return null;

  const at = note?.reminder ?? composeReminderTimestamp(today, defaultReminderTimeFor(today)) ?? today.getTime();
  const undoFor = (id: string) => {
    const target = all.find((n) => n.id === id);
    const before = target && reminderFields(target);
    return () => { if (before) updateNote(id, before); };
  };

  return (
    <ReminderQuickAddDialog
      open
      onOpenChange={(open) => { if (!open) onClose(); }}
      day={new Date(at)}
      notes={all}
      shiftOf={shiftOf}
      edit={note ? {
        noteId: note.id, at, repeat: ruleOf(note), isSeries: note.reminder !== null && ruleOf(note).kind !== "none",
        allDay: note.reminderAllDay === true, base: note.reminderBase, until: note.reminderRepeatUntil, lead: note.reminderLead, duration: durationOf(note),
      } : null}
      onCreateNote={(title, when, ...rest) => {
        const id = createReminderNote(title, when, ...rest);
        toastWithUndo(`Nowy termin: ${formatReminderShort(when)}`, () => trashNote(id), { icon: "🔔" });
        return id;
      }}
      onAttachReminder={(id, when, ...rest) => {
        const undo = undoFor(id);
        attachReminder(id, when, ...rest);
        toastWithUndo(`Ustawiono przypomnienie: ${formatReminderShort(when)}`, undo, { icon: "🔔" });
      }}
      onClearReminder={note && note.reminder !== null ? (id) => {
        const undo = undoFor(id);
        updateNote(id, { reminder: null });
        toastWithUndo("Usunięto termin", undo, { icon: "🔕" });
      } : undefined}
    />
  );
}
