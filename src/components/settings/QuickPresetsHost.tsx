import { Suspense, useEffect, useState } from "react";
import { lazyPart } from "@/lib/lazyOptional";
import { QUICK_PRESETS_EVENT } from "@/lib/quickPresets";

// Okienko z listą zestawów i stylów dopiero po przytrzymaniu przełącznika — poza paczką startową (budżet wejściowego JS).
const QuickPresets = lazyPart(() => import("./QuickPresets").then((m) => ({ default: m.QuickPresets })));

export function QuickPresetsHost() {
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    const on = () => setMounted(true);
    window.addEventListener(QUICK_PRESETS_EVENT, on);
    return () => window.removeEventListener(QUICK_PRESETS_EVENT, on);
  }, []);
  return mounted ? <Suspense fallback={null}><QuickPresets /></Suspense> : null;
}
