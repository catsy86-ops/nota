import { createPersistedStore } from "@/lib/persistedStore";
import { POWLOKA } from "@/lib/storage/names";

/**
 * Auto-aktualizacja (prośba właściciela 2026-11-26): nowa wersja aplikacji instaluje się sama, ale nigdy w trakcie
 * pracy. Podmiana = przeładowanie strony, więc warunki: nic nie czeka na zapis, a użytkownik wyszedł z aplikacji
 * (karta schowana) albo od minuty niczego nie dotyka ani nie pisze. Wyłączona — tylko dymek i przycisk w Ustawieniach.
 *
 * „Schowana” to także otwarty aparat i galeria, a „bez dotyku” — dyktowanie do nagrania. Dlatego samoczynną podmianę
 * wstrzymują też otwarte okno, wybór pliku i nagrywanie (`busy`). Ręcznego „Odśwież” to nie dotyczy.
 */

const store = createPersistedStore<boolean>(POWLOKA.autoUpdate, true, {
  merge: (def, stored) => (typeof stored === "boolean" ? stored : def),
});
export const useAutoUpdate = () => store.use();
export const getAutoUpdate = () => store.get();
export const setAutoUpdate = (on: boolean) => store.set(on);

/** Tyle bez dotyku, kliknięcia i klawisza, zanim podmienimy wersję przy otwartej karcie. */
export const AUTO_UPDATE_IDLE_MS = 60_000;
/** Przy włączonej auto-aktualizacji sprawdzamy częściej niż domyślne co godzinę. */
export const AUTO_UPDATE_CHECK_MS = 30 * 60_000;

export interface UpdateMoment {
  auto: boolean;
  waiting: boolean;
  unsaved: boolean;
  /** Otwarte okno albo arkusz, wybór pliku (aparat, galeria) lub nagrywanie (`updateHeld`). */
  busy: boolean;
  hidden: boolean;
  /** Ile ms od ostatniej aktywności użytkownika. */
  idleMs: number;
}

/** Czy teraz podmienić oczekującą wersję. Bez auto-aktualizacji — nigdy samo (zostaje dymek i przycisk). */
export function shouldAutoApply(m: UpdateMoment): boolean {
  if (!m.auto || !m.waiting || m.unsaved || m.busy) return false;
  return m.hidden || m.idleMs >= AUTO_UPDATE_IDLE_MS;
}

/**
 * Nową wersję włączyła inna karta: przeładować tę teraz czy poczekać? Te same warunki co przy własnej podmianie, także
 * z wyłączoną auto-aktualizacją — nowa wersja i tak już działa, a przeładowanie w trakcie pisania gubiło pracę.
 */
export const mayReloadAfterSwap = (m: Omit<UpdateMoment, "auto" | "waiting">): boolean => shouldAutoApply({ ...m, auto: true, waiting: true });

let lastActivity = Date.now();
let tracking = false;

/** Najdłuższy wybór pliku, na jaki czekamy: przeglądarka bez zdarzenia `cancel` nie wstrzyma podmiany na stałe. */
export const FILE_PICK_MAX_MS = 10 * 60_000;
/** Tyle po zwolnieniu blokady jeszcze czekamy: wybrane zdjęcie albo nagranie dopiero się zapisuje. */
export const HOLD_GRACE_MS = 30_000;

const holds = new Set<{ until: number }>();

/**
 * Wstrzymuje samoczynną podmianę wersji, najdłużej na `maxMs` — nieoddana blokada wygasa sama. Zwraca zwolnienie
 * (można wołać wielokrotnie).
 */
export function holdAutoUpdate(maxMs: number): () => void {
  const hold = { until: Date.now() + maxMs };
  holds.add(hold);
  let released = false;
  return () => {
    if (released) return;
    released = true;
    lastActivity = Date.now();
    hold.until = Math.min(hold.until, lastActivity + HOLD_GRACE_MS);
  };
}

/** Czy coś wstrzymuje teraz podmianę; wygasłe blokady sprząta przy okazji. */
export function updateHeld(now = Date.now()): boolean {
  for (const h of holds) if (h.until <= now) holds.delete(h);
  return holds.size > 0;
}

const isFileInput = (t: EventTarget | null): boolean => t instanceof HTMLInputElement && t.type === "file";

/**
 * Wybór pliku: od kliknięcia pola do `change` albo `cancel`. Gdy żadne nie przyjdzie (stara przeglądarka, pole usunięte
 * z ekranu), blokadę kończy pierwszy dotyk lub klawisz na stronie — systemowe okno wyboru zasłania stronę, więc dotyk
 * znaczy, że już go nie ma — a ostatecznie `FILE_PICK_MAX_MS`.
 */
function trackFilePicking(): void {
  let release: (() => void) | null = null;
  const end = () => { release?.(); release = null; };
  document.addEventListener("click", (e) => {
    if (!isFileInput(e.target)) return;
    end();
    release = holdAutoUpdate(FILE_PICK_MAX_MS);
  }, { capture: true });
  for (const ev of ["change", "cancel"] as const) document.addEventListener(ev, (e) => { if (isFileInput(e.target)) end(); }, { capture: true });
  for (const ev of ["pointerdown", "keydown"] as const) document.addEventListener(ev, end, { passive: true, capture: true });
}

/** Zapamiętuje chwilę ostatniego dotyku, kliknięcia, klawisza lub przewinięcia i pilnuje wyboru pliku (raz na stronę). */
export function trackActivity(): void {
  if (tracking || typeof window === "undefined") return;
  tracking = true;
  const bump = () => { lastActivity = Date.now(); };
  for (const ev of ["pointerdown", "keydown", "wheel", "touchstart", "input"] as const) window.addEventListener(ev, bump, { passive: true, capture: true });
  trackFilePicking();
}

export const idleFor = (now = Date.now()) => now - lastActivity;
