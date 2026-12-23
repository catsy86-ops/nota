import { useState } from "react";
import { CircleCheckBig } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CollapsibleSection } from "@/components/ui/collapsible-section";
import { LinkButton } from "@/components/ui/link-button";
import { ListRow } from "@/components/ui/list-row";
import type { Note } from "@/hooks/useNotes";
import { useNow } from "@/lib/dayClock";
import { noteListTitle } from "@/lib/noteListTitle";
import { doneRows, reminderDoneStore } from "@/lib/reminderDone";
import { formatReminderShort } from "@/lib/reminderTime";

/** Tyle wierszy od razu; reszta pod „Pokaż wszystkie”. */
const FIRST = 20;

/** „Zrobione” na dole Terminów (T4): co odhaczono w ostatnich 30 dniach. Domyślnie zwinięte. */
export function DoneHistory({ notes, onOpen }: { notes: Note[]; onOpen: (id: string) => void }) {
  const [all, setAll] = useState(false);
  const rows = doneRows(reminderDoneStore.use(), notes, useNow());
  if (rows.length === 0) return null;

  return (
    <CollapsibleSection label="Zrobione" icon={CircleCheckBig} heading={`Zrobione (${rows.length})`} data-testid="reminders-done">
          <p className="ui-hint">Z ostatnich 30 dni, tylko na tym urządzeniu.</p>
          <ul className="divide-y divide-border/50">
            {(all ? rows : rows.slice(0, FIRST)).map(({ entry, note }) => (
              <ListRow
                key={`${entry.noteId}-${entry.at}`}
                as="li"
                title={
                  <LinkButton onClick={() => onOpen(note.id)} className="block truncate">{noteListTitle(note)}</LinkButton>
                }
                description={`Zrobione ${formatReminderShort(entry.at)}, termin był ${formatReminderShort(entry.due)}`}
              />
            ))}
          </ul>
          {!all && rows.length > FIRST && (
            <Button type="button" variant="ghost" size="sm" className="coarse:h-11" onClick={() => setAll(true)}>Pokaż wszystkie ({rows.length})</Button>
          )}
    </CollapsibleSection>
  );
}
