import { isImageRef } from "@/lib/imageStore";

/**
 * Analizator planów hydraulicznych — model danych. Wszystkie współrzędne są w pikselach ORYGINAŁU
 * obrazu (zoom, przesunięcie i kopia robocza ich nie zmieniają). Wartości pochodne (długości, metry,
 * status pomiaru, zestawienie) liczy się przy odczycie, więc ponowna kalibracja ich nie rozjeżdża.
 * Dane od innego urządzenia są niezaufane: każdy odczyt przechodzi przez `clean*`.
 */

export const PLAN_PROJECTS_MAX = 50;
/**
 * Tyle analiz czytamy, pokazujemy i bierzemy do kopii, gdy po scaleniu dwóch urządzeń jest ich ponad `PLAN_PROJECTS_MAX`
 * (audyt B7: nadmiar był ukryty i nie trafiał do kopii). Nowej nadal nie da się wtedy dodać.
 */
export const PLAN_PROJECTS_READ_MAX = 200;
/** Najwyższy numer wersji arkusza (P7). */
export const PLAN_REV_MAX = 999;
export const PLAN_ROUTES_MAX = 500;
export const PLAN_ROUTE_POINTS_MAX = 1000;
export const PLAN_TEXTS_MAX = 1000;
export const PLAN_SYMBOLS_MAX = 1000;
export const PLAN_ITEMS_MAX = 200;
/** „Parter — str. 3”: nazwa analizy z jednej strony wielostronicowego PDF; długa nazwa jest skracana, numer zostaje (PL3). */
export const sheetName = (name: string, page: number): string => {
  const tail = ` — str. ${page}`;
  return name.trim().slice(0, PLAN_NAME_MAX - tail.length).trimEnd() + tail;
};
export const PLAN_NAME_MAX = 80;
export const PLAN_LABEL_MAX = 120;
/** P1 planu rozwoju: ceny jednostkowe zestawienia (zł) — najwięcej pozycji i najwyższa cena. */
export const PLAN_PRICES_MAX = 300;
export const PLAN_PRICE_MAX = 1_000_000;
/** Zapas na docinki w % (rury), 0 = bez zapasu. */
export const PLAN_WASTE_MAX = 50;
/** Największy bok obrazu, jaki przyjmujemy (px); plany z DWG FastView to zrzuty ekranu. */
export const PLAN_IMAGE_SIDE_MAX = 12_000;
/** Największa liczba pikseli (40 MP) — dekodowanie większych grozi brakiem pamięci na telefonie. */
export const PLAN_IMAGE_PIXELS_MAX = 40_000_000;
export const PLAN_FILE_BYTES_MAX = 20 * 1024 * 1024;
/** P3 planu końcowego: PDF z FastView — największy plik i liczba stron (bezpieczeństwo plików z zewnątrz). */
export const PLAN_PDF_BYTES_MAX = 50 * 1024 * 1024;
export const PLAN_PDF_PAGES_MAX = 300;
/** Największy bok strony PDF w punktach (limit specyfikacji: 200 cali). */
const PDF_PAGE_SIDE_MAX = 14_400;

export type PlanStatus = "draft" | "active" | "done";
const PLAN_STATUSES: readonly PlanStatus[] = ["draft", "active", "done"];

export type PlanImageType = "image/png" | "image/jpeg" | "image/webp";
const PLAN_IMAGE_TYPES: readonly PlanImageType[] = ["image/png", "image/jpeg", "image/webp"];

/** Obraz w `imageStore`: klucz, typ, rozmiar i wymiary w pikselach. */
export interface PlanImage {
  ref: string;
  type: PlanImageType;
  size: number;
  w: number;
  h: number;
}

export interface AnalysisProject {
  id: string;
  name: string;
  /** Budowa z działu Praca (`SiteCard.id`), jeśli analiza do niej należy. */
  siteId?: string;
  /** Zapas na docinki w % do metrów rur w kosztach (P1 planu rozwoju); brak = 0. */
  wastePct?: number;
  /**
   * Seria wersji tego samego arkusza (P7 planu końcowego): id pierwszej analizy serii i numer wersji (1, 2, …). Proste
   * pola — starsza wersja zachowuje je przy zapisie projektu (`mergeStored`).
   */
  series?: string;
  rev?: number;
  /** Oryginał — pomiary i współrzędne zawsze w jego układzie. */
  image: PlanImage;
  /** Kopia robocza (mniejsza) do wyświetlania i synchronizacji, gdy oryginał jest duży. */
  work?: PlanImage;
  status: PlanStatus;
  createdAt: number;
  updatedAt: number;
}

export interface PlanPoint { x: number; y: number }

/** Kalibracja: dwa punkty na obrazie i ich znana odległość w metrach. */
export interface PlanCalibration {
  a: PlanPoint;
  b: PlanPoint;
  meters: number;
  at: number;
}

/**
 * Instalacje elektryczne (E9 planu elektryka). W zapisie idą jako `system: "other"` z polem `sys`, żeby starsza wersja
 * pokazała „Inna” i nie zgubiła rodzaju przy edycji (`storedRoute`, `storedSymbol`, `storedColors`).
 */
const ELECTRIC_SYSTEMS = ["power", "data"] as const;
type ElectricSystem = (typeof ELECTRIC_SYSTEMS)[number];
export type SystemType = "cold" | "hot" | "heating" | "sewage" | ElectricSystem | "other" | "unknown";
export const SYSTEM_TYPES: readonly SystemType[] = ["cold", "hot", "heating", "sewage", ...ELECTRIC_SYSTEMS, "other", "unknown"];
export const isElectricSystem = (s: SystemType | undefined): s is ElectricSystem => ELECTRIC_SYSTEMS.includes(s as ElectricSystem);
export const PLAN_CABLE_MAX = 60;

export interface PipeRoute {
  id: string;
  system: SystemType;
  diameterMm?: number;
  /** Rodzaj przewodu trasy elektrycznej („Przewód YDYp 3×2,5”); rura go nie ma, a przewód nie ma średnicy. */
  cable?: string;
  /** Płaska lista współrzędnych `[x0, y0, x1, y1, …]` w pikselach oryginału. */
  pts: number[];
  source: "manual" | "auto";
  /** Pewność propozycji automatycznej (0–1); trasa ręczna jej nie ma. */
  confidence?: number;
  verified: boolean;
  /** Długość szacunkowa (np. trasa poprowadzona „na oko”) — w zestawieniu osobno od potwierdzonych. */
  estimate?: boolean;
  label?: string;
  at: number;
}

export interface DetectedText {
  id: string;
  /** Tekst odczytany przez OCR, bez zmian. */
  raw: string;
  /** Tekst po normalizacji albo poprawce użytkownika. */
  text: string;
  /** Prostokąt `[x, y, w, h]` w pikselach oryginału. */
  box: [number, number, number, number];
  confidence: number;
  verified: boolean;
  at: number;
}

/** Symbole elektryczne (E9). W zapisie `type: "other"` z polem `el` — z tego samego powodu co instalacje. */
const ELECTRIC_SYMBOLS = ["socket", "socketDouble", "socketIp44", "socket400", "socketRj45", "switch", "switchDouble", "switchStair", "light", "motion", "junction", "board", "charger"] as const;
type ElectricSymbol = (typeof ELECTRIC_SYMBOLS)[number];
export type SymbolType = "outlet" | "valve" | "manifold" | "elbow" | "tee" | "riser" | ElectricSymbol | "other";
export const SYMBOL_TYPES: readonly SymbolType[] = ["outlet", "valve", "manifold", "elbow", "tee", "riser", ...ELECTRIC_SYMBOLS, "other"];
export const isElectricSymbol = (t: SymbolType): t is ElectricSymbol => ELECTRIC_SYMBOLS.includes(t as ElectricSymbol);

export interface DetectedSymbol {
  id: string;
  type: SymbolType;
  x: number;
  y: number;
  system?: SystemType;
  confidence?: number;
  /** Dodany ręcznie (nie z rozpoznawania). */
  manual: boolean;
  verified: boolean;
  at: number;
}

export type MaterialUnit = "m" | "szt";

/** Ręczna pozycja zestawienia (wiersze z tras i symboli liczone są przy odczycie). */
export interface MaterialItem {
  id: string;
  category: string;
  description: string;
  system?: SystemType;
  diameterMm?: number;
  quantity: number;
  unit: MaterialUnit;
  verified: boolean;
  at: number;
}

const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const str = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
const isId = (v: unknown): v is string => typeof v === "string" && v.length > 0 && v.length <= 64 && /^[\w-]+$/.test(v);
const oneOf = <T extends string>(list: readonly T[], v: unknown, fallback: T): T => (list.includes(v as T) ? (v as T) : fallback);
/** Instalacja z zapisu: `sys` liczy się tylko przy „Inna” — starsza wersja, która zmieniła instalację, zostawia stare `sys`. */
const readSystem = (raw: { system?: unknown; sys?: unknown }): SystemType | undefined =>
  raw.system === "other" && isElectricSystem(raw.sys as SystemType) ? (raw.sys as SystemType) : SYSTEM_TYPES.includes(raw.system as SystemType) ? (raw.system as SystemType) : undefined;
const storeSystem = <T extends { system?: SystemType }>(e: T): T => (isElectricSystem(e.system) ? { ...e, system: "other", sys: e.system } : e);
const unit01 = (v: unknown) => (num(v) ? Math.min(1, Math.max(0, v)) : undefined);
/** Współrzędna z dokładnością 0,1 px, w granicach obrazu z zapasem (punkt tuż za krawędzią jest w porządku). */
const coord = (v: unknown) => (num(v) && Math.abs(v) <= PLAN_IMAGE_SIDE_MAX * 2 ? Math.round(v * 10) / 10 : null);
/** Średnica rury w mm: typowe 10–1000. */
export const cleanDiameter = (v: unknown) => (num(v) && v >= 6 && v <= 1000 ? Math.round(v * 10) / 10 : undefined);

export const isPlanId = isId;

/** Ceny jednostkowe zestawienia: klucz materiału (`costs.ts`, `priceKey*`) → zł za m albo szt. */
export type PlanPrices = Record<string, number>;

/** Ceny z dowolnego zapisu: klucz do 160 znaków, cena 0 < x ≤ milion, do 2 miejsc; najwyżej `PLAN_PRICES_MAX`. */
export function cleanPrices(raw: unknown): PlanPrices {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out: PlanPrices = {};
  let n = 0;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (n >= PLAN_PRICES_MAX) break;
    if (typeof k !== "string" || k.length === 0 || k.length > 160 || !num(v) || v <= 0 || v > PLAN_PRICE_MAX) continue;
    out[k] = Math.round(v * 100) / 100;
    n++;
  }
  return out;
}

export function cleanPlanImage(raw: unknown): PlanImage | undefined {
  const i = raw as Partial<PlanImage> | null;
  if (!i || typeof i !== "object" || typeof i.ref !== "string" || !isImageRef(i.ref)) return undefined;
  if (!PLAN_IMAGE_TYPES.includes(i.type as PlanImageType)) return undefined;
  if (!num(i.w) || !num(i.h) || i.w < 1 || i.h < 1 || i.w > PLAN_IMAGE_SIDE_MAX || i.h > PLAN_IMAGE_SIDE_MAX || i.w * i.h > PLAN_IMAGE_PIXELS_MAX) return undefined;
  return { ref: i.ref, type: i.type as PlanImageType, size: num(i.size) && i.size >= 0 ? Math.round(i.size) : 0, w: Math.round(i.w), h: Math.round(i.h) };
}

/**
 * Źródło wektorowe analizy (P3 planu końcowego) — osobny klucz `x␁pid`, nie pole projektu: starsza wersja zgubiłaby
 * obiekt przy zapisie projektu (`pickExtra` przyjmuje tylko proste wartości), a klucza `x` nie zna i go pomija.
 * Raster `image` (i `work`) to ta strona wyrenderowana w skali `image.w / pageW` — wszystkie współrzędne zostają w jego pikselach.
 */
export type PlanSource = PdfSource | DxfSource;

export interface PdfSource {
  kind: "pdf";
  /** Bajty pliku w `imageStore` (typ `application/pdf`). */
  ref: string;
  size: number;
  /** Strona (od 1) i liczba stron pliku. */
  page: number;
  pages: number;
  /** Rozmiar strony w punktach PDF, po obrocie strony. */
  pageW: number;
  pageH: number;
}

const int = (v: unknown, min: number, max: number): v is number => num(v) && Number.isInteger(v) && v >= min && v <= max;

/**
 * Źródło DXF (P6 planu końcowego): plik w magazynie i zasięg rysunku w jednostkach rysunku (`minX`, `minY`, `w`, `h`).
 * Raster analizy to zasięg w skali `image.w / w`, z osią Y w dół (`y_px = (minY + h − y) · k`). `units` — `$INSUNITS`.
 */
export interface DxfSource {
  kind: "dxf";
  ref: string;
  size: number;
  minX: number;
  minY: number;
  w: number;
  h: number;
  units: number;
}

/** Największy plik DXF (tekst — większy niż PDF tego samego rysunku). */
export const PLAN_DXF_BYTES_MAX = 80 * 1024 * 1024;
const WORLD_MAX = 1e9;

function cleanDxfSource(s: Partial<DxfSource>): DxfSource | null {
  if (typeof s.ref !== "string" || !isImageRef(s.ref)) return null;
  if (![s.minX, s.minY, s.w, s.h].every((v) => num(v) && Math.abs(v) <= WORLD_MAX) || !(s.w! > 0) || !(s.h! > 0)) return null;
  const size = num(s.size) && s.size >= 0 && s.size <= PLAN_DXF_BYTES_MAX ? Math.round(s.size) : 0;
  const units = int(s.units, 0, 30) ? s.units : 0;
  return { kind: "dxf", ref: s.ref, size, minX: s.minX!, minY: s.minY!, w: s.w!, h: s.h!, units };
}

export function cleanSource(raw: unknown): PlanSource | null {
  const any = raw as { kind?: unknown } | null;
  if (any && typeof any === "object" && any.kind === "dxf") return cleanDxfSource(any as Partial<DxfSource>);
  const s = raw as Partial<PdfSource> | null;
  if (!s || typeof s !== "object" || s.kind !== "pdf" || typeof s.ref !== "string" || !isImageRef(s.ref)) return null;
  if (!int(s.pages, 1, PLAN_PDF_PAGES_MAX) || !int(s.page, 1, s.pages)) return null;
  if (!num(s.pageW) || !num(s.pageH) || s.pageW < 1 || s.pageH < 1 || s.pageW > PDF_PAGE_SIDE_MAX || s.pageH > PDF_PAGE_SIDE_MAX) return null;
  const size = num(s.size) && s.size >= 0 && s.size <= PLAN_PDF_BYTES_MAX ? Math.round(s.size) : 0;
  return { kind: "pdf", ref: s.ref, size, page: s.page, pages: s.pages, pageW: s.pageW, pageH: s.pageH };
}

export function cleanProject(raw: unknown): AnalysisProject | null {
  const p = raw as Partial<AnalysisProject> | null;
  if (!p || typeof p !== "object" || !isId(p.id)) return null;
  const image = cleanPlanImage(p.image);
  if (!image) return null;
  const work = cleanPlanImage(p.work);
  const createdAt = num(p.createdAt) && p.createdAt > 0 ? p.createdAt : 0;
  return {
    id: p.id,
    name: str(p.name, PLAN_NAME_MAX) || "Plan bez nazwy",
    ...(isId(p.siteId) ? { siteId: p.siteId } : {}),
    ...(num(p.wastePct) && p.wastePct >= 1 && p.wastePct <= PLAN_WASTE_MAX ? { wastePct: Math.round(p.wastePct) } : {}),
    ...(isId(p.series) ? { series: p.series } : {}),
    ...(int(p.rev, 1, PLAN_REV_MAX) ? { rev: p.rev } : {}),
    image,
    ...(work ? { work } : {}),
    status: oneOf(PLAN_STATUSES, p.status, "draft"),
    createdAt,
    updatedAt: num(p.updatedAt) && p.updatedAt >= createdAt ? p.updatedAt : createdAt,
  };
}

function cleanPoint(raw: unknown): PlanPoint | null {
  const p = raw as Partial<PlanPoint> | null;
  const x = coord(p?.x), y = coord(p?.y);
  return x === null || y === null ? null : { x, y };
}

export function cleanCalibration(raw: unknown): PlanCalibration | null {
  const c = raw as Partial<PlanCalibration> | null;
  if (!c || typeof c !== "object") return null;
  const a = cleanPoint(c.a), b = cleanPoint(c.b);
  if (!a || !b || !num(c.meters) || c.meters <= 0 || c.meters > 10_000) return null;
  return { a, b, meters: c.meters, at: num(c.at) ? c.at : 0 };
}

export function cleanRoute(raw: unknown): PipeRoute | null {
  const r = raw as Partial<PipeRoute> | null;
  if (!r || typeof r !== "object" || !isId(r.id) || !Array.isArray(r.pts)) return null;
  const pts: number[] = [];
  for (let i = 0; i + 1 < r.pts.length && pts.length < PLAN_ROUTE_POINTS_MAX * 2; i += 2) {
    const x = coord(r.pts[i]), y = coord(r.pts[i + 1]);
    if (x === null || y === null) return null;
    pts.push(x, y);
  }
  if (pts.length < 4) return null;
  const system = readSystem(r) ?? "unknown";
  const electric = isElectricSystem(system);
  const diameterMm = electric ? undefined : cleanDiameter(r.diameterMm);
  const cable = electric ? str(r.cable, PLAN_CABLE_MAX) : "";
  const confidence = unit01(r.confidence);
  const label = str(r.label, PLAN_LABEL_MAX);
  return {
    id: r.id,
    system,
    ...(diameterMm !== undefined ? { diameterMm } : {}),
    ...(cable ? { cable } : {}),
    pts,
    source: r.source === "auto" ? "auto" : "manual",
    ...(confidence !== undefined ? { confidence } : {}),
    verified: r.verified === true,
    ...(r.estimate === true ? { estimate: true } : {}),
    ...(label ? { label } : {}),
    at: num(r.at) ? r.at : 0,
  };
}

/** Trasa w kształcie do zapisu, czytelnym też dla starszej wersji. */
export const storedRoute = (r: PipeRoute): PipeRoute => storeSystem(r);

export function cleanText(raw: unknown): DetectedText | null {
  const t = raw as Partial<DetectedText> | null;
  if (!t || typeof t !== "object" || !isId(t.id) || !Array.isArray(t.box) || t.box.length !== 4) return null;
  const box = t.box.map(coord);
  if (box.some((v) => v === null) || (box[2] as number) <= 0 || (box[3] as number) <= 0) return null;
  const text = str(t.text, PLAN_LABEL_MAX);
  if (!text) return null;
  return {
    id: t.id,
    raw: str(t.raw, PLAN_LABEL_MAX),
    text,
    box: box as [number, number, number, number],
    confidence: unit01(t.confidence) ?? 0,
    verified: t.verified === true,
    at: num(t.at) ? t.at : 0,
  };
}

export function cleanSymbol(raw: unknown): DetectedSymbol | null {
  const s = raw as Partial<DetectedSymbol> | null;
  if (!s || typeof s !== "object" || !isId(s.id)) return null;
  const x = coord(s.x), y = coord(s.y);
  if (x === null || y === null) return null;
  const confidence = unit01(s.confidence);
  const el = (s as { el?: unknown }).el as SymbolType;
  const type = s.type === "other" && isElectricSymbol(el) ? el : oneOf(SYMBOL_TYPES, s.type, "other");
  // Instalacja symbolu elektrycznego wynika z rodzaju (`SYMBOL_META`), więc osobno się jej nie trzyma.
  const system = isElectricSymbol(type) ? undefined : readSystem(s);
  return {
    id: s.id,
    type,
    x, y,
    ...(system ? { system } : {}),
    ...(confidence !== undefined ? { confidence } : {}),
    manual: s.manual === true,
    verified: s.verified === true,
    at: num(s.at) ? s.at : 0,
  };
}

/** Symbol w kształcie do zapisu, czytelnym też dla starszej wersji. */
export const storedSymbol = (s: DetectedSymbol): DetectedSymbol => {
  const e = storeSystem(s);
  return isElectricSymbol(e.type) ? ({ ...e, type: "other", el: e.type } as DetectedSymbol) : e;
};

export function cleanItem(raw: unknown): MaterialItem | null {
  const i = raw as Partial<MaterialItem> | null;
  if (!i || typeof i !== "object" || !isId(i.id)) return null;
  const description = str(i.description, PLAN_LABEL_MAX);
  if (!description || !num(i.quantity) || i.quantity < 0 || i.quantity > 100_000) return null;
  const diameterMm = cleanDiameter(i.diameterMm);
  return {
    id: i.id,
    category: str(i.category, 40) || "inne",
    description,
    ...(SYSTEM_TYPES.includes(i.system as SystemType) ? { system: i.system as SystemType } : {}),
    ...(diameterMm !== undefined ? { diameterMm } : {}),
    quantity: Math.round(i.quantity * 100) / 100,
    unit: i.unit === "szt" ? "szt" : "m",
    verified: i.verified === true,
    at: num(i.at) ? i.at : 0,
  };
}

/** Kolor warstwy na planie → rodzaj instalacji (per analiza; pipeta w propozycjach tras). */
export interface PlanColor {
  hex: string;
  system: SystemType;
}

const PLAN_COLORS_MAX = 12;

export function cleanColors(raw: unknown): PlanColor[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: PlanColor[] = [];
  for (const c of raw as Partial<PlanColor>[]) {
    const hex = typeof c?.hex === "string" && /^#[0-9a-f]{6}$/i.test(c.hex) ? c.hex.toLowerCase() : null;
    const system = c ? readSystem(c) : undefined;
    if (!hex || seen.has(hex) || !system) continue;
    seen.add(hex);
    out.push({ hex, system });
    if (out.length >= PLAN_COLORS_MAX) break;
  }
  return out;
}

/** Kolory warstw w kształcie do zapisu, czytelnym też dla starszej wersji. */
export const storedColors = (list: readonly PlanColor[]): PlanColor[] => list.map(storeSystem);

/**
 * Znacznik na planie (plan końcowy P4/P5, klucz `a␁pid␁id`): zapisany pomiar, a od P5 pinezka, chmurka, strzałka
 * i tekst. Punkty w pikselach oryginału jak trasy. Starsza wersja klucz `a` pomija (nie zna rodzaju encji).
 */
export const MARK_TYPES = ["measure", "pin", "cloud", "arrow", "text"] as const;
export type MarkType = (typeof MARK_TYPES)[number];
/** Rodzaj pomiaru: odcinek, ścieżka (suma odcinków), pole z obwodem, kąt w środkowym punkcie. */
export const MEASURE_SHAPES = ["length", "path", "area", "angle"] as const;
export type MeasureShape = (typeof MEASURE_SHAPES)[number];
/** Kolor z tokenów motywu (nazwa, nie hex) — P5. */
export const MARK_COLORS = ["primary", "danger", "warning", "success", "info"] as const;
export type MarkColor = (typeof MARK_COLORS)[number];
export const PLAN_MARKS_MAX = 500;
export const PLAN_MARK_POINTS_MAX = 200;
export const PLAN_MARK_TEXT_MAX = 200;

export interface PlanMark {
  id: string;
  type: MarkType;
  /** `[x0, y0, x1, y1, …]` w pikselach oryginału. */
  pts: number[];
  shape?: MeasureShape;
  text?: string;
  color?: MarkColor;
  /** Pinezka powiązana z wpisem Dziennika (P5) — tylko identyfikator. */
  entryId?: string;
  at: number;
}

const MIN_POINTS: Record<MeasureShape, number> = { length: 2, path: 2, area: 3, angle: 3 };

export function cleanMark(raw: unknown): PlanMark | null {
  const m = raw as Partial<PlanMark> | null;
  if (!m || typeof m !== "object" || !isId(m.id) || !MARK_TYPES.includes(m.type as MarkType)) return null;
  if (!Array.isArray(m.pts) || m.pts.length < 2 || m.pts.length % 2 !== 0 || m.pts.length > PLAN_MARK_POINTS_MAX * 2) return null;
  const pts: number[] = [];
  for (const v of m.pts) { const c = coord(v); if (c === null) return null; pts.push(c); }
  const type = m.type as MarkType;
  const shape = type === "measure" ? oneOf(MEASURE_SHAPES, m.shape, "length") : undefined;
  if (shape && pts.length / 2 < MIN_POINTS[shape]) return null;
  if (shape === "length" || shape === "angle") pts.length = MIN_POINTS[shape] * 2;
  const text = str(m.text, PLAN_MARK_TEXT_MAX);
  return {
    id: m.id,
    type,
    pts,
    ...(shape ? { shape } : {}),
    ...(text ? { text } : {}),
    ...(MARK_COLORS.includes(m.color as MarkColor) ? { color: m.color as MarkColor } : {}),
    ...(typeof m.entryId === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(m.entryId) ? { entryId: m.entryId } : {}),
    at: num(m.at) ? m.at : 0,
  };
}

/** Ukryte warstwy DXF analizy (`l␁pid`, P6): nazwy warstw; brak klucza — domyślne z pliku (wyłączone i zamrożone ukryte). */
export const PLAN_LAYERS_MAX = 2000;
export function cleanLayers(raw: unknown): string[] | null {
  const l = raw as { hidden?: unknown } | null;
  if (!l || typeof l !== "object" || !Array.isArray(l.hidden)) return null;
  const out = new Set<string>();
  for (const v of l.hidden) {
    if (out.size >= PLAN_LAYERS_MAX) break;
    if (typeof v === "string" && v.length > 0 && v.length <= 255) out.add(v);
  }
  return [...out];
}

/**
 * Wyrównanie do porównania (P7, klucz `v␁pid`): macierz `[a, b, c, d, e, f]` z pikseli obrazu analizy `to` do pikseli
 * obrazu tej analizy (x' = a·x + c·y + e, y' = b·x + d·y + f). Podobieństwo (obrót, skala, przesunięcie) z dwóch par
 * punktów albo dopasowanie rozmiaru. Brak — tożsamość przy tym samym rozmiarze obrazu, inaczej dopasowanie szerokości.
 */
export interface PlanAlign {
  to: string;
  m: [number, number, number, number, number, number];
}

export function cleanAlign(raw: unknown): PlanAlign | null {
  const a = raw as Partial<PlanAlign> | null;
  if (!a || typeof a !== "object" || !isId(a.to) || !Array.isArray(a.m) || a.m.length !== 6) return null;
  if (!a.m.every((v) => num(v) && Math.abs(v) <= 1e6)) return null;
  const det = a.m[0] * a.m[3] - a.m[1] * a.m[2];
  // Skala między 1/100 a 100 — inaczej to nie jest ten sam arkusz, tylko zepsute dane.
  if (!(Math.abs(det) >= 1e-4 && Math.abs(det) <= 1e4)) return null;
  return { to: a.to, m: [a.m[0], a.m[1], a.m[2], a.m[3], a.m[4], a.m[5]] };
}

/**
 * Mapowanie nazw bloków DXF na rodzaje symboli (P8 planu końcowego, klucz `b␁pid`): „ZAWOR_KUL” → zawór. Zapisane
 * w analizie, żeby „Wstaw symbole” przy kolejnej wersji rysunku znało wybór.
 */
export const PLAN_BLOCK_MAP_MAX = 500;
export function cleanBlockMap(raw: unknown): Record<string, SymbolType> | null {
  const m = (raw as { map?: unknown } | null)?.map;
  if (!m || typeof m !== "object" || Array.isArray(m)) return null;
  const out: Record<string, SymbolType> = {};
  let n = 0;
  for (const [k, v] of Object.entries(m as Record<string, unknown>)) {
    if (n >= PLAN_BLOCK_MAP_MAX) break;
    if (k.length < 1 || k.length > 255 || k === "__proto__" || !SYMBOL_TYPES.includes(v as SymbolType)) continue;
    out[k] = v as SymbolType;
    n++;
  }
  return out;
}
