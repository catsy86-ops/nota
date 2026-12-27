import { cleanAuthor } from "./companyPrefs";
import { BASE_TRADE, findPointType, OTHER_POINT, pointTypeTrade, TRADE_IDS, tradePack } from "./trades/registry";
import type { PointType, RoomTemplate, TradeId } from "./trades/types";

/**
 * Punkty w pomieszczeniach budowy (H2.1, plan 2026-10-29): pomieszczenie (Łazienka parter, Kuchnia)
 * z punktami — typ, strony (zimna, ciepła, kanalizacja), wysokość i stan w trzech krokach, np. podejście → próba →
 * biały montaż (decyzja właściciela 2026-10-29) albo kabel → osprzęt → pomiar. Typy, szablony pomieszczeń i nazwy
 * są w paczkach branż (`trades/`), a jedna budowa może mieć punkty z kilku; klucze stron i kroków są tutaj, bo
 * zapisują się w danych. Zapis w Yjs w `yPoints.ts`, akcje w `pointsStore.ts`.
 */

export type PointSide = "z" | "c" | "k";
const POINT_SIDES: readonly PointSide[] = ["z", "c", "k"];
const POINTS = tradePack().points;

/** Kroki punktu w kolejności; stan punktu to liczba zrobionych kroków od początku (0–3). */
export const POINT_STEPS = ["podejscie", "proba", "montaz"] as const;
export type PointStep = (typeof POINT_STEPS)[number];
/** Branża punktu: z jego rodzaju, a „Inny” bierze ją z budowy. */
const stepTrade = (typeId: string, siteTrade: TradeId): TradeId => pointTypeTrade(typeId) ?? siteTrade;
/** Nazwa kroku punktu: „podejście” przy umywalce, „kabel” przy gnieździe. */
export const stepLabel = (step: PointStep, typeId: string, siteTrade: TradeId = BASE_TRADE): string => tradePack(stepTrade(typeId, siteTrade)).points.stepLabel[step];

const OTHER_TYPE: PointType = findPointType(OTHER_POINT)!;
export const pointType = (id: string): PointType => findPointType(id) ?? OTHER_TYPE;
/** Rodzaje punktów wszystkich branż, w kolejności paczek; „Inny” raz, na końcu. */
export const ALL_POINT_TYPES: readonly PointType[] = [...TRADE_IDS.flatMap((id) => tradePack(id).points.types.filter((t) => t.id !== OTHER_POINT)), OTHER_TYPE];

/** Gotowe pomieszczenie po id — z dowolnej branży. */
export const roomTemplate = (id: string | undefined): RoomTemplate | undefined => (id ? TRADE_IDS.flatMap((t) => tradePack(t).points.rooms).find((r) => r.id === id) : undefined);

export interface Room {
  id: string;
  name: string;
  order: number;
  /** Ściany bez przewodów (`wallPhotos.ts`) — nie potrzebują zdjęcia przed zakryciem; brak = żadna. */
  noRoutes?: string[];
}

export interface WaterPoint {
  id: string;
  room: string;
  type: string;
  sides: PointSide[];
  /** Wysokość [cm]; brak = nie wpisana. */
  height?: number;
  /** Moment zrobienia kroku (ms) po nazwie kroku. */
  steps: Partial<Record<PointStep, number>>;
  order: number;
  /** H5.1: kto ostatni zmienił kroki punktu; brak = nie ustawiono. */
  by?: string;
  /**
   * D-A4: stawka (zł) z chwili, gdy punkt stał się zrobiony — późniejsza zmiana stawki nie przelicza go wstecz.
   * Brak = punkt sprzed zapisu stawek albo bez stawki w tamtej chwili (liczy się po bieżącej).
   */
  rate?: number;
  /** Obwód w rozdzielnicy (`CircuitTest.id`), który zasila punkt. Id bez obwodu (usunięty) znaczy „bez obwodu”. */
  circuit?: string;
}

/** Najwyższa stawka za punkt przyjmowana z dokumentu (zł). */
export const POINT_RATE_MAX = 100_000;

export const ROOM_NAME_MAX = 40;
export const ROOMS_MAX = 30;
export const POINTS_MAX = 200;
export const HEIGHT_MAX = 300;

const isId = (v: unknown): v is string => typeof v === "string" && v.length > 0 && v.length <= 64;
const num = (v: unknown, fallback = 0) => (typeof v === "number" && Number.isFinite(v) ? v : fallback);

export function cleanRoom(raw: unknown): Room | null {
  const r = raw as Partial<Room> | null;
  if (!r || typeof r !== "object" || !isId(r.id)) return null;
  const name = typeof r.name === "string" ? r.name.trim().replace(/\s+/g, " ").slice(0, ROOM_NAME_MAX) : "";
  if (!name) return null;
  const noRoutes = Array.isArray(r.noRoutes) ? [...new Set(r.noRoutes.filter((w): w is string => typeof w === "string" && w.length > 0 && w.length <= 16))].slice(0, 16) : [];
  return { id: r.id, name, order: num(r.order), ...(noRoutes.length ? { noRoutes } : {}) };
}

export function cleanPoint(raw: unknown): WaterPoint | null {
  const p = raw as (Partial<WaterPoint> & { kind?: unknown }) | null;
  if (!p || typeof p !== "object" || !isId(p.id) || !isId(p.room) || typeof p.type !== "string") return null;
  // W dokumencie rodzaj z nowszej branży stoi w `kind` obok `type: "inny"` (`storedPoint`).
  const type = pointType(p.type === OTHER_POINT && typeof p.kind === "string" ? p.kind : p.type).id;
  const sides = Array.isArray(p.sides) ? POINT_SIDES.filter((s) => (p.sides as unknown[]).includes(s)) : [];
  const height = typeof p.height === "number" && Number.isFinite(p.height) && p.height > 0 ? Math.min(HEIGHT_MAX, Math.round(p.height)) : undefined;
  const steps: Partial<Record<PointStep, number>> = {};
  const rawSteps = p.steps && typeof p.steps === "object" ? (p.steps as Record<string, unknown>) : {};
  // Kroki tylko od początku, bez dziur: „próba” bez „podejścia” to śmieć z innej wersji — ucinamy.
  for (const s of POINT_STEPS) {
    const at = rawSteps[s];
    if (typeof at !== "number" || !Number.isFinite(at)) break;
    steps[s] = at;
  }
  const by = cleanAuthor(p.by);
  const rate = typeof p.rate === "number" && Number.isFinite(p.rate) && p.rate > 0 && p.rate <= POINT_RATE_MAX ? Math.round(p.rate * 100) / 100 : undefined;
  return {
    id: p.id, room: p.room, type, sides, ...(height !== undefined ? { height } : {}), steps, order: num(p.order),
    ...(by ? { by } : {}), ...(rate !== undefined ? { rate } : {}),
    ...(isId(p.circuit) ? { circuit: p.circuit } : {}),
  };
}

/**
 * Punkt do zapisu w dokumencie. Wersja aplikacji sprzed branż zna tylko rodzaje hydraulika i nieznany zapisałaby jako
 * „Inny” na zawsze, więc rodzaj z innej branży idzie w `kind`: ona pokaże „Inny”, a pole `kind` przepuści.
 */
export function storedPoint(p: WaterPoint): WaterPoint & { kind?: string } {
  const trade = pointTypeTrade(p.type);
  return trade === null || trade === BASE_TRADE ? p : { ...p, type: OTHER_POINT, kind: p.type };
}

/** Ile kroków punktu jest zrobionych (0–3). */
export const pointStage = (p: Pick<WaterPoint, "steps">): number => POINT_STEPS.filter((s) => p.steps[s] !== undefined).length;

/**
 * Stuknięcie kratki kroku `index`: kratka niezrobiona — zaznacza ją i wszystkie wcześniejsze (z datą
 * `now` dla nowych); zrobiona — cofa ją i wszystkie późniejsze. Kolejność kroków zostaje bez dziur.
 */
export function toggleStep(p: WaterPoint, index: number, now: number): WaterPoint {
  const stage = pointStage(p);
  const steps: Partial<Record<PointStep, number>> = {};
  const target = stage > index ? index : index + 1;
  POINT_STEPS.forEach((s, i) => { if (i < target) steps[s] = p.steps[s] ?? now; });
  return { ...p, steps };
}

/** Nowy punkt danego typu z domyślnymi stronami i wysokością z G-HEAT. */
export function newPoint(id: string, room: string, typeId: string, order: number): WaterPoint {
  const t = pointType(typeId);
  return { id, room, type: t.id, sides: [...t.sides], ...(t.height !== null ? { height: t.height } : {}), steps: {}, order };
}

export interface PointsProgress {
  /** Punkty z trzema zrobionymi krokami. */
  done: number;
  total: number;
}

/** Postęp: gotowe punkty (wszystkie trzy kroki) z wszystkich. */
export function pointsProgress(points: readonly WaterPoint[]): PointsProgress {
  return { done: points.filter((p) => pointStage(p) === POINT_STEPS.length).length, total: points.length };
}

/** Punkty na danym kroku do zrobienia, np. „4 punkty do podejścia” na Dziś. */
export function pendingAt(points: readonly WaterPoint[], step: PointStep): number {
  const i = POINT_STEPS.indexOf(step);
  return points.filter((p) => pointStage(p) === i).length;
}

/** „Z C K” — krótki opis stron punktu. */
export const sidesLabel = (sides: readonly PointSide[]) => sides.map((s) => POINTS.sideShort[s] ?? s).join(" ");
/** Pełne nazwy podłączeń („zimna woda, kanalizacja”) — dla czytnika i podpowiedzi przy skrócie „Z K”. */
export const sidesName = (sides: readonly PointSide[]) => sides.map((s) => POINTS.sideName[s] ?? s).join(", ");

/** Podpis zdjęcia punktu (H2.3): „Łazienka · Umywalka · 58 cm” — miejsce i wysokość, czyli „gdzie idzie rura”. */
export function pointCaption(roomName: string, p: Pick<WaterPoint, "type" | "height">): string {
  return [roomName, pointType(p.type).label, p.height !== undefined ? `${p.height} cm` : ""].filter(Boolean).join(" · ").slice(0, 80);
}

/** Najnowsze zdjęcie każdego punktu z wpisów dziennika (`JournalEntry.point`): id punktu → klucz zdjęcia. */
export function latestPointPhotos(journal: readonly { at: number; point?: string; images: readonly string[] }[]): Map<string, string> {
  const out = new Map<string, { at: number; ref: string }>();
  for (const e of journal) {
    if (!e.point || e.images.length === 0) continue;
    const prev = out.get(e.point);
    if (!prev || e.at >= prev.at) out.set(e.point, { at: e.at, ref: e.images[e.images.length - 1] });
  }
  return new Map([...out].map(([k, v]) => [k, v.ref]));
}

/** Zdjęcie punktu z momentem wpisu. */
export interface PointShot { ref: string; at: number }

/**
 * P2.5 Para „przed i po” dla punktu: ostatnie zdjęcie sprzed montażu, który zakrywa robotę (`coverStep` branży: biały
 * montaż albo osprzęt), i ostatnie od montażu. Tylko dla punktów z odhaczonym montażem i zdjęciami po obu stronach tej daty.
 * Z wpisu bierzemy ostatnie zdjęcie, jak `latestPointPhotos`.
 */
export function pointPhotoPairs(
  journal: readonly { at: number; point?: string; images: readonly string[] }[],
  points: readonly Pick<WaterPoint, "id" | "type" | "steps">[],
  siteTrade: TradeId = BASE_TRADE,
): Map<string, { before: PointShot; after: PointShot }> {
  const mounted = new Map(points.flatMap((p) => {
    const at = p.steps[tradePack(stepTrade(p.type, siteTrade)).points.coverStep];
    return at === undefined ? [] : [[p.id, at] as const];
  }));
  const before = new Map<string, PointShot>(), after = new Map<string, PointShot>();
  for (const e of journal) {
    const at = e.point ? mounted.get(e.point) : undefined;
    if (at === undefined || e.images.length === 0) continue;
    const side = e.at < at ? before : after;
    const prev = side.get(e.point!);
    if (!prev || e.at >= prev.at) side.set(e.point!, { ref: e.images[e.images.length - 1], at: e.at });
  }
  const out = new Map<string, { before: PointShot; after: PointShot }>();
  for (const [id, b] of before) { const a = after.get(id); if (a) out.set(id, { before: b, after: a }); }
  return out;
}

/** Co zostało na punktach (H2.2, karta „Przed wejściem”): „4 do podejścia · 2 do próby”; `null` = brak punktów albo wszystko gotowe. */
export function pointsTodo(points: readonly WaterPoint[], siteTrade: TradeId = BASE_TRADE): string | null {
  const parts = POINT_STEPS.flatMap((s) => TRADE_IDS.flatMap((trade) => {
    const n = pendingAt(points.filter((p) => stepTrade(p.type, siteTrade) === trade), s);
    return n > 0 ? [`${n} ${tradePack(trade).points.stepTodo[s]}`] : [];
  }));
  return parts.length ? parts.join(" · ") : null;
}

/**
 * D-A4: stawka punktu po zmianie kroków. Punkt, który właśnie stał się zrobiony, dostaje stawkę z tej chwili
 * (`currentRate`, może jej nie być); zrobiony dalej — zachowuje swoją; cofnięty — traci ją.
 */
export function withFrozenRate(before: Pick<WaterPoint, "steps" | "rate">, after: WaterPoint, currentRate: number | undefined): WaterPoint {
  const { rate: _old, ...rest } = after;
  const doneNow = pointStage(after) === POINT_STEPS.length;
  if (!doneNow) return rest;
  const wasDone = pointStage(before) === POINT_STEPS.length;
  const rate = wasDone ? before.rate : currentRate;
  return rate !== undefined ? { ...rest, rate } : rest;
}
