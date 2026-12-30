import type { View } from "@/lib/types/view";
import { createPersistedStore } from "@/lib/persistedStore";
import { POWLOKA } from "@/lib/storage/names";
import { hiddenViewsStore } from "@/lib/hiddenViews";
import { isPackagedApp } from "@/lib/native/platform";
import { isRestorablePath, readLastSeen, RESUME_TODAY_AFTER_MS, type LastSeen } from "@/lib/resumeView";
import { parseViewRoute, viewPath } from "@/lib/viewRoute";

/**
 * Jedna decyzja startu: „Otwieraj na” (D-1, `docs-zrobione/plan-praca-w-pracy-2026-12-06.md`, W0.2) razem ze wznowieniem
 * po przerwie (Q3.4, QL-3). Domyślnie „Ostatni”: zainstalowana aplikacja wraca do ostatniego działu, a po 4 h
 * przerwy zaczyna od „Dziś”; w karcie przeglądarki goły `/` to Notatki. Notatki, Dziś i Praca wygrywają zawsze,
 * także po długiej przerwie. Linki, skróty PWA, powiadomienia i przeładowanie karty zostają tam, dokąd prowadzą.
 */
export const START_VIEWS = ["notes", "today", "study", "last"] as const;
export type StartView = (typeof START_VIEWS)[number];

export const startViewStore = createPersistedStore<StartView>(POWLOKA.startView, "last", {
  merge: (defaults, stored) => ((START_VIEWS as readonly string[]).includes(stored) ? stored : defaults),
});

export const useStartView = () => startViewStore.use();

/** Tylko zainstalowana aplikacja wraca do ostatniego miejsca: w karcie przeglądarki adres wybiera użytkownik. */
export function isInstalledApp(): boolean {
  return isPackagedApp() || (typeof window.matchMedia === "function" && window.matchMedia("(display-mode: standalone)").matches);
}

/** Aplikację otworzył link na innej stronie (gdy ta strona się przedstawiła). */
export function cameFromOtherSite(referrer: string = document.referrer): boolean {
  return referrer !== "" && !referrer.startsWith(`${window.location.origin}/`);
}

function isHiddenPath(path: string, hidden: readonly string[]): boolean {
  const q = path.indexOf("?");
  const route = q < 0 ? parseViewRoute(path, "") : parseViewRoute(path.slice(0, q), path.slice(q));
  return hidden.includes(route.view);
}

export interface LaunchInput {
  pathname: string;
  search: string;
  hash: string;
  /** Pierwsze wejście w sesji — nie przeładowanie ani nowa karta z linku w aplikacji. */
  firstInSession: boolean;
  installed: boolean;
  choice: StartView;
  lastSeen: LastSeen | null;
  hidden: readonly string[];
  now: number;
}

/** Adres startowy albo `null`, gdy zostajemy. Tylko goły `/` (bez parametrów i fragmentu: `#share=`, `#pair=`, `#wyglad=`) na początku sesji. */
export function launchPath(i: LaunchInput): string | null {
  if (!i.firstInSession || i.pathname !== "/" || i.search !== "" || i.hash !== "") return null;
  if (i.choice === "last") {
    if (!i.installed || !i.lastSeen) return null;
    const to = i.now - i.lastSeen.at >= RESUME_TODAY_AFTER_MS ? viewPath("today") : i.lastSeen.path;
    return to !== "/" && isRestorablePath(to) && !isHiddenPath(to, i.hidden) ? to : null;
  }
  return i.choice === "notes" || i.hidden.includes(i.choice) ? null : viewPath(i.choice);
}

/** Powrót do schowanej aplikacji: po 4 h na dział startowy („Ostatni” → „Dziś”), chyba że już tam jest. */
export function resumePath(hiddenAt: number | null, now: number, currentPath: string, choice: StartView, hidden: readonly string[]): string | null {
  if (hiddenAt === null || now - hiddenAt < RESUME_TODAY_AFTER_MS) return null;
  const view: View = choice === "last" ? "today" : choice;
  if (hidden.includes(view)) return null;
  const to = viewPath(view);
  return currentPath === to ? null : to;
}

function sameOrigin(url: string, origin: string): boolean {
  try { return !!url && new URL(url).origin === origin; } catch { return false; }
}

/** Przed routerem (jak `applyProtocolLink`): przepisuje adres bez wpisu w historii, więc Notatki nie migają. */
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
  const to = launchPath({
    pathname: loc.pathname, search: loc.search, hash: loc.hash, firstInSession: first, installed: isInstalledApp(),
    choice: startViewStore.get(), lastSeen: readLastSeen(), hidden: hiddenViewsStore.get(), now: Date.now(),
  });
  if (to) hist.replaceState(hist.state, "", to);
}
