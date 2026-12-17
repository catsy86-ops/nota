import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { Combine, Link2 } from "lucide-react";
import { MergePairDialog } from "@/components/MergePairDialog";
import { Button } from "@/components/ui/button";
import { useNotesContext } from "@/hooks/NotesProvider";
import { toastWithUndo } from "@/lib/undoToast";
import { cn } from "@/lib/utils";
import type { Note } from "@/lib/types/note";
import { meaningStatus, similarNotes, subscribeMeaning } from "@/lib/ai/meaningIndex";
import { appendWikiLink, DUPLICATE_SCORE, linkedTitles } from "@/lib/ai/suggestions";
import { useEmbeddableById } from "@/hooks/useEmbeddableById";
import type { Scored } from "@/lib/ai/vectors";

/**
 * Faza 9: „Podobne notatki” w czytniku — najbliższe znaczeniowo (lokalny model). Przy notatce, do której ta jeszcze
 * nie linkuje, propozycja „Dodaj link” (dopisuje `[[tytuł]]` na końcu, z Cofnij); bardzo bliskie oznaczone jako
 * możliwy duplikat. Ładowany leniwie, tylko przy włączonej fladze `meaningSearch`.
 */
export default function SimilarNotes({ note, canEdit, onOpen, className }: {
  note: Note;
  canEdit: boolean;
  onOpen: (id: string) => void;
  className?: string;
}) {
  const { updateNote } = useNotesContext();
  const status = useSyncExternalStore(subscribeMeaning, meaningStatus, meaningStatus);
  const [hits, setHits] = useState<{ id: string; list: Scored[] }>({ id: "", list: [] });
  const byId = useEmbeddableById();
  /** A-1: para „podobna treść” do scalenia (bieżąca notatka zostaje). */
  const [merging, setMerging] = useState<readonly [Note, Note] | null>(null);
  const linked = useMemo(() => linkedTitles(note.content), [note.content]);
  // Odświeżenie po zakończeniu indeksowania i co 50 notatek w trakcie — nie przy każdej porcji. Edycja tej notatki
  // nie pyta od razu (wektor i tak jest stary): po jej ponownym osadzeniu faza wraca do „ready”, a `tick` do -1.
  const tick = status.phase === "ready" ? -1 : Math.floor(status.done / 50);

  const active = !note.locked && status.phase !== "off" && status.phase !== "loading";
  useEffect(() => {
    if (!active) return;
    let alive = true;
    void similarNotes(note.id, 6).then((r) => { if (alive) setHits({ id: note.id, list: r }); }, () => undefined);
    return () => { alive = false; };
  }, [active, note.id, tick]);

  // Wynik innej notatki (przed odpowiedzią dla bieżącej) nie jest pokazywany.
  const rows = (active && hits.id === note.id ? hits.list : []).map((h) => ({ ...h, n: byId.get(h.id) })).filter((r): r is Scored & { n: Note } => !!r.n);
  if (!rows.length) return null;

  function addLink(target: Note) {
    const previous = note.content;
    updateNote(note.id, { content: appendWikiLink(previous, target.title) });
    toastWithUndo(`Dodano link do „${target.title.trim()}”`, () => updateNote(note.id, { content: previous }));
  }

  return (
    <div className={cn("pt-4 border-t border-border/50", className)} data-similar-notes="">
      <p className="ui-hint font-semibold mb-2">Podobne notatki</p>
      <ul className="space-y-1">
        {rows.map(({ n, score }) => {
          const linkable = canEdit && !note.locked && n.title.trim() !== "" && !linked.has(n.title.trim().toLowerCase());
          return (
            <li key={n.id} className="flex items-center gap-2 rounded-field bg-muted/30 px-2.5 py-1.5">
              <Button
                type="button"
                variant="link"
                onClick={() => onOpen(n.id)}
                className="h-auto min-w-0 flex-1 justify-start p-0 text-left text-xs font-medium"
              >
                <span className="truncate">{n.icon ? `${n.icon} ` : ""}{n.title.trim() || "Bez tytułu"}</span>
              </Button>
              {score >= DUPLICATE_SCORE && (
                <span className="shrink-0 rounded-full bg-warning/15 px-1.5 py-0.5 text-2xs text-foreground" title="Treść prawie taka sama — może to duplikat do scalenia">
                  podobna treść
                </span>
              )}
              {score >= DUPLICATE_SCORE && canEdit && !n.locked && (
                <Button size="sm" variant="ghost" className="h-7 shrink-0 gap-1 px-2 text-xs coarse:h-11" onClick={() => setMerging([note, n])} title="Podgląd scalenia tych dwóch notatek">
                  <Combine className="size-3.5" aria-hidden /> Scal…
                </Button>
              )}
              {linkable && (
                <Button size="sm" variant="ghost" className="h-7 shrink-0 gap-1 px-2 text-xs coarse:h-11" onClick={() => addLink(n)} title={`Dopisz [[${n.title.trim()}]] na końcu tej notatki`}>
                  <Link2 className="size-3.5" aria-hidden /> Dodaj link
                </Button>
              )}
            </li>
          );
        })}
      </ul>
      <MergePairDialog pair={merging} onOpenChange={(o) => { if (!o) setMerging(null); }} />
    </div>
  );
}
