import { useId, useState } from "react";
import { ChevronDown, Tags } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PropCell } from "@/components/NoteTable";
import type { Note } from "@/hooks/useNotes";
import { propValueFor, type PropDef } from "@/lib/noteProps";
import { cn } from "@/lib/utils";

/**
 * N7: „Pola” w edytorze notatki — te same komórki co w tabeli i czytniku, więc walidacja jest jedna.
 * Zwinięte, bo pól bywa dużo; licznik mówi, ile jest wypełnionych. Wartość zapisuje się od razu, poza szkicem treści.
 */
export function NotePropsPanel({ note, defs, onUpdate }: {
  note: Note;
  defs: PropDef[];
  onUpdate: (id: string, updates: Partial<Pick<Note, "props">>) => void;
}) {
  const [open, setOpen] = useState(false);
  const listId = useId();
  const filled = defs.filter((d) => note.props && propValueFor(d, note.props) !== undefined).length;
  return (
    <section aria-label="Pola notatki">
      <Button type="button" variant="ghost" size="sm" aria-expanded={open} aria-controls={listId} onClick={() => setOpen((o) => !o)}
        className="-ml-2 h-7 gap-1.5 px-2 text-xs font-normal text-muted-foreground coarse:h-11 [&_svg]:size-3.5">
        <Tags aria-hidden />
        Pola{filled > 0 && ` (${filled})`}
        <ChevronDown className={cn("transition-transform motion-reduce:transition-none", open && "rotate-180")} aria-hidden />
      </Button>
      {open && (
        <dl id={listId} className="max-h-60 overflow-y-auto">
          {defs.map((d) => (
            <div key={d.id} className="grid grid-cols-[minmax(0,40%)_minmax(0,1fr)] items-center gap-3 border-b border-dashed border-border/60 py-1.5 last:border-0">
              <dt className="truncate text-xs text-muted-foreground">{d.name}</dt>
              <dd className="min-w-0"><PropCell def={d} note={note} onUpdate={onUpdate} /></dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  );
}
