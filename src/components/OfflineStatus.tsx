import { Suspense, useEffect, useRef, useState } from "react";
import { lazyPart } from "@/lib/lazyOptional";
import { createPortal } from "react-dom";
import { CloudOff, Wifi, Check, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { hasUnsavedWork, useSaveStatus } from "@/lib/saveStatus";
import { SaveFailedBanner } from "@/components/SaveFailedBanner";
import { DelayedSpinner } from "@/components/DelayedSpinner";
import { useDelayedFlag } from "@/hooks/useDelayedFlag";

// Panel otwiera się dopiero po stuknięciu pigułki — leniwie, poza główną paczką.
const OfflineQueuePanel = lazyPart(() => import("@/components/OfflineQueuePanel").then((m) => ({ default: m.OfflineQueuePanel })));

/**
 * Status pill for connectivity and device-to-device sync. Notes themselves
 * are saved to IndexedDB instantly regardless of network state (Yjs — see
 * roadmap.md), so there is no write queue to report here anymore; this only
 * reflects internet connectivity and the opt-in P2P sync link.
 */
export function OfflineStatus() {
  const [offline, setOffline] = useState(() => typeof navigator !== "undefined" && !navigator.onLine);
  const [panelOpen, setPanelOpen] = useState(false);
  // Montowany przy pierwszym otwarciu i zostaje — zamknięcie ma swoją animację.
  const [panelMounted, setPanelMounted] = useState(false);

  const wasOfflineRef = useRef(offline);

  useEffect(() => {
    const goOnline = () => {
      setOffline(false);
      if (wasOfflineRef.current) {
        toast("Połączenie wróciło", { icon: <Wifi className="size-4" /> });
      }
      wasOfflineRef.current = false;
    };

    const goOffline = () => {
      setOffline(true);
      wasOfflineRef.current = true;
      toast("Jesteś offline", {
        description: "Notatki nadal zapisują się lokalnie.",
        icon: <CloudOff className="size-4" />,
        duration: 6000,
      });
    };

    window.addEventListener("online", goOnline);
    window.addEventListener("offline", goOffline);
    return () => {
      window.removeEventListener("online", goOnline);
      window.removeEventListener("offline", goOffline);
    };
  }, []);

  const save = useSaveStatus();
  const [failedCollapsed, setFailedCollapsed] = useState(false);

  // „Zapisywanie…” pokazujemy dopiero, gdy zapis trwa zauważalnie — zwykle kończy się w kilka ms.
  const slowSave = useDelayedFlag(save.phase === "saving", 400);

  // Zamknięcie karty z niezapisanymi zmianami: natywne ostrzeżenie przeglądarki.
  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (!hasUnsavedWork()) return;
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, []);

  // Q4.1: stan synchronizacji pokazuje jeden wskaźnik w nagłówku (`SyncStatusDot`) — pigułka mówi tylko o zapisie i sieci.
  const saveFailed = save.phase === "error";
  const saving = save.phase === "saving" && slowSave;
  const saved = save.phase === "saved";
  const visible = saveFailed || offline || saving || saved;
  if (!visible) return null;

  const label = saveFailed
    ? "Zmiany się nie zapisują"
    : saving ? "Zapisywanie…"
    : offline ? "Offline — zapisuję lokalnie"
    : "Zapisano";
  const srStatus = <span role="status" aria-live="polite" className="sr-only">Stan zapisu: {label}</span>;
  // 1.8: sam „Zapisano” siedzi w nagłówku, nie na treści — jako pigułka leżał na przyciskach i pustych ekranach.
  // Komunikat dla czytnika zostaje osobno: nagłówek pod otwartym oknem jest dla niego ukryty.
  if (!saveFailed && !offline) {
    const slot = document.getElementById("save-slot");
    return (
      <>
        {slot && createPortal(
          <span className="save-status inline-flex items-center gap-1.5 text-xs text-muted-foreground transition-opacity duration-base starting:opacity-0">
            {saved && !saving ? <Check className="size-3.5 shrink-0 text-primary-ink" /> : <DelayedSpinner active className="size-3.5 shrink-0" />}
            <span className="max-lg:sr-only">{label}{saved && !saving && <span className="pencil-stroke" />}</span>
          </span>, slot)}
        {srStatus}
      </>
    );
  }

  if (saveFailed && !failedCollapsed) return <><SaveFailedBanner onCollapse={() => setFailedCollapsed(true)} />{srStatus}</>;

  return (
    <>
      <button
        type="button"
        onClick={() => { if (saveFailed) { setFailedCollapsed(false); return; } setPanelMounted(true); setPanelOpen(true); }}
        aria-label={`Status zapisu i synchronizacji: ${label}`}
        className="save-status glass-strong fixed bottom-24 left-1/2 z-modal flex max-w-[92vw] -translate-x-1/2 items-center gap-2 rounded-full border border-border/60 px-3 py-1.5 coarse:min-h-11 text-xs text-muted-foreground shadow-elevation-3 transition-colors hover:text-foreground cursor-pointer sm:bottom-6"
      >
        {saveFailed ? (
          <TriangleAlert className="size-3.5 shrink-0 text-destructive-ink" />
        ) : (
          <CloudOff className="size-3.5 shrink-0 text-destructive-ink" />
        )}
        <span className="truncate">{label}</span>
      </button>
      {/* Komunikat dla czytnika: zmiana stanu zapisu jest ogłaszana, a przycisk nie dostaje roli „status”.
          Z przedrostkiem, żeby tekst nie powielał widocznego napisu (testy szukają go dokładnie). */}
      {srStatus}
      {panelMounted && <Suspense fallback={null}><OfflineQueuePanel open={panelOpen} onOpenChange={setPanelOpen} offline={offline} /></Suspense>}
    </>
  );
}
