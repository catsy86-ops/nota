import { useSyncExternalStore } from "react";
import { KeyRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { privateNotes } from "@/lib/privateNotes";
import { cn } from "@/lib/utils";

/**
 * K3: notatka prywatna odczytana starym hasłem — „sprawdź treść”. Ten sam pasek na karcie, w czytniku i w edytorze
 * (przegląd K3, L-2): to jedyna obrona przed podmianą treści starym kluczem, więc musi być tam, gdzie się ją czyta.
 */
export function RecoveredBanner({ noteId, className }: { noteId: string; className?: string }) {
  useSyncExternalStore(privateNotes.subscribe, privateNotes.getSnapshot);
  if (!privateNotes.recoveredInfo(noteId)) return null;
  return (
    <div role="status" data-recovered-note={noteId} className={cn("flex items-center gap-2 bg-warning/15 px-3 py-1.5 text-xs text-warning-ink", className)}>
      <KeyRound className="size-4 shrink-0" aria-hidden />
      <span className="flex-1">Zapisana starym hasłem — sprawdź treść</span>
      <Button type="button" variant="chip" size="chip" onClick={(e) => { e.stopPropagation(); privateNotes.confirmRecovered(noteId); }}>Sprawdzone</Button>
    </div>
  );
}
