import { Suspense, useState } from "react";
import { CloudOff } from "lucide-react";
import { useOnline } from "@/hooks/useOnline";
import { lazyPart } from "@/lib/lazyOptional";
import { useSyncState } from "@/lib/yjsSync";

// Panel dopiero po stuknięciu — poza główną paczką.
const OfflineQueuePanel = lazyPart(() => import("@/components/OfflineQueuePanel").then((m) => ({ default: m.OfflineQueuePanel })));

/**
 * „Offline” w nagłówku (krok 4.10). Wcześniej pływająca pigułka nad dolnym paskiem, która zasłaniała przyciski.
 * W grupie synchronizacji to samo mówi `SyncStatusDot`, więc drugiego znaku nie ma.
 */
export function OfflineBadge() {
  const online = useOnline();
  const grouped = useSyncState().status !== "disabled";
  const [open, setOpen] = useState(false);
  // Montowany przy pierwszym otwarciu i zostaje — zamknięcie ma swoją animację.
  const [mounted, setMounted] = useState(false);
  return (
    <>
      {!online && !grouped && (
        <button type="button" onClick={() => { setMounted(true); setOpen(true); }} aria-label="Offline: zmiany zapisują się na tym urządzeniu" title="Offline: zmiany zapisują się na tym urządzeniu"
          className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-1.5 rounded-full px-1 text-xs text-muted-foreground outline-hidden hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring sm:px-2">
          <CloudOff className="size-5 shrink-0 text-warning-ink" aria-hidden />
          <span className="hidden sm:inline" aria-hidden>Offline</span>
        </button>
      )}
      {mounted && <Suspense fallback={null}><OfflineQueuePanel open={open} onOpenChange={setOpen} offline={!online} /></Suspense>}
    </>
  );
}
