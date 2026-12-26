import { timeHm } from "@/lib/dateFormat";
import type { SyncState } from "@/lib/yjsSync";
import { devicesPl, dniPl } from "@/lib/plural";

type SyncTone = "connected" | "connecting" | "silent" | "offline" | "error" | "rekeyed";

const hm = (at: number) => timeHm(new Date(at));

/** Stan wskaźnika z danych synchronizacji i sieci — kolejność ważności: wstrzymanie, offline, błąd, połączenie. */
export function syncTone(state: Pick<SyncState, "status" | "lastError"> & Partial<Pick<SyncState, "serverSilent" | "peerCount">>, online: boolean): SyncTone {
  if (state.status === "rekeyed") return "rekeyed";
  if (!online) return "offline";
  if (state.lastError) return "error";
  // Urządzenia już połączone wymieniają dane bez serwera, więc jego cisza nic wtedy nie zmienia.
  if (state.serverSilent && !state.peerCount) return "silent";
  return state.status === "connected" ? "connected" : "connecting";
}

/** DA2: po tylu dniach bez kontaktu z innym urządzeniem wskaźnik to mówi — krócej to zwykły weekend. */
const IDLE_DAYS = 3;

/**
 * DA2: ile pełnych dni minęło od ostatniego kontaktu z którymkolwiek urządzeniem grupy (`syncSeen`); `null`, gdy
 * mniej niż `IDLE_DAYS` albo żadnego jeszcze nie było (świeże parowanie, data z przyszłości po zmianie zegara).
 */
export function exchangeIdleDays(seen: Readonly<Record<string, number>>, now: number): number | null {
  const times = Object.values(seen);
  if (!times.length) return null;
  const days = Math.floor((now - Math.max(...times)) / 86_400_000);
  return days >= IDLE_DAYS ? days : null;
}

/** Krótki napis obok kropki (Q4.1) i pełne zdanie dla czytnika. `idleDays` — z `exchangeIdleDays`. */
export function syncIndicatorText(tone: SyncTone, peerCount: number, offlineSince: number | null, idleDays: number | null = null): { short: string; label: string } {
  if (idleDays !== null && peerCount === 0 && (tone === "connected" || tone === "connecting" || tone === "offline")) {
    const offline = tone === "offline";
    return {
      short: `${offline ? "Offline, b" : "B"}rak wymiany od ${dniPl(idleDays)}`,
      label: `Synchronizacja: ${offline ? "offline, " : ""}brak wymiany z innym urządzeniem od ${dniPl(idleDays)}. Otwórz aplikację na obu urządzeniach naraz`,
    };
  }
  switch (tone) {
    case "connected":
      return peerCount > 0
        ? { short: `Połączono · ${devicesPl(peerCount)}`, label: `Synchronizacja: połączono, online ${devicesPl(peerCount)}` }
        : { short: "Czekam na inne urządzenia", label: "Synchronizacja: połączono, inne urządzenia nie są teraz online" };
    case "connecting":
      return { short: "Łączenie…", label: "Synchronizacja: łączenie" };
    case "silent":
      return { short: "Serwer nie odpowiada", label: "Synchronizacja: serwer nie odpowiada, zmiany zapisują się tutaj i czekają" };
    case "offline": {
      const since = offlineSince ? ` od ${hm(offlineSince)}` : "";
      return { short: `Offline${since}`, label: `Synchronizacja: offline${since}, zmiany zapisują się tutaj i czekają` };
    }
    case "error":
      return { short: "Błąd synchronizacji", label: "Synchronizacja: błąd" };
    case "rekeyed":
      return { short: "Wstrzymana", label: "Synchronizacja wstrzymana: kod zmieniono na innym urządzeniu" };
  }
}

