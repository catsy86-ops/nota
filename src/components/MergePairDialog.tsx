import { useMemo, useState } from "react";
import { ArrowLeftRight, Combine } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { ResponsiveDialogContent, ResponsiveDialogFooter } from "@/components/ui/responsive-dialog";
import { useNotesContext } from "@/hooks/NotesProvider";
import { runMerge } from "@/hooks/runMerge";
import { planMerge } from "@/lib/mergeNotes";
import type { Note } from "@/lib/types/note";

const titleOf = (n: Note) => n.title.trim() || "Bez tytułu";
/** Ile znaków treści wyniku pokazuje podgląd. */
const PREVIEW_CHARS = 700;

/**
 * „Scal…” dla pary możliwych duplikatów (A-1 planu końcowego): podgląd wyniku `planMerge` (która zostaje, co trafia do
 * kosza, treść po scaleniu), „Zamień” kolejność i scalenie z „Cofnij” (`runMerge`). Prywatne notatki odmawia sam plan.
 */
export function MergePairDialog({ pair, onOpenChange, onMerged }: {
  /** Para: pierwsza zostaje (domyślnie bieżąca notatka). `null` — okno zamknięte. */
  pair: readonly [Note, Note] | null;
  onOpenChange: (open: boolean) => void;
  onMerged?: (targetId: string) => void;
}) {
  const { notes, updateNote, bulkTrash, bulkRestore } = useNotesContext();
  const [swapped, setSwapped] = useState(false);
  const [shown, setShown] = useState(pair);
  // Nowa para — od domyślnej kolejności (w renderze, nie w efekcie).
  if (pair !== shown) { setShown(pair); setSwapped(false); }
  const ordered = useMemo(() => (pair ? (swapped ? [pair[1], pair[0]] as const : pair) : null), [pair, swapped]);
  const plan = useMemo(() => (ordered ? planMerge(ordered, (id) => notes.some((n) => n.parentId === id)) : null), [ordered, notes]);

  function merge() {
    if (!ordered) return;
    if (runMerge(ordered, notes, { updateNote, bulkTrash, bulkRestore })) {
      onOpenChange(false);
      onMerged?.(ordered[0].id);
    }
  }

  const content = plan?.ok ? (plan.plan.patch.content ?? ordered![0].content) : "";
  return (
    <Dialog open={!!pair} onOpenChange={onOpenChange}>
      <ResponsiveDialogContent className="gap-0 p-0 sm:max-w-lg" data-testid="merge-pair">
        <div className="space-y-1 border-b border-border px-5 pb-4 pt-5 pr-12">
          <DialogTitle className="font-display text-lg">Scal podobne notatki</DialogTitle>
          <DialogDescription className="ui-hint">Pierwsza zostaje z treścią obu, druga trafia do kosza — „Cofnij” przywraca obie.</DialogDescription>
        </div>
        {ordered && (
          <div className="space-y-3 px-5 py-4">
            <div className="flex items-center gap-2 text-sm">
              <div className="min-w-0 flex-1 space-y-1">
                <p className="truncate"><span className="text-muted-foreground">Zostaje: </span><span className="font-medium">{titleOf(ordered[0])}</span></p>
                <p className="truncate"><span className="text-muted-foreground">Do kosza: </span>{titleOf(ordered[1])}</p>
              </div>
              <Button type="button" variant="outline" size="sm" onClick={() => setSwapped((v) => !v)} className="pressable shrink-0 gap-1.5 coarse:h-11">
                <ArrowLeftRight className="size-4" aria-hidden />Zamień
              </Button>
            </div>
            {plan && !plan.ok ? (
              <p role="alert" className="text-sm text-destructive-ink">{plan.reason}</p>
            ) : (
              <pre className="max-h-56 overflow-auto whitespace-pre-wrap rounded-field border border-border/60 bg-muted/40 p-3 font-sans text-sm" data-testid="merge-preview">
                {content.length > PREVIEW_CHARS ? `${content.slice(0, PREVIEW_CHARS)}…` : content || "(bez treści)"}
              </pre>
            )}
          </div>
        )}
        <ResponsiveDialogFooter className="grid grid-cols-2 gap-2 px-5 pb-5 pt-1 sm:grid sm:space-x-0">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)} className="pressable coarse:h-11">Anuluj</Button>
          <Button type="button" onClick={merge} disabled={!plan?.ok} className="pressable gap-1.5 coarse:h-11"><Combine className="size-4" aria-hidden />Scal</Button>
        </ResponsiveDialogFooter>
      </ResponsiveDialogContent>
    </Dialog>
  );
}
