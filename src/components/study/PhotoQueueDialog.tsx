import { dateTimeDMon } from "@/lib/dateFormat";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { Download, RotateCcw, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { ResponsiveDialogContent } from "@/components/ui/responsive-dialog";
import { formatFileSize } from "@/lib/attachments";
import { downloadBlob } from "@/lib/downloadBlob";
import { cancelQueuedPhoto, getPhotoQueueCount, listQueuedPhotos, resumePhotoQueue, subscribePhotoQueueCount, type QueuedPhotoRow } from "@/lib/study/photoQueue";

const STATE_LABEL: Record<QueuedPhotoRow["state"], string> = { saving: "Zapisuję…", queued: "W kolejce", stalled: "Nie zapisano — czeka", unreadable: "Telefon nie odczytał zdjęcia" };

/** Miniatura z pliku kolejki (adres obiektu zwalniany przy odmontowaniu). */
function Thumb({ file }: { file: Blob }) {
  const url = useMemo(() => URL.createObjectURL(file), [file]);
  useEffect(() => () => URL.revokeObjectURL(url), [url]);
  return <img src={url} alt="" className="size-12 shrink-0 rounded-field object-cover" />;
}

/**
 * Ekran kolejki zdjęć (B2.6 planu końcowego): zdjęcia czekające na zapis z budową, godziną i rozmiarem, stan każdego,
 * „Ponów wszystkie” (także nieudane) i „Anuluj” pojedynczego (zapisu, który już trwa, nie da się przerwać).
 */
export function PhotoQueueDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const tick = useSyncExternalStore(subscribePhotoQueueCount, getPhotoQueueCount, getPhotoQueueCount);
  const [rows, setRows] = useState<QueuedPhotoRow[] | null>(null);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    if (!open) return;
    let live = true;
    void listQueuedPhotos().then((r) => { if (live) setRows(r); });
    return () => { live = false; };
  }, [open, tick, version]);

  const unreadable = rows?.some((r) => r.state === "unreadable") ?? false;
  const stalled = rows?.filter((r) => r.state === "stalled" || r.state === "unreadable").length ?? 0;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <ResponsiveDialogContent className="gap-0 p-0 sm:max-w-md" data-testid="photo-queue">
        <div className="space-y-1 border-b border-border px-5 pb-4 pt-5 pr-12">
          <DialogTitle className="font-display text-lg">Kolejka zdjęć</DialogTitle>
          <DialogDescription className="ui-hint">Zdjęcia zapisują się w tle, jedno po drugim. Zamknięcie aplikacji ich nie gubi.</DialogDescription>
        </div>
        <div className="space-y-3 px-5 py-4">
          {rows === null ? <p className="ui-hint">Wczytuję…</p> : rows.length === 0 ? (
            <p className="text-sm text-muted-foreground">Kolejka jest pusta — wszystkie zdjęcia są zapisane.</p>
          ) : (
            <ul className="max-h-80 space-y-2 overflow-y-auto">
              {rows.map((r) => (
                <li key={r.key} className="flex items-center gap-3 text-sm">
                  <Thumb file={r.file} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{r.site}</span>
                    <span className="ui-meta">{dateTimeDMon(new Date(r.at))} · {formatFileSize(r.size)} · {STATE_LABEL[r.state]}</span>
                  </span>
                  {r.state === "unreadable" && (
                    <Button type="button" variant="ghost" size="icon" className="size-9 shrink-0 text-muted-foreground coarse:size-11" aria-label={`Pobierz zdjęcie: ${r.site}`}
                      onClick={() => downloadBlob(r.file, r.file instanceof File && r.file.name ? r.file.name : `zdjecie-${r.at}.jpg`)}>
                      <Download className="size-4" aria-hidden />
                    </Button>
                  )}
                  {r.state !== "saving" && (
                    <Button type="button" variant="ghost" size="icon" className="size-9 shrink-0 text-muted-foreground hover:text-destructive-ink coarse:size-11" aria-label={`Anuluj zdjęcie: ${r.site}`}
                      onClick={() => void cancelQueuedPhoto(r.key).then(() => setVersion((v) => v + 1))}>
                      <X className="size-4" aria-hidden />
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
          {unreadable && <p className="ui-hint">Zdjęcie jest całe, ale telefon nie zdołał go zmniejszyć. Ponów zapis, a gdy znowu się nie uda, pobierz je i dodaj w innym formacie.</p>}
          {stalled > 0 && (
            <Button type="button" onClick={() => void resumePhotoQueue({ now: true }).then(() => setVersion((v) => v + 1))} className="pressable w-full gap-1.5 coarse:h-11">
              <RotateCcw className="size-4" aria-hidden />Ponów zapis ({stalled})
            </Button>
          )}
        </div>
      </ResponsiveDialogContent>
    </Dialog>
  );
}
