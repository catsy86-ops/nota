import { useMemo, useSyncExternalStore } from "react";
import { ShieldCheck, ShieldAlert } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { useOnline } from "@/hooks/useOnline";
import { useSaveStatus } from "@/lib/saveStatus";
import { useSyncState } from "@/lib/yjsSync";
import { syncTone } from "@/lib/sync/syncIndicator";
import { getPhotoQueueCount, subscribePhotoQueueCount } from "@/lib/study/photoQueue";
import { dataStatusLine, snapshotState } from "@/lib/study/dataStatus";
import { parseSnapshotMarks, readSnapshotMarksRaw, subscribeSnapshotMarks } from "@/lib/snapshotMarks";
import { useNow } from "@/lib/dayClock";
import { openSettingsTab } from "@/lib/settingsDeepLink";

/**
 * W3.1: „Na telefonie: zapisane · kopia: dziś · zdjęcia w kolejce: 0 · synchronizacja: czeka na sieć” pod paskiem dnia
 * Budowy. Stuknięcie otwiera Ustawienia → Kopia i dane.
 */
export function DataStatusLine() {
  const save = useSaveStatus();
  const sync = useSyncState();
  const online = useOnline();
  const photos = useSyncExternalStore(subscribePhotoQueueCount, getPhotoQueueCount, getPhotoQueueCount);
  // Kopia dzienna powstaje w tle po starcie i przy schowaniu karty — znaczniki czytane na nowo co minutę i po powrocie.
  const marks = useSyncExternalStore(subscribeSnapshotMarks, readSnapshotMarksRaw, readSnapshotMarksRaw);
  const snapshot = useMemo(() => { const m = parseSnapshotMarks(marks); return snapshotState(m.check, m.last); }, [marks]);
  const now = useNow();
  const { parts, warn } = dataStatusLine({
    save: save.phase,
    snapshot,
    now,
    photosQueued: photos,
    sync: sync.status === "disabled" ? null : syncTone(sync, online),
  });
  const Icon = warn ? ShieldAlert : ShieldCheck;
  return (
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
  );
}
