import { useId, useState } from "react";
import { ChevronDown, Clock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ListRow } from "@/components/ui/list-row";
import type { Note } from "@/hooks/useNotes";
import { snoozedInboxNotes, triageHeadline } from "@/lib/inbox";
import { formatSnoozeUntil } from "@/lib/reminderTime";
import { toastWithUndo } from "@/lib/undoToast";
import { cn } from "@/lib/utils";

/**
 * „Odłożone (N)” pod Skrzynką (DZ2): notatki, które wrócą same, i kiedy. Domyślnie zwinięte — odłożone mają
 * nie zawracać głowy. „Wróć teraz” oddaje notatkę do Skrzynki od razu.
 */
export function InboxSnoozed({ notes, onOpen, onUpdate }: {
  notes: Note[];
  onOpen: (id: string) => void;
  onUpdate: (id: string, patch: Partial<Note>) => void;
}) {
  const [open, setOpen] = useState(false);
  const listId = useId();
  const snoozed = snoozedInboxNotes(notes);
  if (snoozed.length === 0) return null;

  function bringBack(note: Note) {
    const until = note.snoozedUntil ?? 0;
    onUpdate(note.id, { snoozedUntil: 0 });
    toastWithUndo("Notatka wróciła do Skrzynki", () => onUpdate(note.id, { snoozedUntil: until }), { id: `unsnooze-${note.id}` });
  }

  return (
    <section aria-label="Odłożone" className="w-full max-w-(--page-form)" data-testid="inbox-snoozed">
      <Button type="button" variant="ghost" size="sm" aria-expanded={open} aria-controls={listId} onClick={() => setOpen((o) => !o)} className="-ml-2 gap-1.5 text-muted-foreground coarse:h-11">
        <Clock className="size-4" aria-hidden />
        Odłożone ({snoozed.length})
        <ChevronDown className={cn("size-4 transition-transform motion-reduce:transition-none", open && "rotate-180")} aria-hidden />
      </Button>
      {open && (
        <ul id={listId} className="divide-y divide-border/50">
          {snoozed.map((n) => (
            <ListRow
              key={n.id}
              as="li"
              title={
                <button type="button" onClick={() => onOpen(n.id)} className="block max-w-full truncate rounded-control text-left outline-hidden hover:underline focus-visible:ring-2 focus-visible:ring-ring coarse:min-h-11">
                  {triageHeadline(n).title}
                </button>
              }
              description={`Wraca ${formatSnoozeUntil(n.snoozedUntil ?? 0)}`}
              action={<Button type="button" variant="outline" size="sm" className="coarse:h-11" onClick={() => bringBack(n)}>Wróć teraz</Button>}
            />
          ))}
        </ul>
      )}
    </section>
  );
}
