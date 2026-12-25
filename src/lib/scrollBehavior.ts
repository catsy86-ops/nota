import { prefersReducedMotion } from "@/lib/motion";

/**
 * Zachowanie przewijania z kodu: `smooth` tylko, gdy ruch nie jest ograniczony.
 * CSS `prefers-reduced-motion` nie wyłącza jawnego `behavior: "smooth"`, więc czytamy
 * atrybut `data-motion` z <html> (ustawia go `useMotionPref` z uwzględnieniem systemu).
 */
export function smoothBehavior(): ScrollBehavior {
  return prefersReducedMotion() ? "auto" : "smooth";
}

/**
 * Przewija tylko najbliższy przewijany kontener, tak by `el` był u jego góry (z `scroll-margin-top`).
 * `scrollIntoView` przewija wszystkich przodków — także okno dialogu z `overflow: hidden`, które wtedy
 * chowało swój nagłówek (Ustawienia na telefonie). Bez przewijanego przodka — zwykłe `scrollIntoView`.
 */
export function scrollToStartWithin(el: HTMLElement, behavior: ScrollBehavior = smoothBehavior()): void {
  let box = el.parentElement;
  while (box && !(/(auto|scroll)/.test(getComputedStyle(box).overflowY) && box.scrollHeight > box.clientHeight)) box = box.parentElement;
  if (!box) { el.scrollIntoView({ block: "start", behavior }); return; }
  const margin = parseFloat(getComputedStyle(el).scrollMarginTop) || 0;
  // Okno w trakcie animacji otwarcia jest pomniejszone, więc prostokąty podają krótszą odległość niż ta do przewinięcia.
  // Przy długiej karcie Ustawień cel wypadał przez to 150 px za wcześnie.
  const view = box.getBoundingClientRect();
  const scale = (box.offsetHeight && view.height / box.offsetHeight) || 1;
  box.scrollTo({ top: box.scrollTop + (el.getBoundingClientRect().top - view.top) / scale - margin, behavior });
}
