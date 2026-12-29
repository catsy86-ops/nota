import { useEffect } from "react";
import { holdAutoUpdate } from "@/lib/autoUpdate";

/** Zapomniany formularz nie wstrzyma aktualizacji dłużej niż pół dnia. */
const HOLD_MAX_MS = 12 * 60 * 60_000;

/**
 * Wstrzymuje samoczynną podmianę wersji, dopóki na ekranie jest praca trzymana tylko w pamięci (`active`): trwający
 * egzamin, wpisane serie, zaczęty formularz. Podmiana to przeładowanie strony, więc taka praca by przepadła.
 */
export function useHoldAutoUpdate(active: boolean): void {
  useEffect(() => (active ? holdAutoUpdate(HOLD_MAX_MS) : undefined), [active]);
}
