import { useMemo, useState } from "react";
import { RotateCcw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { cardVariant } from "@/components/ui/card";
import { Dialog, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ResponsiveDialogContent } from "@/components/ui/responsive-dialog";
import { NoteImage } from "@/components/NoteImage";
import { dateTimeDMon } from "@/lib/dateFormat";
import { haptic } from "@/lib/haptics";
import { pluralPl } from "@/lib/plural";
import { deleteTrashedEntries, restoreTrashedEntry, useJournalTrash } from "@/lib/study/journalTrash";
import { entriesPl, entryHeadline, KIND_LABEL } from "@/lib/study/journalView";
import { entrySiteId } from "@/lib/study/sites";
import type { SiteInfo } from "@/lib/study/store";
import { tradeOf } from "@/lib/study/trades/registry";
import { trashDaysLeft, type TrashedEntry } from "@/lib/study/yJournalTrash";
import { trashCountdownShort } from "@/lib/trashCountdownLabels";
import { cn } from "@/lib/utils";

/** „zniknie dzisiaj”, „zniknie jutro”, „zniknie za 12 dni”. */
const leavesLabel = (days: number) => `zniknie ${days > 1 ? "za " : ""}${trashCountdownShort(days)}`;

/**
 * Kosz wpisów z budowy (30 dni): lista od ostatnio usuniętego, „Przywróć” oddaje wpis na jego miejsce w Dzienniku,
 * trwałe usunięcie pyta o potwierdzenie. Otwierany z „Narzędzi” Dziennika, a przy pustym Dzienniku obok „Dodaj wpis”.
 */
export function JournalTrashDialog({ open, onOpenChange, dir, now }: { open: boolean; onOpenChange: (open: boolean) => void; dir: readonly SiteInfo[]; now: number }) {
  const items = useJournalTrash(now);
  const byId = useMemo(() => new Map(dir.map((x) => [x.id, x] as const)), [dir]);
  /** Wpisy do usunięcia na dobre, które czekają na potwierdzenie. */
  const [confirm, setConfirm] = useState<string[] | null>(null);

  function restore({ entry }: TrashedEntry) {
    if (!restoreTrashedEntry(entry.id)) return;
    haptic("success");
    toast.success("Przywrócono wpis");
  }

  function deleteForever() {
    if (!confirm) return;
    haptic("warn");
    void deleteTrashedEntries(confirm);
    toast.success(`Usunięto trwale: ${entriesPl(confirm.length)}`);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <ResponsiveDialogContent className="max-h-sheet overflow-y-auto sm:max-w-lg" data-testid="journal-trash">
        <DialogHeader>
          <DialogTitle>Kosz wpisów</DialogTitle>
          <DialogDescription>Usunięte wpisy czekają tu 30 dni razem ze zdjęciami. Nie liczą się w godzinach, materiale ani dokumentach.</DialogDescription>
        </DialogHeader>
        {items.length === 0 ? (
          <p className="text-sm text-muted-foreground" data-testid="journal-trash-empty">Kosz jest pusty.</p>
        ) : (
          <>
            <ul className={cn(cardVariant("inset"), "divide-y divide-border/60")} aria-label="Usunięte wpisy">
              {items.map((item) => {
                const { entry: e, deletedAt } = item;
                const site = byId.get(entrySiteId(e));
                const title = entryHeadline(e, tradeOf(site));
                const photos = e.images.length;
                return (
                  <li key={e.id} className="flex flex-wrap items-start gap-x-3 gap-y-2 p-3" data-trash-entry={e.id}>
                    {photos > 0 && <NoteImage thumb imageRef={e.images[0]} alt="" className="size-12 shrink-0 rounded-field object-cover" />}
                    <div className="min-w-0 flex-1 basis-48">
                      <p className="line-clamp-3 whitespace-pre-wrap wrap-break-word text-sm">{title}</p>
                      <p className="ui-meta mt-1">
                        {[KIND_LABEL[e.kind], site?.name ?? (e.site.trim() || "Bez budowy"), dateTimeDMon(e.at), photos > 0 && `${photos} ${pluralPl(photos, ["zdjęcie", "zdjęcia", "zdjęć"])}`].filter(Boolean).join(" · ")}
                      </p>
                      <p className="ui-meta">{leavesLabel(trashDaysLeft(deletedAt, now))}</p>
                    </div>
                    <div className="ml-auto flex shrink-0 items-center gap-1">
                      <Button type="button" variant="outline" size="sm" className="coarse:h-11" aria-label={`Przywróć: ${title.slice(0, 80)}`} onClick={() => restore(item)}>
                        <RotateCcw className="size-4" aria-hidden />Przywróć
                      </Button>
                      <Button type="button" variant="ghost" size="icon" className="size-9 text-muted-foreground hover:text-destructive-ink coarse:size-11" title="Usuń trwale" aria-label={`Usuń trwale: ${title.slice(0, 80)}`} onClick={() => setConfirm([e.id])}>
                        <Trash2 className="size-4" aria-hidden />
                      </Button>
                    </div>
                  </li>
                );
              })}
            </ul>
            <Button type="button" variant="outline" className="w-full text-destructive-ink coarse:h-11" onClick={() => setConfirm(items.map((t) => t.entry.id))} data-testid="journal-trash-clear">
              <Trash2 className="size-4" aria-hidden />Opróżnij kosz
            </Button>
          </>
        )}
        <AlertDialog open={confirm !== null} onOpenChange={(o) => { if (!o) setConfirm(null); }}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Usunąć trwale?</AlertDialogTitle>
              <AlertDialogDescription>
                Z kosza {confirm && pluralPl(confirm.length, ["zniknie", "znikną", "zniknie"])} {entriesPl(confirm?.length ?? 0)} razem ze zdjęciami, na wszystkich połączonych urządzeniach. Tego nie można cofnąć.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel className="coarse:h-11">Anuluj</AlertDialogCancel>
              <AlertDialogAction onClick={deleteForever} className="bg-destructive text-destructive-foreground hover:bg-destructive/90 coarse:h-11">Usuń trwale</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </ResponsiveDialogContent>
    </Dialog>
  );
}
