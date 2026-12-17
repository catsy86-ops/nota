import { useEffect, useState } from "react";
import { imageStore } from "@/lib/imageStore";
import type { PlanSource } from "@/lib/plans/model";
import type { PageTextItem } from "@/lib/plans/pdf/pdfClient";
import { parseScale } from "@/lib/plans/scale";

/**
 * Tekst strony PDF analizy (P3 planu końcowego): do „Szukaj na planie” i propozycji skali „1:50”, oraz odcinki rysunku
 * do przyciągania pomiarów (P4). PDF otwiera się na
 * chwilę (tekst, potem zamknięcie), a wynik zostaje w pamięci na czas sesji — teksty rysunku nie idą do Yjs.
 * `none` — analiza bez PDF albo pliku nie ma na urządzeniu (PDF ponad 2 MB nie jedzie do innych urządzeń).
 */
export type PlanText =
  | { state: "none" }
  | { state: "loading" }
  | { state: "ready"; items: readonly PageTextItem[]; scale: number | null; segments: Float32Array };

const CACHE_MAX = 4;
const cache = new Map<string, Promise<PlanText>>();

async function load(source: PlanSource, imageW: number): Promise<PlanText> {
  const c = await import("@/lib/plans/pdf/pdfClient");
  const opened = await c.openSource(source);
  if (!opened) return { state: "none" };
  try {
    const k = imageW / source.pageW;
    const items = await c.pageText(opened.page, k);
    // Odcinki rysunku do przyciągania pomiarów (P4); błąd listy operatorów nie zabiera tekstu.
    const segments = await c.pageSegments(opened.page, k).catch(() => new Float32Array());
    return { state: "ready", items, scale: parseScale(items.map((i) => i.str).join(" ")), segments };
  } finally {
    c.closePdf(opened.doc);
  }
}

function cached(key: string, source: PlanSource, imageW: number): Promise<PlanText> {
  let p = cache.get(key);
  if (!p) {
    p = load(source, imageW).catch((): PlanText => ({ state: "none" }));
    cache.set(key, p);
    // Brak pliku nie zostaje zapamiętany na stałe — może dotrzeć z synchronizacji.
    void p.then((r) => { if (r.state === "none") cache.delete(key); });
    while (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value!);
  }
  return p;
}

export function usePlanText(source: PlanSource | null, imageW: number): PlanText {
  const key = source ? `${source.ref}|${source.page}|${source.pageW}|${imageW}` : "";
  const [state, setState] = useState<{ key: string; value: PlanText } | null>(null);

  useEffect(() => {
    if (!source) return;
    let live = true;
    const run = () => void cached(key, source, imageW).then((value) => { if (live) setState({ key, value }); });
    run();
    const off = imageStore.onAdded((hash) => { if (hash === source.ref) run(); });
    return () => { live = false; off(); };
    // `source` zmienia tożsamość przy każdej zmianie analizy — zależy od `key`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  if (!source) return { state: "none" };
  return state?.key === key ? state.value : { state: "loading" };
}
