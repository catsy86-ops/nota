import * as React from "react";

/** Element, do którego fokus ma wrócić. Pozycja menu zniknie razem z menu, więc liczy się przycisk, który je otworzył. */
function opener(): HTMLElement | null {
  const el = document.activeElement;
  if (!(el instanceof HTMLElement) || el === document.body) return null;
  const menu = el.closest('[role="menu"]')?.getAttribute("aria-labelledby");
  return (menu && document.getElementById(menu)) || el;
}

/**
 * Montowany wewnątrz treści okna (istnieje tylko, gdy okno jest otwarte): zapamiętuje, co miało fokus przed otwarciem.
 * Odczyt w renderze, bo pole z `autoFocus` przejmuje fokus, zanim ruszą efekty.
 */
export function FocusReturn({ openerRef }: { openerRef: React.RefObject<HTMLElement | null> }) {
  const [el] = React.useState(opener);
  React.useLayoutEffect(() => { openerRef.current = el; }, [openerRef, el]);
  return null;
}

