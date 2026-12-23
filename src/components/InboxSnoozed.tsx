import { Clock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CollapsibleSection } from "@/components/ui/collapsible-section";
import { LinkButton } from "@/components/ui/link-button";
import { ListRow } from "@/components/ui/list-row";
import type { Note } from "@/hooks/useNotes";
import { snoozedInboxNotes, triageHeadline } from "@/lib/inbox";
import { formatSnoozeUntil } from "@/lib/reminderTime";
import { toastWithUndo } from "@/lib/undoToast";

/**
 * „Odłożone (N)” pod Skrzynką (DZ2): notatki, które wrócą same, i kiedy. Domyślnie zwinięte — odłożone mają
 * nie zawracać głowy. „Wróć teraz” oddaje notatkę do Skrzynki od razu.
 */
export function InboxSnoozed({ notes, onOpen, onUpdate }: {
  notes: Note[];
  onOpen: (id: string) => void;
  onUpdate: (id: string, patch: Partial<Note>) => void;
}) {
  const snoozed = snoozedInboxNotes(notes);
  if (snoozed.length === 0) return null;

  function bringBack(note: Note) {
    const until = note.snoozedUntil ?? 0;
    onUpdate(note.id, { snoozedUntil: 0 });
    toastWithUndo("Notatka wróciła do Skrzynki", () => onUpdate(note.id, { snoozedUntil: until }), { id: `unsnooze-${note.id}` });
  }

  return (
    <CollapsibleSection label="Odłożone" icon={Clock} heading={`Odłożone (${snoozed.length})`} className="w-full max-w-(--page-form)" data-testid="inbox-snoozed">
        <ul className="divide-y divide-border/50">
          {snoozed.map((n) => (
            <ListRow
              key={n.id}
              as="li"
              title={
                <LinkButton onClick={() => onOpen(n.id)} className="block truncate">{triageHeadline(n).title}</LinkButton>
              }
              description={`Wraca ${formatSnoozeUntil(n.snoozedUntil ?? 0)}`}
              action={<Button type="button" variant="outline" size="sm" className="coarse:h-11" onClick={() => bringBack(n)}>Wróć teraz</Button>}
            />
          ))}
        </ul>
    </CollapsibleSection>
  );
}
