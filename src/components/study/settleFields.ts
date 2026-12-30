import { flushSync } from "react-dom";

/**
 * Zdejmuje fokus z pola, w którym ktoś jeszcze pisze, więc zapisze je `onBlur`. Wołać przed zamknięciem okna: usunięcie pola
 * z ekranu nie woła `onBlur`, a „wstecz”, Escape i stuknięcie na iPhonie nie zabierają fokusu.
 */
export function leaveField(): void {
  const active = document.activeElement;
  if (active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement) flushSync(() => active.blur());
}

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
