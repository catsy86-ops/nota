import { useState, useSyncExternalStore } from "react";
import { ShieldCheck, ShieldAlert } from "lucide-react";
import { cn } from "@/lib/utils";
import { useOnline } from "@/hooks/useOnline";
import { useSaveStatus } from "@/lib/saveStatus";
import { useSyncState } from "@/lib/yjsSync";
import { syncTone } from "@/lib/sync/syncIndicator";
import { getPhotoQueueCount, subscribePhotoQueueCount } from "@/lib/study/photoQueue";
import { dataStatusLine } from "@/lib/study/dataStatus";
import { openSettingsTab } from "@/lib/settingsDeepLink";
import { DANE } from "@/lib/storage/names";

/** Ostatnia udana kopia dzienna — klucz czytany wprost, żeby nie ładować modułu kopii (jak `DocReplaceBanners`). */
function readSnapshotAt(): number | null {
  try {
    const snap = JSON.parse(localStorage.getItem(DANE.snapshotLast) ?? "null") as { date?: unknown } | null;
    return typeof snap?.date === "number" ? snap.date : null;
  } catch { return null; }
}

/**
 * W3.1: „Na telefonie: zapisane · kopia: dziś · zdjęcia w kolejce: 0 · synchronizacja: czeka na sieć” pod paskiem dnia
 * Budowy. Stuknięcie otwiera Ustawienia → Kopia i dane.
 */
export function DataStatusLine() {
  const save = useSaveStatus();
  const sync = useSyncState();
  const online = useOnline();
  const photos = useSyncExternalStore(subscribePhotoQueueCount, getPhotoQueueCount, getPhotoQueueCount);
  // Kopia dzienna powstaje raz na dobę przy starcie — odczyt przy wejściu na ekran wystarcza.
  const [snapshotAt] = useState(readSnapshotAt);
  const [now] = useState(() => Date.now());
  const { parts, warn } = dataStatusLine({
    save: save.phase,
    snapshotAt,
    now,
    photosQueued: photos,
    sync: sync.status === "disabled" ? null : syncTone(sync, online),
  });
  const Icon = warn ? ShieldAlert : ShieldCheck;
  return (
    <button
      type="button"
      onClick={() => openSettingsTab("backup")}
      className={cn("pressable flex w-full items-start gap-1.5 rounded-field px-1 py-0.5 text-left ui-meta hover:text-foreground coarse:min-h-11 coarse:items-center", warn && "text-warning-ink")}
      data-testid="site-home-data"
      data-warn={warn || undefined}
      title="Kopia i dane"
    >
      <Icon className="mt-0.5 size-3.5 shrink-0 coarse:mt-0" aria-hidden />
      <span>{parts.join(" · ")}</span>
    </button>
  );
}
