import { playEnter } from "@/lib/motion";

/** Tyle samo co zmiana miesiąca (`month-in-*` w `motion.css`); mieści się w marginesie strony i okna. */
const SLIDE_PX = 12;
/** Zmiana zaraz po pokazaniu widoku (zakładka z adresu, żądana sekcja okna) to jeszcze pierwsze wyświetlenie. */
const SETTLE_MS = 400;

/** Z której strony wjeżdża treść: zakładka dalej w kolejności z prawej (1), wcześniejsza z lewej (-1). */
export const slideSide = (from: Node, to: Node): 1 | -1 =>
  from.compareDocumentPosition(to) & Node.DOCUMENT_POSITION_FOLLOWING ? 1 : -1;

/**
 * Treść wybranej zakładki wjeżdża z właściwej strony (3.4). Kierunek wynika z kolejności zakładek w pasku, więc miejsce
 * użycia niczego nie podaje. Ruszają dzieci panelu, a nie panel: `transform` na przodku odkleja `position: fixed`
 * od ekranu, dlatego przyciski pływające są osobnym dzieckiem i stoją. Element na cały ekran w środku (`data-tab-still`,
 * edytor planu) wyłącza ruch. Pasek schowany na szerokim ekranie (Ćwiczenia) nie rusza widocznych naraz sekcji.
 */
export function watchTabSlide(list: HTMLElement): () => void {
  const active = () => list.querySelector<HTMLElement>('[role="tab"][data-state="active"]');
  const shownAt = performance.now();
  let current = active();
  const observer = new MutationObserver(() => {
    const next = active();
    if (!next || next === current) return;
    const prev = current;
    current = next;
    if (!prev || !list.contains(prev) || !list.offsetWidth || performance.now() - shownAt < SETTLE_MS) return;
    const panel = document.getElementById(next.getAttribute("aria-controls") ?? "");
    if (!panel || panel.querySelector("[data-tab-still]")) return;
    const x = slideSide(prev, next) * SLIDE_PX;
    for (const el of panel.children) {
      if (getComputedStyle(el).position !== "fixed") playEnter(el, { opacity: 0, transform: `translateX(${x}px)` });
    }
  });
  observer.observe(list, { subtree: true, attributes: true, attributeFilter: ["data-state"] });
  return () => observer.disconnect();
}
