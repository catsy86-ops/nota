import { useImperativeHandle, useLayoutEffect, useRef, type Ref } from "react";
import { dur, ease, prefersReducedMotion } from "@/lib/motion";

const SELECTED = '.pill-item:is([data-state="active"], [data-state="on"])';

interface Box { x: number; y: number; w: number; h: number }
const boxOf = (el: HTMLElement): Box => ({ x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight });
const between = (a: number, b: number, p: number) => a + (b - a) * p;

/**
 * Pigułka wybranej pozycji (3.3): tło rysuje CSS (`.pill-item::before` w `motion.css`), a przy zmianie wyboru nowe tło
 * rusza z miejsca poprzedniego — sam `transform`. Miejsca liczone w torze, więc przewinięcie i drugi rząd nie przeszkadzają.
 * Gra tylko przy zmianie `data-state`: pierwsze malowanie, zmiana rozmiaru i ograniczony ruch pokazują stan od razu.
 */
export function watchPill(track: HTMLElement): () => void {
  let current = track.querySelector<HTMLElement>(SELECTED);
  let run: { animation: Animation; from: Box } | null = null;
  const observer = new MutationObserver(() => {
    const next = track.querySelector<HTMLElement>(SELECTED);
    if (!next || next === current) return;
    const prev = current;
    current = next;
    if (!prev || !track.contains(prev) || typeof next.animate !== "function" || prefersReducedMotion()) return;
    let from = boxOf(prev);
    // Przerwany ruch: startujemy stamtąd, gdzie pigułka jest teraz, a nie z celu poprzedniego przejazdu.
    const p = run?.animation.effect?.getComputedTiming().progress;
    if (run && typeof p === "number") {
      const a = run.from;
      from = { x: between(a.x, from.x, p), y: between(a.y, from.y, p), w: between(a.w, from.w, p), h: between(a.h, from.h, p) };
    }
    run?.animation.cancel();
    run = null;
    const to = boxOf(next);
    if (!from.w || !to.w || !from.h || !to.h) return; // tor ukryty
    const animation = next.animate(
      [{ offset: 0, transform: `translate(${from.x - to.x}px, ${from.y - to.y}px) scale(${from.w / to.w}, ${from.h / to.h})` }],
      { duration: dur.base * 1000, easing: `cubic-bezier(${ease.out.join(", ")})`, pseudoElement: "::before" },
    );
    run = { animation, from };
  });
  observer.observe(track, { subtree: true, attributes: true, attributeFilter: ["data-state"] });
  return () => { observer.disconnect(); run?.animation.cancel(); };
}

/** Ref toru z pigułką; `enabled: false` (wariant `plain`) nic nie podpina. */
export function useSlidingPill<T extends HTMLElement>(forwarded?: Ref<T>, enabled = true) {
  const track = useRef<T>(null);
  useImperativeHandle(forwarded, () => track.current!, []);
  useLayoutEffect(() => (enabled && track.current ? watchPill(track.current) : undefined), [enabled]);
  return track;
}
