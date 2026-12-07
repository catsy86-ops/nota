import { useEffect } from "react";
import type { NavigateFunction } from "react-router-dom";
import { isRestorablePath, writeLastSeen } from "@/lib/resumeView";
import { isInstalledApp, resumePath, startViewStore } from "@/lib/startView";
import { hiddenViewsStore } from "@/lib/hiddenViews";
import { useLatestRef } from "@/hooks/useLatestRef";

/** Coś trwa na ekranie — otwarte okno albo pisanie — więc nie przełączamy działu pod palcem. */
function busy(): boolean {
  if (document.querySelector('[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"]')) return true;
  const a = document.activeElement as HTMLElement | null;
  return !!a && (a.tagName === "INPUT" || a.tagName === "TEXTAREA" || a.isContentEditable);
}

/**
 * Q3.4 (QL-3) w zainstalowanej aplikacji: zapisuje ostatnie miejsce przy schowaniu (`kaczy.lastSeen.v1`), a po 4 h
 * przerwy przełącza na dział startowy („Otwieraj na”; przy „Ostatni” — „Dziś”). Zimny start rozstrzyga
 * `applyStartView` przed routerem — tu go nie ma, żeby nie było dwóch decyzji startu.
 */
export function useResumeView(navigate: NavigateFunction) {
  // `navigate` z React Router 7 zmienia tożsamość przy każdej zmianie adresu — efekt od niego nie zależy.
  const navigateRef = useLatestRef(navigate);
  useEffect(() => {
    if (!isInstalledApp()) return;
    let hiddenAt: number | null = null;
    const record = () => {
      const path = window.location.pathname + window.location.search;
      hiddenAt = Date.now();
      writeLastSeen({ at: hiddenAt, path: isRestorablePath(path) ? path : "/" });
    };
    const onVisibility = () => {
      if (document.visibilityState === "hidden") { record(); return; }
      const next = resumePath(hiddenAt, Date.now(), window.location.pathname, startViewStore.get(), hiddenViewsStore.get());
      hiddenAt = null;
      if (next && !busy()) navigateRef.current(next);
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", record);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", record);
    };
  }, [navigateRef]);
}
