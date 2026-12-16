import { useEffect, useMemo, useState } from "react";
import { imageStore } from "@/lib/imageStore";
import { decodePlanImage, type PlanImageRef } from "@/lib/plans/planDecode";
import type { Tile } from "@/lib/plans/render/tiles";

/** Oryginał zdekodowany do kafli zwalnia się po tylu ms bez prośby o kafel (oddalenie, koniec oglądania). */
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
  /** Bitmapa kafla o rozmiarze `px` (piksele urządzenia); `null`, gdy źródła nie ma. */
  tile(t: Tile, px: { w: number; h: number }): Promise<ImageBitmap | null>;
  close(): void;
}

/**
 * Kafle z oryginału rastra, gdy podkładem jest kopia robocza: oryginał dekodowany dopiero przy pierwszym kaflu (zwykłe
 * oglądanie nie płaci za duży obraz), potem każdy kafel to wycinek bitmapy (`createImageBitmap` z prostokątem źródła).
 * Po 15 s bez kafli oryginał (do 160 MB przy 40 MP) się zwalnia i przy następnym zbliżeniu dekoduje od nowa.
 */
export function rasterDetail(image: PlanImageRef): DetailSource {
  let original: Promise<ImageBitmap | null> | null = null;
  let idle: ReturnType<typeof setTimeout> | undefined;
  let closed = false;
  const release = () => {
    clearTimeout(idle);
    const was = original;
    original = null;
    void was?.then((b) => b?.close());
  };
  return {
    maxLevel: 0,
    async tile(t, px) {
      clearTimeout(idle);
      idle = setTimeout(release, ORIGINAL_IDLE_MS);
      const decoding = (original ??= decodePlanImage(image).then((b) => (b instanceof ImageBitmap ? b : null), () => null));
      const src = await decoding;
      // Zwolniony w trakcie (zamknięcie albo bezczynność) — bitmapa jest już zamknięta.
      if (!src || closed || original !== decoding) return null;
      return createImageBitmap(src, t.x, t.y, t.w, t.h, { resizeWidth: px.w, resizeHeight: px.h, resizeQuality: "high" });
    },
    close() {
      closed = true;
      release();
    },
  };
}

/** `rasterDetail` na czas edytora; bez obrazu (podkład to już oryginał) — brak kafli. */
export function useRasterDetail(image: PlanImageRef | undefined): DetailSource | undefined {
  const ref = image?.ref, w = image?.w ?? 0, h = image?.h ?? 0;
  const source = useMemo(() => (ref ? rasterDetail({ ref, w, h }) : undefined), [ref, w, h]);
  useEffect(() => () => source?.close(), [source]);
  return source;
}
