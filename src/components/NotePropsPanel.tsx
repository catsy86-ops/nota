import { Tags } from "lucide-react";
import { CollapsibleSection } from "@/components/ui/collapsible-section";
import { PropCell } from "@/components/NoteTable";
import type { Note } from "@/hooks/useNotes";
import { propValueFor, type PropDef } from "@/lib/noteProps";

/**
 * N7: „Pola” w edytorze notatki — te same komórki co w tabeli i czytniku, więc walidacja jest jedna.
 * Zwinięte, bo pól bywa dużo; licznik mówi, ile jest wypełnionych. Wartość zapisuje się od razu, poza szkicem treści.
 */
export function NotePropsPanel({ note, defs, onUpdate }: {
  note: Note;
  defs: PropDef[];
  onUpdate: (id: string, updates: Partial<Pick<Note, "props">>) => void;
}) {
  const filled = defs.filter((d) => note.props && propValueFor(d, note.props) !== undefined).length;
  return (
    <CollapsibleSection label="Pola notatki" icon={Tags} heading={filled > 0 ? `Pola (${filled})` : "Pola"} small>
        <dl className="max-h-60 overflow-y-auto">
          {defs.map((d) => (
            <div key={d.id} className="grid grid-cols-[minmax(0,40%)_minmax(0,1fr)] items-center gap-3 border-b border-dashed border-border/60 py-1.5 last:border-0">
              <dt className="truncate text-xs text-muted-foreground">{d.name}</dt>
              <dd className="min-w-0"><PropCell def={d} note={note} onUpdate={onUpdate} /></dd>
            </div>
          ))}
        </dl>
    </CollapsibleSection>
  );
}
