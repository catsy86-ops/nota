import { flushSync } from "react-dom";

/**
 * Zapisuje pole `DraftField` z fokusem (na iPhonie stuknięcie przycisku nie zabiera fokusu z pola) i sprawdza, czy w `root`
 * nie została zła treść. Bez tego PDF albo podpis po cichu pominąłby wpisaną, ale niezapisaną wartość.
 * `false` = fokus stoi na polu z błędem.
 */
export function settleFields(root: HTMLElement | null): boolean {
  const active = document.activeElement;
  if (active instanceof HTMLInputElement && root?.contains(active)) flushSync(() => active.blur());
  const wrong = root?.querySelector<HTMLElement>("[aria-invalid='true']");
  wrong?.focus();
  return !wrong;
}
