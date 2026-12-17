import { useEffect, useState } from "react";
import { imageStore } from "@/lib/imageStore";
import type { DxfSource, PdfSource, PlanSource } from "@/lib/plans/model";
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

/** DXF (P6): teksty i odcinki widocznych warstw z wyniku parsera, w pikselach rastra (oś Y w dół). */
async function loadDxf(source: DxfSource, imageW: number, layers: readonly string[] | null): Promise<PlanText> {
  const [{ loadDxfSource }, { hiddenLayers }] = await Promise.all([import("@/lib/plans/dxf/dxfClient"), import("@/lib/plans/dxf/dxfDraw")]);
  const r = await loadDxfSource(source);
  if (!r) return { state: "none" };
  const k = imageW / source.w, H = r.maxY - r.minY;
  const hidden = hiddenLayers(r, layers);
  const items: PageTextItem[] = r.texts.filter((t) => !hidden.has(t.layer)).map((t) => {
    const h = t.h * k, w = Math.max(h, t.str.length * h * 0.6);
    return { str: t.str, box: [(t.x - r.minX) * k, (r.maxY - t.y) * k - h, w, h] };
  });
  let n = 0;
  r.segs.forEach((s, l) => { if (!hidden.has(l)) n += s.length; });
  const segments = new Float32Array(n);
  let o = 0;
  r.segs.forEach((s, l) => {
    if (hidden.has(l)) return;
    for (let i = 0; i < s.length; i += 2) { segments[o++] = s[i] * k; segments[o++] = (H - s[i + 1]) * k; }
  });
  return { state: "ready", items, scale: parseScale(items.map((i) => i.str).join(" ")), segments };
}

async function load(source: PlanSource, imageW: number, layers: readonly string[] | null): Promise<PlanText> {
  if (source.kind === "dxf") return loadDxf(source, imageW, layers);
  return loadPdf(source, imageW);
}

async function loadPdf(source: PdfSource, imageW: number): Promise<PlanText> {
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

function cached(key: string, source: PlanSource, imageW: number, layers: readonly string[] | null): Promise<PlanText> {
  let p = cache.get(key);
  if (!p) {
    p = load(source, imageW, layers).catch((): PlanText => ({ state: "none" }));
    cache.set(key, p);
    // Brak pliku nie zostaje zapamiętany na stałe — może dotrzeć z synchronizacji.
    void p.then((r) => { if (r.state === "none") cache.delete(key); });
    while (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value!);
  }
  return p;
}

export function usePlanText(source: PlanSource | null, imageW: number, layers: readonly string[] | null = null): PlanText {
  const key = !source ? "" : source.kind === "pdf" ? `${source.ref}|${source.page}|${source.pageW}|${imageW}` : `${source.ref}|${imageW}|${layers?.join("") ?? "-"}`;
  const [state, setState] = useState<{ key: string; value: PlanText } | null>(null);

  useEffect(() => {
    if (!source) return;
    let live = true;
    const run = () => void cached(key, source, imageW, layers).then((value) => { if (live) setState({ key, value }); });
    run();
    const off = imageStore.onAdded((hash) => { if (hash === source.ref) run(); });
    return () => { live = false; off(); };
    // `source` zmienia tożsamość przy każdej zmianie analizy — zależy od `key`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  if (!source) return { state: "none" };
  return state?.key === key ? state.value : { state: "loading" };
}
