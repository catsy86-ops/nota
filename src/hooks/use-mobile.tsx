import * as React from "react";

const MOBILE_BREAKPOINT = 768;
/** Telefon: wąski ekran albo niski ekran dotykowy (telefon w poziomie) — odwrotność wariantu `desk:`. */
export const MOBILE_QUERY = `(max-width: ${MOBILE_BREAKPOINT - 1}px), (pointer: coarse) and (max-height: 500px)`;

function subscribe(onChange: () => void) {
  const mql = window.matchMedia(MOBILE_QUERY);
  mql.addEventListener("change", onChange);
  return () => mql.removeEventListener("change", onChange);
}

/** Zapytanie o ekran jako zewnętrzne źródło (`useSyncExternalStore`) — bez ustawiania stanu w efekcie. */
export function useIsMobile() {
  return React.useSyncExternalStore(subscribe, () => window.matchMedia(MOBILE_QUERY).matches, () => false);
}
