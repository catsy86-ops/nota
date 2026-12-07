import { DZIEN } from "@/lib/storage/names";
/**
 * Q3.4 (QL-3): ostatnie miejsce i chwila schowania zainstalowanej aplikacji (`kaczy.lastSeen.v1`, lokalnie, poza
 * kopią). Decyzję startu i powrotu podejmuje `startView.ts` — razem z „Otwieraj na”; zapis robi `useResumeView`.
 */

export const RESUME_TODAY_AFTER_MS = 4 * 60 * 60 * 1000;
const KEY = DZIEN.lastSeen;
/** Adres nie dłuższy niż to — zabezpieczenie przed śmieciem w `localStorage`. */
const MAX_PATH = 300;

export interface LastSeen {
  /** Kiedy aplikacja przestała być widoczna (ms). */
  at: number;
  /** Ścieżka z zapytaniem, np. „/praca?budowa=x”. */
  path: string;
}

/** Ścieżka nadaje się do przywrócenia: wewnętrzna, nie udostępnianie i nie jednorazowe wejście z parametrem akcji. */
export function isRestorablePath(path: string): boolean {
  return path.startsWith("/") && !path.startsWith("//") && path.length <= MAX_PATH
    && !path.startsWith("/share") && !/[?&](new|szukaj|skrzynka|inbox|akcja)=/.test(path);
}

export function readLastSeen(storage: Pick<Storage, "getItem"> = localStorage): LastSeen | null {
  try {
    const v = JSON.parse(storage.getItem(KEY) ?? "null") as Partial<LastSeen> | null;
    if (!v || typeof v.at !== "number" || !Number.isFinite(v.at) || typeof v.path !== "string") return null;
    return { at: v.at, path: v.path };
  } catch {
    return null;
  }
}

export function writeLastSeen(seen: LastSeen, storage: Pick<Storage, "setItem"> = localStorage): void {
  try { storage.setItem(KEY, JSON.stringify(seen)); } catch { /* tryb prywatny — bez wznowienia */ }
}
