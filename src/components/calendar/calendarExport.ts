import { format } from "date-fns";
import { toast } from "sonner";
import { pluralPl } from "@/lib/plural";
import { buildIcs, exportableReminders } from "@/lib/icsExport";
import { download } from "@/lib/downloadBlob";
import type { Note } from "@/hooks/useNotes";
import { repeatUpdate, type RepeatInput } from "@/lib/reminderRepeat";

/** Eksport kalendarza do pliku .ics (K5.2): jedno wystąpienie i wszystkie nadchodzące terminy. */
function exportIcs(list: Note[], filename: string) {
  download(buildIcs(list), filename, "text/calendar;charset=utf-8");
}

/** Pobranie jednej notatki z terminem (menu wystąpienia). `at` — termin w pliku nazwy. */
export function exportOneReminder(note: Note, at: number) {
  exportIcs([note], `przypomnienie-${format(new Date(at), "yyyy-MM-dd")}.ics`);
  toast("Pobrano plik .ics", { description: "Otwórz go, a termin trafi do kalendarza tego urządzenia." });
}

/** Termin zapisywany właśnie w oknie: notatka z ekranu ma jeszcze stary, więc plik powstaje z wybranych wartości. */
export function exportChosenReminder(
  note: Pick<Note, "id" | "title" | "content"> & { locked?: boolean },
  term: { at: number; repeat: RepeatInput; allDay?: boolean; until?: number; lead?: number; base?: number; duration?: number },
) {
  exportOneReminder({
    ...note, reminder: term.at, ...repeatUpdate(term.repeat), reminderRepeatUntil: term.until, reminderAllDay: term.allDay,
    reminderLead: term.lead, reminderBase: term.base, reminderDay: undefined, reminderDuration: term.duration,
  } as Note, term.at);
}

/** Pobranie wszystkich nadchodzących terminów (bez notatek prywatnych, zob. `exportableReminders`). */
export function exportAllReminders(notes: Note[]) {
  const list = exportableReminders(notes);
  if (list.length === 0) { toast.info("Brak nadchodzących terminów do eksportu"); return; }
  exportIcs(list, `przypomnienia-${format(new Date(), "yyyy-MM-dd")}.ics`);
  const n = list.length;
  toast(`Pobrano ${n} ${pluralPl(n, ["termin", "terminy", "terminów"])} (.ics)`, {
    description: "Ponowny import zaktualizuje wpisy zamiast je dublować.",
  });
}
