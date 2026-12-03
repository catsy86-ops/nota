import { useEffect, useState } from "react";
import { imageStore } from "@/lib/imageStore";
import { checkStoredPlanImage } from "@/lib/plans/imageSniff";
import type { PlanImage } from "@/lib/plans/model";

/**
 * Adres obrazu planu do `<image>`/`<img>` — dopiero po sprawdzeniu bajtów (`checkStoredPlanImage`):
 * typ, limity i wymiary zgodne z analizą. `undefined` — wczytywanie, `null` — bajtów nie ma na
 * urządzeniu, `"bad"` — bajty niezgodne z analizą (nie dekodujemy ich).
 */
export function usePlanImageUrl(image: PlanImage | undefined): string | null | undefined | "bad" {
  const [url, setUrl] = useState<string | null | undefined | "bad">(undefined);
  const ref = image?.ref ?? "";
  const w = image?.w ?? 0, h = image?.h ?? 0;
  const imageKey = `${ref}|${w}|${h}`;
  // Inny obraz: stan startowy. Korekta w renderze (poprzedni klucz w stanie), nie setState w efekcie (react-hooks/set-state-in-effect).
  const [shownImage, setShownImage] = useState<string | null>(null);
  if (shownImage !== imageKey) {
    setShownImage(imageKey);
    setUrl(ref ? undefined : null);
  }
  useEffect(() => {
    if (!ref) return;
    let cancelled = false;
    let acquired = false;
    const load = async () => {
      const rec = await imageStore.get(ref);
      if (cancelled) return;
      if (!rec) { setUrl(null); return; }
      if (!checkStoredPlanImage(rec.bytes, { w, h })) { setUrl("bad"); return; }
      const u = await imageStore.acquireUrl(ref);
      if (cancelled) { if (u) imageStore.releaseUrl(ref); return; }
      acquired = !!u;
      setUrl(u);
    };
    void load();
    const off = imageStore.onAdded((hash) => { if (hash === ref && !acquired && !cancelled) void load(); });
    return () => { cancelled = true; off(); if (acquired) imageStore.releaseUrl(ref); };
  }, [ref, w, h]);
  return url;
}
