import type { View } from "@/lib/types/view";
import { createPersistedStore } from "@/lib/persistedStore";
import { POWLOKA } from "@/lib/storage/names";
import { hiddenViewsStore } from "@/lib/hiddenViews";
import { readViewMemoryRaw, writeViewMemory } from "@/lib/viewMemory";
import { viewPath } from "@/lib/viewRoute";

/**
 * „Otwieraj na” (D-1, `docs/plan-praca-w-pracy-2026-12-06.md`, W0.2): widok przy otwarciu aplikacji z ikony.
 * Domyślnie Notatki jak dotąd. Dotyczy tylko gołego `/` na początku sesji — linki, skróty PWA, powiadomienia
 * i przeładowanie karty zostają tam, dokąd prowadzą.
 */
export const START_VIEWS = ["notes", "today", "study", "last"] as const;
export type StartView = (typeof START_VIEWS)[number];

/** Widoki, które „Ostatni widok” może przywrócić — działy, nie pojedyncza notatka ani etykieta. */
const LAST_VIEWS = ["notes", "today", "study", "reminders", "calendar", "shifts", "inbox", "debts", "cwiczenia"] as const satisfies readonly View[];
const LAST_KEY = "lastView";

export const startViewStore = createPersistedStore<StartView>(POWLOKA.startView, "notes", {
  merge: (defaults, stored) => ((START_VIEWS as readonly string[]).includes(stored) ? stored : defaults),
});

export const useStartView = () => startViewStore.use();

/** Zapamiętuje dział do „Ostatni widok” (wołane przy zmianie widoku). */
export function rememberLastView(view: View): void {
  if ((LAST_VIEWS as readonly string[]).includes(view)) writeViewMemory(LAST_KEY, view);
}

/**
 * Adres startowy albo `null`, gdy zostajemy, gdzie jesteśmy. Czysta funkcja: tylko goły `/` (bez parametrów)
 * na początku sesji; ukryty dział albo nieznany zapis — zostają Notatki.
 */
export function launchPath(pathname: string, search: string, firstInSession: boolean, choice: StartView, last: string | null, hidden: readonly string[]): string | null {
  if (!firstInSession || pathname !== "/" || search !== "") return null;
  const target: string | null = choice === "last" ? last : choice;
  if (!target || target === "notes" || !(LAST_VIEWS as readonly string[]).includes(target) || hidden.includes(target)) return null;
  return viewPath(target as View);
}

function sameOrigin(url: string, origin: string): boolean {
  try { return !!url && new URL(url).origin === origin; } catch { return false; }
}

/** Przed routerem (jak `applyProtocolLink`): przepisuje adres bez wpisu w historii. */
export function applyStartView(loc: Location = location, hist: History = history, referrer: string = document.referrer): void {
  let first = false;
  try {
    first = sessionStorage.getItem(POWLOKA.startViewSession) === null;
    sessionStorage.setItem(POWLOKA.startViewSession, "1");
  } catch {
    return;
  }
  // Nowa karta z linku w aplikacji (środkowy przycisk na „Notatki”) ma sesyjny znacznik pusty, ale to nie start z ikony.
  if (first && sameOrigin(referrer, loc.origin)) first = false;
  const to = launchPath(loc.pathname, loc.search, first, startViewStore.get(), readViewMemoryRaw(LAST_KEY), hiddenViewsStore.get());
  if (to) hist.replaceState(hist.state, "", to);
}
