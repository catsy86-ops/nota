import type { Rect } from "../tiles";
import type { Viewport } from "../viewport";

export type { Rect };

/**
 * Kafle planu (plan końcowy P2): czysta logika siatki i pamięci podręcznej, bez DOM. Podkład (kopia robocza albo
 * podgląd rastrowy PDF/DXF) rysuje się zawsze; kafle 512 px dochodzą dopiero, gdy powiększenie przekracza jego
 * rozdzielczość — z oryginału (P2), a w P3/P6 z wektora.
 *
 * Poziom `z`: kafel ma rozdzielczość 2^z pikseli urządzenia na piksel obrazu (oryginału). `z = 0` — piksel w piksel
 * z oryginałem; wyżej rastra nie ma sensu, bo oryginał nie ma więcej szczegółów.
 */
export const TILE_PX = 512;

export interface TileKey { z: number; col: number; row: number }
/** Kafel: klucz i prostokąt w pikselach obrazu (przycięty do obrazu — ostatnia kolumna i wiersz bywają węższe). */
export interface Tile extends TileKey, Rect {}

export const tileId = (t: TileKey): string => `${t.z}/${t.col}/${t.row}`;

/** Ile pikseli obrazu obejmuje bok kafla na poziomie `z`. */
export const tileSpan = (z: number): number => TILE_PX / 2 ** z;

/**
 * Poziom dla skali urządzenia (`scale × devicePixelRatio`): najmniejszy, którego kafle nie są rozmyte przy tej skali,
 * najwyżej `maxLevel`.
 */
export function levelFor(deviceScale: number, maxLevel = 0): number {
  // `+ 0` zamienia -0 (z `ceil` małej liczby ujemnej) na 0 — klucz kafla „-0/…” nie trafiłby w pamięć.
  return Math.min(maxLevel, Math.ceil(Math.log2(Math.max(deviceScale, 1e-6)) - 1e-9)) + 0;
}

/**
 * Czy kafle mają sens: rozdzielczość poziomu musi być wyraźnie większa od podkładu (`baseRes` — piksele podkładu na
 * piksel obrazu), inaczej kafel byłby tak samo rozmyty jak podkład.
 */
export function needsDetail(deviceScale: number, baseRes: number, maxLevel = 0): boolean {
  return deviceScale > baseRes * 1.05 && 2 ** levelFor(deviceScale, maxLevel) > baseRes * 1.05;
}

/** Widoczna część obrazu w jego pikselach (część wspólna okna i obrazu); `null`, gdy obraz jest poza oknem. */
export function visibleRect(v: Viewport, viewW: number, viewH: number, imageW: number, imageH: number): Rect | null {
  const x0 = Math.max(0, -v.tx / v.scale), y0 = Math.max(0, -v.ty / v.scale);
  const x1 = Math.min(imageW, (viewW - v.tx) / v.scale), y1 = Math.min(imageH, (viewH - v.ty) / v.scale);
  return x1 > x0 && y1 > y0 ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null;
}

/**
 * Źródło ostrych kafli (PDF, DXF, oryginał rastra) — bez zależności od komponentów; pełny typ to `DetailSource`.
 * `render` rysuje dowolny prostokąt obrazu w dowolnej skali: kafel siatki to `render(t, 2 ** t.z, tilePixels(t))`,
 * eksport (Fala 0.2) bierze własną siatkę w pikselach wyniku — bez udawania poziomu `z` ułamkiem.
 */
export interface TileSource {
  /** Najwyższy sensowny poziom (`z`): raster — 0 (piksel oryginału), wektor — więcej. */
  maxLevel: number;
  /**
   * Bitmapa `px` (piksele wyniku) z prostokąta `region` obrazu w skali `scale` (piksele wyniku na piksel obrazu); `null`,
   * gdy źródła nie ma, skala przekracza jego rozdzielczość albo `signal` przerwał render.
   */
  render(region: Rect, scale: number, px: { w: number; h: number }, signal?: AbortSignal): Promise<ImageBitmap | null>;
  /** Kafle zastępują podkład przy każdym powiększeniu (DXF). */
  readonly replacesBase?: boolean;
}

/**
 * Kafle źródła `src` dla klatki w skali urządzenia `k` albo `null`, gdy wystarcza podkład (`baseRes` — piksele podkładu
 * na piksel obrazu). Ta sama zasada dla podkładu planu i lupy (Fala 0.1).
 */
export function detailTiles(src: Pick<TileSource, "maxLevel" | "replacesBase"> | undefined, k: number, rect: Rect | null, baseRes: number, imageW: number, imageH: number): Tile[] | null {
  if (!src || !rect || !(src.replacesBase || needsDetail(k, baseRes, src.maxLevel))) return null;
  return tilesFor(levelFor(k, src.maxLevel), rect, imageW, imageH);
}

/** Kwadrat o boku `span` pikseli obrazu wokół `at`, przycięty do obrazu — wycinek lupy; `null` poza obrazem. */
export function lensRect(at: { x: number; y: number }, span: number, imageW: number, imageH: number): Rect | null {
  const x0 = Math.max(0, at.x - span / 2), y0 = Math.max(0, at.y - span / 2);
  const x1 = Math.min(imageW, at.x + span / 2), y1 = Math.min(imageH, at.y + span / 2);
  return x1 > x0 && y1 > y0 ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null;
}

/**
 * Kafle poziomu `z` pokrywające `rect` (w pikselach obrazu), wierszami — do rysowania kolejność nie ma znaczenia. `span` —
 * bok kafla w pikselach obrazu (domyślnie kafel 512 px; eksport bierze większe, Fala 0.2).
 */
export function tilesFor(z: number, rect: Rect, imageW: number, imageH: number, span = tileSpan(z)): Tile[] {
  const c0 = Math.max(0, Math.floor(rect.x / span)), r0 = Math.max(0, Math.floor(rect.y / span));
  const c1 = Math.min(Math.ceil(imageW / span), Math.ceil((rect.x + rect.w) / span));
  const r1 = Math.min(Math.ceil(imageH / span), Math.ceil((rect.y + rect.h) / span));
  const out: Tile[] = [];
  for (let row = r0; row < r1; row++) {
    for (let col = c0; col < c1; col++) {
      const x = col * span, y = row * span;
      out.push({ z, col, row, x, y, w: Math.min(span, imageW - x), h: Math.min(span, imageH - y) });
    }
  }
  return out;
}

/** Kafle od środka `rect` — kolejka pobierania: najpierw to, na co patrzy użytkownik. */
export function centerFirst(tiles: readonly Tile[], rect: Rect): Tile[] {
  const cx = rect.x + rect.w / 2, cy = rect.y + rect.h / 2;
  return tiles
    .map((t) => ({ t, d: (t.x + t.w / 2 - cx) ** 2 + (t.y + t.h / 2 - cy) ** 2 }))
    .sort((a, b) => a.d - b.d)
    .map((e) => e.t);
}

/** Rozmiar bitmapy kafla w pikselach urządzenia. */
export const tilePixels = (t: Tile): { w: number; h: number } => ({ w: Math.max(1, Math.ceil(t.w * 2 ** t.z)), h: Math.max(1, Math.ceil(t.h * 2 ** t.z)) });

/** Kafel poziomu niżej (dwa razy mniejsza rozdzielczość), który zawiera dany, z lewym górnym rogiem w pikselach obrazu — zastępstwo w trakcie gestu. */
export function parentOf(t: TileKey): TileKey & { x: number; y: number } {
  const z = t.z - 1, col = t.col >> 1, row = t.row >> 1, span = tileSpan(z);
  return { z, col, row, x: col * span, y: row * span };
}

/**
 * LRU z limitem liczby i bajtów. `onEvict` zwalnia pamięć (bitmapa: `close()`, płótno: `width = 0`) — przy wyrzuceniu,
 * nadpisaniu i `clear()`.
 */
export class TileCache<T> {
  private map = new Map<string, { value: T; bytes: number }>();
  private total = 0;
  constructor(private readonly maxCount: number, private readonly maxBytes: number, private readonly onEvict: (value: T) => void = () => {}) {}

  get size(): number { return this.map.size; }
  get bytes(): number { return this.total; }

  get(id: string): T | undefined {
    const hit = this.map.get(id);
    if (!hit) return undefined;
    this.map.delete(id);
    this.map.set(id, hit);
    return hit.value;
  }

  /** Bez zmiany kolejności — do rysowania zastępstw, które nie powinny odświeżać się w LRU. */
  peek(id: string): T | undefined { return this.map.get(id)?.value; }

  set(id: string, value: T, bytes: number): void {
    const old = this.map.get(id);
    if (old) { this.map.delete(id); this.total -= old.bytes; if (old.value !== value) this.onEvict(old.value); }
    this.map.set(id, { value, bytes });
    this.total += bytes;
    for (const [key, e] of this.map) {
      if (this.map.size <= this.maxCount && this.total <= this.maxBytes) break;
      if (key === id) continue;
      this.map.delete(key);
      this.total -= e.bytes;
      this.onEvict(e.value);
    }
  }

  clear(): void {
    for (const e of this.map.values()) this.onEvict(e.value);
    this.map.clear();
    this.total = 0;
  }
}
