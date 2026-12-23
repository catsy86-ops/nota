import { useId, useState } from "react";
import { ChevronDown, CircleCheckBig } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ListRow } from "@/components/ui/list-row";
import type { Note } from "@/hooks/useNotes";
import { useNow } from "@/lib/dayClock";
import { noteListTitle } from "@/lib/noteListTitle";
import { doneRows, reminderDoneStore } from "@/lib/reminderDone";
import { formatReminderShort } from "@/lib/reminderTime";
import { cn } from "@/lib/utils";

/** Tyle wierszy od razu; reszta pod „Pokaż wszystkie”. */
const FIRST = 20;

/** „Zrobione” na dole Terminów (T4): co odhaczono w ostatnich 30 dniach. Domyślnie zwinięte. */
export function DoneHistory({ notes, onOpen }: { notes: Note[]; onOpen: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  const [all, setAll] = useState(false);
  const listId = useId();
  const rows = doneRows(reminderDoneStore.use(), notes, useNow());
  if (rows.length === 0) return null;

  return (
    <section aria-label="Zrobione" data-testid="reminders-done">
      <Button type="button" variant="ghost" size="sm" aria-expanded={open} aria-controls={listId} onClick={() => setOpen((o) => !o)} className="-ml-2 gap-1.5 text-muted-foreground coarse:h-11">
        <CircleCheckBig className="size-4" aria-hidden />
        Zrobione ({rows.length})
        <ChevronDown className={cn("size-4 transition-transform motion-reduce:transition-none", open && "rotate-180")} aria-hidden />
      </Button>
      {open && (
        <div id={listId}>
          <p className="ui-hint">Z ostatnich 30 dni, tylko na tym urządzeniu.</p>
          <ul className="divide-y divide-border/50">
            {(all ? rows : rows.slice(0, FIRST)).map(({ entry, note }) => (
              <ListRow
                key={`${entry.noteId}-${entry.at}`}
                as="li"
                title={
                  <button type="button" onClick={() => onOpen(note.id)} className="block max-w-full truncate rounded-control text-left outline-hidden hover:underline focus-visible:ring-2 focus-visible:ring-ring coarse:min-h-11">
                    {noteListTitle(note)}
                  </button>
                }
                description={`Zrobione ${formatReminderShort(entry.at)}, termin był ${formatReminderShort(entry.due)}`}
              />
            ))}
          </ul>
          {!all && rows.length > FIRST && (
            <Button type="button" variant="ghost" size="sm" className="coarse:h-11" onClick={() => setAll(true)}>Pokaż wszystkie ({rows.length})</Button>
          )}
        </div>
      )}
    </section>
  );
}
