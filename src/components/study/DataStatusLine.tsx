import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { Images } from "lucide-react";
import { PhotoQueueDialog } from "./PhotoQueueDialog";
import { ShieldCheck, ShieldAlert } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { useOnline } from "@/hooks/useOnline";
import { useSaveStatus } from "@/lib/saveStatus";
import { useSyncState } from "@/lib/yjsSync";
import { syncTone } from "@/lib/sync/syncIndicator";
import { getPhotoQueueCount, listQueuedPhotos, subscribePhotoQueueCount } from "@/lib/study/photoQueue";
import { dataStatusLine, snapshotState } from "@/lib/study/dataStatus";
import { getSnapshotMarks, parseSnapshotMarks, subscribeSnapshotMarks } from "@/lib/snapshotMarks";
import { useNow } from "@/lib/dayClock";
import { openSettingsTab } from "@/lib/settingsDeepLink";
import { offlineShort, useOfflineReady } from "@/lib/offlineReady";

/**
 * W3.1: „Na telefonie: zapisane · kopia: dziś · zdjęcia w kolejce: 2 · synchronizacja: czeka na sieć” pod szybkimi
 * akcjami Budowy (kolejka tylko, gdy coś czeka). Stuknięcie otwiera Ustawienia → Kopia i dane.
 */
export function DataStatusLine() {
  const save = useSaveStatus();
  const sync = useSyncState();
  const online = useOnline();
  const photos = useSyncExternalStore(subscribePhotoQueueCount, getPhotoQueueCount, getPhotoQueueCount);
  // Kopia dzienna powstaje w tle po starcie i przy schowaniu karty — zapisujący powiadamia (`notifySnapshotMarks`).
  const marks = useSyncExternalStore(subscribeSnapshotMarks, getSnapshotMarks, getSnapshotMarks);
  const snapshot = useMemo(() => { const m = parseSnapshotMarks(marks); return snapshotState(m.check, m.last); }, [marks]);
  const now = useNow();
  const offline = useOfflineReady(true);
  const { parts, warn } = dataStatusLine({
    save: save.phase,
    snapshot,
    now,
    photosQueued: photos,
    sync: sync.status === "disabled" ? null : syncTone(sync, online),
    offline: offlineShort(offline.state),
  });
  // B2.6: zdjęcia w bazie kolejki (też nieudane z poprzedniego uruchomienia) — wejście do ekranu kolejki.
  const [stored, setStored] = useState(0);
  const [queueOpen, setQueueOpen] = useState(false);
  useEffect(() => {
    let live = true;
    void listQueuedPhotos().then((r) => { if (live) setStored(r.length); });
    return () => { live = false; };
  }, [photos, queueOpen]);
  const Icon = warn ? ShieldAlert : ShieldCheck;
  return (
    <>
    <Button
      type="button"
      variant="ghost"
      onClick={() => openSettingsTab("backup")}
      className={cn("ui-meta h-auto w-full justify-start gap-1.5 rounded-field px-1 py-0.5 text-left font-normal whitespace-normal hover:text-foreground coarse:min-h-11 [&_svg]:size-3.5", warn && "text-warning-ink")}
      data-testid="site-home-data"
      data-warn={warn || undefined}
      title="Kopia i dane"
    >
      <Icon aria-hidden />
      <span>{parts.join(" · ")}</span>
    </Button>
    {stored > 0 && (
      <Button type="button" variant="ghost" onClick={() => setQueueOpen(true)} data-testid="photo-queue-open"
        className="ui-meta h-auto w-full justify-start gap-1.5 rounded-field px-1 py-0.5 font-normal text-warning-ink coarse:min-h-11 [&_svg]:size-3.5">
        <Images aria-hidden />Kolejka zdjęć: {stored} — pokaż
      </Button>
    )}
    <PhotoQueueDialog open={queueOpen} onOpenChange={setQueueOpen} />
    </>
  );
}
