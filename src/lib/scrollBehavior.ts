/**
 * Zachowanie przewijania z kodu: `smooth` tylko, gdy ruch nie jest ograniczony.
 * CSS `prefers-reduced-motion` nie wyłącza jawnego `behavior: "smooth"`, więc czytamy
 * atrybut `data-motion` z <html> (ustawia go `useMotionPref` z uwzględnieniem systemu).
 */
export function smoothBehavior(): ScrollBehavior {
  if (typeof document === "undefined") return "auto";
  const attr = document.documentElement.getAttribute("data-motion");
  if (attr === "reduced") return "auto";
  if (attr === "full") return "smooth";
  return typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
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
  box.scrollTo({ top: box.scrollTop + el.getBoundingClientRect().top - box.getBoundingClientRect().top - margin, behavior });
}
