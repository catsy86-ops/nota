import type * as React from "react";

/** Pole tekstowe na telefonie: oddany fokus wysunąłby klawiaturę, której nikt nie prosił. */
const opensKeyboard = (el: HTMLElement) =>
  el.matches("input:not([type=checkbox], [type=radio], [type=button], [type=file]), textarea, [contenteditable=true]") && window.matchMedia?.("(pointer: coarse)").matches;

/**
 * `onCloseAutoFocus` okien sterowanych stanem, bez `Trigger`: Radix nie wie, kto je otworzył, i fokus spadał na `<body>`
 * (WCAG 2.4.3). Gdy otwierającego już nie ma (np. usunięty wpis), fokus dostaje okno pod spodem albo treść strony.
 * Nic nie robi, gdy kod wywołujący sam zdecydował o fokusie albo już go gdzieś postawił.
 */
export function returnFocus(e: Event, store: React.RefObject<HTMLElement | null>) {
  if (e.defaultPrevented) return;
  const now = document.activeElement;
  if (now && now !== document.body && now !== e.target) { e.preventDefault(); return; }
  const el = store.current;
  if (el?.isConnected && !el.matches(":disabled")) {
    e.preventDefault();
    if (!opensKeyboard(el)) el.focus({ preventScroll: true });
    if (document.activeElement === el) return;
  }
  const below = [...document.querySelectorAll<HTMLElement>('[role="dialog"][data-state="open"]')].pop() ?? document.querySelector<HTMLElement>("main");
  if (!below) return;
  e.preventDefault();
  if (!below.hasAttribute("tabindex")) below.setAttribute("tabindex", "-1");
  below.focus({ preventScroll: true });
}
