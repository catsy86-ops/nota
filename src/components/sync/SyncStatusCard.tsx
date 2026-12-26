import { Wifi, WifiOff } from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import { pl } from "date-fns/locale";
import { cardVariant } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { SYNC_FILE_ID } from "@/components/settings/syncFileId";
import { useOnline } from "@/hooks/useOnline";
import { useRelayView } from "@/lib/sync/relayRuntime";
import { syncTone } from "@/lib/sync/syncIndicator";
import { devicesPl } from "@/lib/plural";
import { syncErrorText } from "@/lib/syncErrorText";
import { pauseSync, resumeSync, startPairing, useSyncState, type SyncState } from "@/lib/yjsSync";
import { cn } from "@/lib/utils";

/** Jedno zdanie o tym, na którym etapie synchronizacja stoi (bez żargonu). */
function diagnosis(s: SyncState, silent: boolean): string {
  if (s.lastError) return syncErrorText(s.lastError);
  if (silent) return "Zmiany są zapisane na tym urządzeniu i czekają. Aplikacja próbuje dalej, coraz rzadziej.";
  if (s.signalingTotal > 0 && s.signalingUp === 0) return "Nie ma połączenia z serwerem łączącym urządzenia. Sprawdź internet; połączenie wznowi się samo.";
  if (s.status === "connected" && s.peerCount === 0) return "Połączono z serwerami. Drugie urządzenie jeszcze nie dołączyło — wpisz na nim ten kod albo zeskanuj QR.";
  if (s.status === "connecting") return `Łączenie z serwerami (${s.signalingUp} z ${s.signalingTotal || "?"}).`;
  return "";
}

/** Sekcja pliku jest niżej w tej samej zakładce: przewija do niej i stawia fokus na „Zapisz plik synchronizacji”. */
function showFileSync() {
  const el = document.getElementById(SYNC_FILE_ID);
  el?.scrollIntoView({ block: "center" });
  el?.focus({ preventScroll: true });
}

/** Górna karta zakładki Sync: włącznik, stan jednym zdaniem i ostatni błąd. */
export function SyncStatusCard() {
  const syncState = useSyncState();
  const rekeyed = syncState.status === "rekeyed";
  const online = useOnline();
  const relay = useRelayView();
  const silent = syncTone(syncState, online) === "silent" && relay.status !== "online";

  function handleToggle(checked: boolean) {
    if (checked) {
      if (syncState.code) resumeSync();
      else startPairing();
    } else {
      pauseSync();
    }
  }

  const statusLabel =
    syncState.status === "rekeyed"
      ? "Wstrzymana — kod zmieniono na innym urządzeniu"
      : syncState.status === "connected" && syncState.peerCount > 0
      ? `Połączono — ${devicesPl(syncState.peerCount)}`
      : silent
      ? "Serwer nie odpowiada"
      : syncState.status === "connected" || syncState.status === "connecting"
        ? "Aktywna — szukanie urządzeń…"
        : "Wyłączona";

  return (
    <div className={cn(cardVariant("inset"), "flex items-center justify-between gap-4 px-4 py-3")}>
      <div className="flex items-start gap-3 min-w-0">
        {rekeyed ? (
          <WifiOff className="size-5 text-warning-ink shrink-0 mt-0.5" />
        ) : syncState.status !== "disabled" ? (
          <Wifi className="size-5 text-primary-ink shrink-0 mt-0.5" />
        ) : (
          <WifiOff className="size-5 text-muted-foreground shrink-0 mt-0.5" />
        )}
        <div className="min-w-0">
          <p className="text-sm font-semibold">Synchronizacja między urządzeniami</p>
          <p className="ui-hint mt-0.5" role="status" aria-live="polite">{statusLabel}</p>
          {syncState.status !== "disabled" && !rekeyed && (
            <p className="ui-hint mt-1" data-testid="sync-diagnosis">{diagnosis(syncState, silent)}</p>
          )}
          {silent && <Button type="button" size="sm" variant="outline" onClick={showFileSync} className="my-2 coarse:h-11">Przenieś plikiem</Button>}
          {syncState.status !== "disabled" && !rekeyed && (
            <p className="text-2xs text-muted-foreground mt-0.5">
              {syncState.lastSyncedAt
                ? `Ostatnia zmiana z innego urządzenia: ${formatDistanceToNow(syncState.lastSyncedAt, { addSuffix: true, locale: pl })}`
                : "W tej sesji nie przyszła jeszcze żadna zmiana z innego urządzenia"}
            </p>
          )}
          {syncState.lastError && (
            // 5.6: zdanie z radą jest wyżej (diagnoza); surowy komunikat tylko dla zgłoszenia błędu.
            <details className="disclosure mt-0.5 text-2xs text-muted-foreground">
              <summary className="cursor-pointer text-destructive-ink">Szczegóły błędu</summary>
              <code className="mt-0.5 block break-all font-mono">{syncState.lastError}</code>
            </details>
          )}
        </div>
      </div>
      <Switch checked={syncState.status !== "disabled"} onCheckedChange={handleToggle} aria-label="Synchronizacja między urządzeniami" />
    </div>
  );
}
