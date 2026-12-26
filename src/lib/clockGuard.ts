import { logDiag } from "@/lib/diagnostics";
import { DANE, jsonKey, readKey, writeKey } from "@/lib/storage/keys";

/**
 * Ochrona automatycznego sprzątania (kosz notatek, nieużywane pliki) przed zegarem przestawionym do przodu.
 * Z samego zegara nie da się odróżnić przestawienia od długiej nieobecności, więc po dużym skoku sprzątanie czeka
 * dobę — czas na poprawienie zegara — a potem rusza, nawet gdy skok się powtórzył. Dzięki temu osoba, która zagląda
 * raz na dwa miesiące, też ma sprzątane (co drugie otwarcie).
 */

/** Skok większy niż to jest podejrzany. Mniej niż karencja plików (7 dni), żeby ją chronić. */
export const CLOCK_JUMP_MS = 3 * 24 * 60 * 60 * 1000;
/** Tyle trwa pominięte sprzątanie: obejmuje przeładowania, drugą kartę i kolejne zmiany notatek. */
export const CLEANUP_HOLD_MS = 24 * 60 * 60 * 1000;
/** Kosz sprawdza się po każdej zmianie notatek — ostatni czas zapisujemy najwyżej raz na godzinę. */
const SEEN_REFRESH_MS = 60 * 60 * 1000;

interface ClockState {
  /** Ostatnio widziany czas urządzenia. */
  seen: number;
  /** Kiedy wykryto skok, przez który sprzątanie czeka. */
  heldAt?: number;
}

const isTime = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0;

function cleanState(v: unknown): ClockState | null {
  if (typeof v !== "object" || v === null || !("seen" in v) || !isTime(v.seen)) return null;
  return { seen: v.seen, ...("heldAt" in v && isTime(v.heldAt) ? { heldAt: v.heldAt } : {}) };
}

const CLOCK = jsonKey<ClockState | null>(DANE.clockSeen, cleanState, null);

/**
 * Czy automatyczne sprzątanie po czasie może teraz ruszyć. Wołać przy każdym sprzątaniu, także gdy nie ma czego
 * usuwać — tu zapisuje się ostatnio widziany czas. Bez zapisanego czasu (pierwszy start, zablokowana pamięć) nie ma
 * z czym porównać, więc sprzątanie działa normalnie.
 */
export function cleanupAllowed(now: number): boolean {
  const state = readKey(CLOCK);
  if (state?.heldAt !== undefined) {
    // Wartość bezwzględna: drobna korekta zegara wstecz nie kończy czekania, a cofnięcie o dni (poprawiony zegar) tak.
    if (Math.abs(now - state.heldAt) < CLEANUP_HOLD_MS) return false;
    writeKey(CLOCK, { seen: now });
    return true;
  }
  if (state && now - state.seen > CLOCK_JUMP_MS) {
    // Nieudany zapis = nie czekamy: inaczej ten sam stary czas wstrzymywałby sprzątanie bez końca.
    if (!writeKey(CLOCK, { seen: now, heldAt: now })) return true;
    logDiag("warn", "clockGuard", `cleanup postponed: clock moved forward by ${Math.round((now - state.seen) / 86_400_000)} days`);
    return false;
  }
  if (!state || now < state.seen || now - state.seen > SEEN_REFRESH_MS) writeKey(CLOCK, { seen: now });
  return true;
}
