import { useLayoutEffect } from "react";

let openCount = 0;

/**
 * Klasa `modal-open` na `<html>`, póki jest zamontowana nakładka okna (dialog, alert, arkusz). Reguła
 * `html.modal-open body` w `features.css` zatrzymuje dziedziczone zmiany, które Radix i blokada przewijania robią
 * na `body` — bez niej otwarcie okna przeliczało styl całej strony. Klasa na `<html>` z selektorem potomka unieważnia
 * tylko `body`; wcześniejsza próba z `body:has(> nakładka)` przeliczała wszystko i była wolniejsza.
 * Licznik, bo okna bywają zagnieżdżone (okno dziennika nad kartą budowy).
 */
export function useModalOpenMark(): void {
  useLayoutEffect(() => {
    if (openCount++ === 0) document.documentElement.classList.add("modal-open");
    return () => {
      if (--openCount === 0) document.documentElement.classList.remove("modal-open");
    };
  }, []);
}
