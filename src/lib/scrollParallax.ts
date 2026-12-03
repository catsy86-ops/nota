/**
 * Paralaksa tła stylu Zorza (plan rozbudowy, Faza 1b): przewijanie ustawia `--sig-scroll` na tle `.paper-grid`,
 * a CSS przesuwa wstęgi przez `translate` (osobna właściwość, więc nie psuje animacji `transform`).
 * Słucha przewijania w fazie przechwytywania, bo główny kontener to nie `window`. Jedna pętla na klatkę.
 */
export const PARALLAX_VAR = "--sig-scroll";

export function scrollOffset(target: EventTarget | null): number {
  if (!target || target === document || target === window) return window.scrollY;
  return (target as Element).scrollTop ?? 0;
}

/** Zwraca funkcję sprzątającą; wywoływana raz przy starcie aplikacji. */
export function startScrollParallax(root: HTMLElement = document.documentElement): () => void {
  let frame = 0;
  let latest = 0;
  // C1 8.3: zmienna na samym tle, nie na `<html>`. Na `<html>` dziedziczyła się w całe drzewo i każda klatka
  // przewijania przy Zorzy przeliczała styl wszystkich kart (Pixel 7, CPU ×4: 31 klatek > 33 ms, najdłuższa 200 ms).
  // Tło montuje się z aplikacją i może się przemontować, więc szukane przy każdej klatce.
  let host: HTMLElement | null = null;
  const clear = () => {
    host?.style.removeProperty(PARALLAX_VAR);
    host = null;
  };
  const onScroll = (e: Event) => {
    // M2.1: tylko przy Zorzy — przy innym stylu zmienna nie jest potrzebna.
    if (root.dataset.skin !== "zorza") {
      if (host) clear();
      return;
    }
    latest = scrollOffset(e.target);
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      const el = root.querySelector<HTMLElement>(".paper-grid");
      if (el !== host) clear();
      host = el;
      host?.style.setProperty(PARALLAX_VAR, String(Math.round(latest)));
    });
  };
  document.addEventListener("scroll", onScroll, { capture: true, passive: true });
  return () => {
    document.removeEventListener("scroll", onScroll, { capture: true });
    if (frame) cancelAnimationFrame(frame);
    clear();
  };
}
