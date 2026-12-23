import { useState } from "react";
import { BellRing } from "lucide-react";
import { SnoozeUntilDialog } from "@/components/SnoozeUntilDialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { IconButton } from "@/components/ui/icon-button";
import { undoToast } from "@/hooks/useBulkNoteOps";
import type { Note } from "@/hooks/useNotes";
import { useNow } from "@/lib/dayClock";
import { pluralPl } from "@/lib/plural";
import { eveningTime } from "@/lib/reminderAgenda";
import { bulkReminderChanges, type BulkReminderAction } from "@/lib/reminderBulk";
import { afterReminderDone } from "@/lib/reminderDoneHooks";

const terminy = (n: number) => `${n} ${pluralPl(n, ["termin", "terminy", "terminów"])}`;

const message = (action: BulkReminderAction, n: number) =>
  action === "done" ? `Odhaczono ${terminy(n)}` : action === "clear" ? `Zdjęto ${terminy(n)}` : `Odłożono ${terminy(n)}`;

/** „Terminy zaznaczonych” w pasku zbiorczym (T3): gotowe, odłożenie i zdjęcie terminu, z jednym „Cofnij”. */
export function BulkReminderMenu({ notes, onUpdate, onDone }: { notes: Note[]; onUpdate: (id: string, patch: Partial<Note>) => void; onDone: () => void }) {
  const [untilOpen, setUntilOpen] = useState(false);
  const evening = eveningTime(useNow());

  function run(action: BulkReminderAction) {
    const changes = bulkReminderChanges(notes, action, Date.now());
    changes.forEach((c) => onUpdate(c.note.id, c.patch));
    // Skutki w działach (spłata długu, odhaczenie odżywki) jak przy „Gotowe” na kaflu.
    const effects = action === "done"
      ? changes.map(({ note }) => afterReminderDone(note, note.reminderBase ?? note.reminder ?? Date.now(), "tile").catch(() => undefined))
      : [];
    undoToast(message(action, changes.length), () => {
      changes.forEach((c) => onUpdate(c.note.id, c.prev));
      effects.forEach((e) => void e.then((undo) => undo?.()));
    });
    onDone();
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <IconButton title="Terminy zaznaczonych" aria-label="Terminy zaznaczonych"><BellRing className="size-4" /></IconButton>
        </DropdownMenuTrigger>
        <DropdownMenuContent side="top">
          <DropdownMenuLabel>{terminy(notes.length)}</DropdownMenuLabel>
          <DropdownMenuItem onSelect={() => run("done")}>Gotowe</DropdownMenuItem>
          {evening !== null && <DropdownMenuItem onSelect={() => run("evening")}>Wieczorem (18:00)</DropdownMenuItem>}
          <DropdownMenuItem onSelect={() => run("tomorrow9")}>Jutro, 9:00</DropdownMenuItem>
          <DropdownMenuItem onSelect={() => setUntilOpen(true)}>Odłóż do…</DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => run("clear")}>Zdejmij termin</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <SnoozeUntilDialog open={untilOpen} onOpenChange={setUntilOpen} onPick={(at) => run({ at })} effect="W seriach odłoży tylko jedno wystąpienie." />
    </>
  );
}
