import { useEffect, useMemo, useState } from "react";
import { imageStore } from "@/lib/imageStore";
import type { DxfSource, PdfSource, PlanSource } from "@/lib/plans/model";
import { PAPER } from "@/lib/paint/colors";
import { decodePlanImage, type PlanImageRef } from "@/lib/plans/planDecode";
import type { Tile } from "@/lib/plans/render/tiles";

/** Oryginał zdekodowany do kafli zwalnia się (a otwarty PDF czyści pamięć renderu) po tylu ms bez prośby o kafel. */
const ORIGINAL_IDLE_MS = 15_000;

/**
 * Bitmapa do płótna planu (plan końcowy P2) — jak `usePlanImageUrl`, ale zdekodowana raz, żeby klatka przesuwania była
 * samym `drawImage`. `undefined` — wczytywanie, `null` — bajtów nie ma na urządzeniu, `"bad"` — bajty niezgodne z analizą.
 * Bitmapa zamyka się przy zmianie obrazu i wyjściu z edytora. Zależności to klucz i wymiary, nie obiekt — odczyt z Yjs daje
 * nowy obiekt przy każdej zmianie analizy.
 */
export function usePlanBitmap(image: PlanImageRef | undefined): ImageBitmap | null | undefined | "bad" {
  const ref = image?.ref ?? "";
  const w = image?.w ?? 0, h = image?.h ?? 0;
  const key = `${ref}|${w}|${h}`;
  const [state, setState] = useState<{ key: string; value: ImageBitmap | null | "bad" } | null>(null);

  useEffect(() => {
    if (!ref) return;
    let cancelled = false;
    let shown: ImageBitmap | null = null;
    let loading = false;
    /** Bajty dotarły w trakcie wczytywania, które mogło ich jeszcze nie widzieć — po nim wczytać jeszcze raz. */
    let again = false;
    const load = async (): Promise<void> => {
      if (shown) return;
      if (loading) { again = true; return; }
      loading = true;
      let value: ImageBitmap | null | "bad";
      try { value = await decodePlanImage({ ref, w, h }); } catch { value = null; } finally { loading = false; }
      if (cancelled) { if (value instanceof ImageBitmap) value.close(); return; }
      if (value instanceof ImageBitmap) shown = value;
      setState({ key: `${ref}|${w}|${h}`, value });
      if (again && !shown) { again = false; return load(); }
    };
    void load();
    // Bajty dotarły później (synchronizacja) — wczytanie od nowa.
    const off = imageStore.onAdded((hash) => { if (hash === ref && !shown && !cancelled) void load(); });
    return () => { cancelled = true; off(); shown?.close(); };
  }, [ref, w, h]);

  if (!ref) return null;
  // Stan innego (poprzedniego) obrazu nie wycieka — do wczytania nowego jest „wczytywanie”.
  return state?.key === key ? state.value : undefined;
}

/** Źródło ostrych kafli ponad rozdzielczość podkładu (P2: oryginał rastra; P3/P6: strona PDF, wektor DXF). */
export interface DetailSource {
  /** Najwyższy sensowny poziom (`z`): raster — 0 (piksel oryginału), wektor — więcej. */
  maxLevel: number;
  /** Bitmapa kafla o rozmiarze `px` (piksele urządzenia); `null`, gdy źródła nie ma albo `signal` przerwał render. */
  tile(t: Tile, px: { w: number; h: number }, signal?: AbortSignal): Promise<ImageBitmap | null>;
  close(): void;
  /**
   * Kafle zastępują podkład przy każdym powiększeniu (DXF, P6): także oddalony widok idzie z wektora — z ukrytymi
   * warstwami. Podkład zostaje pod spodem, dopóki kafle nie dotrą.
   */
  readonly replacesBase?: boolean;
}

/**
 * Zasób otwierany przy pierwszej prośbie (oryginał rastra, dokument PDF). Po `ORIGINAL_IDLE_MS` bez próśb — `onIdle`
 * (domyślnie zwolnienie). Wynik otwarcia sprzed `reset`/`close` jest zamykany, a nie zapamiętywany: porównanie obietnic
 * działa jak numer pokolenia, więc zwolnienie w trakcie otwierania nie gubi dokumentu.
 */
function lazyResource<T>(open: () => Promise<T | null>, dispose: (v: T) => void, onIdle?: (v: T) => void) {
  let current: Promise<T | null> | null = null;
  let idle: ReturnType<typeof setTimeout> | undefined;
  let closed = false;
  const reset = () => {
    clearTimeout(idle);
    const was = current;
    current = null;
    void was?.then((v) => { if (v) dispose(v); });
  };
  return {
    async get(): Promise<T | null> {
      if (closed) return null;
      clearTimeout(idle);
      const p = (current ??= open().catch(() => null));
      idle = setTimeout(() => {
        if (!onIdle) reset();
        else void p.then((v) => { if (v && current === p) onIdle(v); });
      }, ORIGINAL_IDLE_MS);
      const v = await p;
      return !closed && current === p ? v : null;
    },
    reset,
    close() { closed = true; reset(); },
  };
}

/**
 * Kafle z oryginału rastra, gdy podkładem jest kopia robocza: oryginał dekodowany dopiero przy pierwszym kaflu (zwykłe
 * oglądanie nie płaci za duży obraz), potem każdy kafel to wycinek bitmapy (`createImageBitmap` z prostokątem źródła).
 * Po 15 s bez kafli oryginał (do 160 MB przy 40 MP) się zwalnia i przy następnym zbliżeniu dekoduje od nowa.
 */
export function rasterDetail(image: PlanImageRef): DetailSource {
  const original = lazyResource(() => decodePlanImage(image).then((b) => (b instanceof ImageBitmap ? b : null)), (b) => b.close());
  return {
    maxLevel: 0,
    async tile(t, px) {
      const src = await original.get();
      return src && createImageBitmap(src, t.x, t.y, t.w, t.h, { resizeWidth: px.w, resizeHeight: px.h, resizeQuality: "high" });
    },
    close: original.close,
  };
}

/**
 * Najwyższy poziom kafli z wektora: 2^4 = 16 pikseli urządzenia na piksel obrazu — największe powiększenie widoku (8×,
 * `viewport.ts`) na ekranie o gęstości 2×. Wektor jest ostry przy każdym powiększeniu, więc limit wynika tylko z widoku.
 */
const PDF_LEVEL_MAX = 4;
/** Najwięcej pikseli rastra na punkt PDF (raster 8192 px strony jednocalowej to ok. 114) — większe `k` to obce dane. */
const PDF_K_MAX = 256;
/** Tyle nieudanych renderów z rzędu i kafle idą już tylko z zapasu (do ponownego pojawienia się pliku). */
const PDF_FAILURES_MAX = 3;

type PdfClient = typeof import("@/lib/plans/pdf/pdfClient");

/**
 * Kafle z PDF (P3 planu końcowego): wycinek strony renderowany wprost z wektora w skali kafla — ostry przy każdym
 * powiększeniu, także ponad oryginał rastra. PDF otwiera się przy pierwszym kaflu; po 15 s bezczynności zwalnia tylko
 * pamięć podręczną renderu (`doc.cleanup()`), a zamyka się z edytorem. Kafle renderują się po jednym (worker i tak
 * pracuje po kolei), a `signal` przerywa render, gdy widok się przesunie.
 *
 * Źródło przychodzi z danych synchronizacji, więc przed otwarciem: typ w magazynie, nagłówek PDF i limit rozmiaru; po
 * otwarciu rozmiar strony musi się zgadzać z analizą. Gdy pliku nie ma na urządzeniu (PDF ponad 2 MB nie jedzie do
 * innych urządzeń), nie przechodzi sprawdzeń albo render nie uda się 3 razy z rzędu, kafle idą z `fallback`
 * (oryginał rastra) w jego poziomach. Plik, który dotrze później z synchronizacji, jest podchwytywany.
 */
export function pdfDetail(source: PdfSource, image: { w: number; h: number }, fallback?: DetailSource): DetailSource {
  /** Piksele obrazu (rastra analizy) na punkt PDF — raster to ta strona w tej skali. */
  const k = image.w / source.pageW;
  const badShape = !(k > 0 && k <= PDF_K_MAX) || Math.abs(image.h / source.pageH - k) > k * 0.02;
  /** Kolejne nieudane rendery — pojedynczy błąd (np. brak pamięci na jeden kafel) nie wyłącza PDF na całą sesję. */
  let failures = 0;
  /** PDF-a nie ma albo nie przeszedł sprawdzeń — wtedy poziomy zapasu, nie powiększone wycinki rastra. */
  let missing = false;
  const usable = () => !badShape && !missing && failures < PDF_FAILURES_MAX;
  let client: PdfClient | null = null;
  let queue: Promise<unknown> = Promise.resolve();
  const pdf = lazyResource(async () => {
    const c = (client ??= await import("@/lib/plans/pdf/pdfClient"));
    return c.openSource(source);
  }, ({ doc }) => client?.closePdf(doc), ({ doc }) => { void doc.cleanup().catch(() => {}); });
  // PDF dotarł z synchronizacji po nieudanym otwarciu — następny kafel spróbuje jeszcze raz.
  const off = imageStore.onAdded((hash) => { if (hash === source.ref) { missing = false; failures = 0; pdf.reset(); } });

  /** Kafel z wektora; `undefined` — PDF niedostępny albo zepsuty (wtedy zapas). */
  async function vector(t: Tile, px: { w: number; h: number }, signal?: AbortSignal): Promise<ImageBitmap | null | undefined> {
    const opened = await pdf.get();
    if (!opened || !client) { missing = true; return undefined; }
    const { renderRegion } = client;
    const s = 2 ** t.z;
    const run = queue.then(() => (signal?.aborted ? null : renderRegion(opened.page, k * s, { x: t.x * s, y: t.y * s, w: px.w, h: px.h }, signal)));
    queue = run.catch(() => {});
    try {
      const bmp = await run;
      if (bmp) failures = 0;
      return bmp;
    } catch {
      failures++;
      pdf.reset();
      return undefined;
    }
  }

  return {
    // Bez PDF — poziomy zapasu (raster: tylko z = 0); widok przelicza poziom przy następnej zmianie powiększenia.
    get maxLevel() { return usable() ? PDF_LEVEL_MAX : fallback?.maxLevel ?? 0; },
    async tile(t, px, signal) {
      const own = usable() ? await vector(t, px, signal) : undefined;
      if (own !== undefined || signal?.aborted) return own ?? null;
      return fallback && t.z <= fallback.maxLevel ? fallback.tile(t, px, signal) : null;
    },
    close() {
      off();
      pdf.close();
      fallback?.close();
    },
  };
}

/**
 * Kafle z DXF (P6 planu końcowego): odcinki i teksty rysunku renderowane w skali kafla, bez warstw ukrytych w analizie
 * (`l␁pid`, domyślnie wyłączone i zamrożone w pliku). Rysunek parsuje się w workerze raz na sesję (`loadDxfSource`);
 * bez pliku na urządzeniu albo przy niezgodnym zasięgu — podkład rastrowy i kafle z jego oryginału (`fallback`).
 */
export function dxfDetail(source: DxfSource, image: { w: number; h: number }, hiddenNames: readonly string[] | null, fallback?: DetailSource): DetailSource {
  const k = image.w / source.w;
  let state: "loading" | "ready" | "missing" = "loading";
  let closed = false;
  type Loaded = { r: import("@/lib/plans/dxf/parse").DxfResult; hidden: Set<number>; draw: typeof import("@/lib/plans/dxf/dxfDraw").drawDxf };
  const load: Promise<Loaded | null> = Promise.all([import("@/lib/plans/dxf/dxfClient"), import("@/lib/plans/dxf/dxfDraw")])
    .then(async ([c, d]) => {
      const r = await c.loadDxfSource(source);
      return r ? { r, hidden: d.hiddenLayers(r, hiddenNames), draw: d.drawDxf } : null;
    })
    .catch(() => null);
  void load.then((l) => { state = l ? "ready" : "missing"; });
  return {
    maxLevel: PDF_LEVEL_MAX,
    get replacesBase() { return state !== "missing" && k > 0; },
    async tile(t, px, signal) {
      const l = await load;
      if (closed || signal?.aborted) return null;
      if (!l) return fallback && t.z <= fallback.maxLevel && t.z >= 0 ? fallback.tile(t, px, signal) : null;
      const s = 2 ** t.z;
      const canvas = document.createElement("canvas");
      canvas.width = px.w;
      canvas.height = px.h;
      const ctx = canvas.getContext("2d");
      if (!ctx) return null;
      try {
        ctx.fillStyle = PAPER;
        ctx.fillRect(0, 0, px.w, px.h);
        l.draw(ctx, l.r, l.hidden, { k: k * s, ox: t.x * s, oy: t.y * s, w: px.w, h: px.h }, Math.max(1, Math.min(2, s)));
        return await createImageBitmap(canvas);
      } finally {
        canvas.width = canvas.height = 0;
      }
    },
    close() {
      closed = true;
      fallback?.close();
    },
  };
}

/**
 * Źródło ostrych kafli na czas edytora: PDF, gdy analiza go ma (z oryginałem rastra jako zapasem); bez PDF — oryginał
 * rastra, gdy podkładem jest kopia robocza; inaczej brak kafli (podkład to już oryginał).
 */
export function usePlanDetail(image: PlanImageRef, baseIsWork: boolean, source: PlanSource | null, layers: readonly string[] | null = null): DetailSource | undefined {
  const { ref, w, h } = image;
  const src = !source ? "" : source.kind === "pdf" ? `${source.ref}|${source.page}|${source.pageW}|${source.pageH}` : `${source.ref}|${source.w}|${source.h}|${layers?.join("\u0001") ?? "-"}`;
  const detail = useMemo(() => {
    const raster = baseIsWork ? rasterDetail({ ref, w, h }) : undefined;
    if (source?.kind === "dxf") return dxfDetail(source, { w, h }, layers, raster);
    return source ? pdfDetail(source, { w, h }, raster) : raster;
    // `source` zmienia tożsamość przy każdej zmianie analizy — zależy od `src` (plik, strona, rozmiar).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ref, w, h, baseIsWork, src]);
  useEffect(() => () => detail?.close(), [detail]);
  return detail;
}
