import { useEffect } from "react";
import { registerOverlay } from "@/lib/overlayHistory";
import { useLatestRef } from "@/hooks/useLatestRef";

/** Dopóki `active`, „wstecz” wywołuje `close` (zamiast zmieniać widok pod warstwą). */
export function useOverlayHistory(active: boolean, close: () => void) {
  const closeRef = useLatestRef(close);
  useEffect(() => {
    if (!active) return;
    return registerOverlay(() => closeRef.current());
  }, [active, closeRef]);
}
