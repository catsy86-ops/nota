import { cleanFittings, fittingKey, FITTING_QTY_MAX, type Fitting } from "./fittings";
import { cleanPipes, PIPE_CM_MAX, type Pipe } from "./pipes";
import { ALL_POINT_TYPES, pointType } from "./points";
import { cleanTrade, sitePack, tradePack } from "./trades/registry";

/**
 * Zestawy materiału (H1.2, plan 2026-10-29): nazwana lista kształtek i rur, np. „Podejście umywalki”.
 * Jedno stuknięcie w arkuszu dopisuje cały zestaw do wpisu, a ilości można potem poprawić. Czyste dane;
 * zapis w Yjs w `yKits.ts`, akcje w `kitsStore.ts`.
 */
export interface Kit {
  id: string;
  name: string;
  fittings: Fitting[];
  pipes: Pipe[];
  /** H2.5: typy punktów (`PointType.id`), dla których jest ten zestaw — do szacunku materiału z punktów. */
  forPoints?: string[];
  /** Branża zestawu; brak = hydraulik (`cleanTrade`). */
  trade?: string;
}

export const KIT_NAME_MAX = 40;
export const KITS_MAX = 30;

/** Przykładowe zestawy hydraulika (`trades/`) — pojawiają się, dopóki użytkownik nie zmieni listy. */
export const DEFAULT_KITS = tradePack().kits;

/** Dowolne wejście (dokument, kopia, drugi telefon) → zestaw; `null` = bez nazwy albo bez pozycji. */
export function cleanKit(raw: unknown): Kit | null {
  const k = raw as Partial<Kit> | null;
  if (!k || typeof k !== "object" || typeof k.id !== "string" || !k.id || k.id.length > 64) return null;
  const name = typeof k.name === "string" ? k.name.trim().replace(/\s+/g, " ").slice(0, KIT_NAME_MAX) : "";
  const fittings = cleanFittings(k.fittings);
  const pipes = cleanPipes(k.pipes);
  if (!name || (fittings.length === 0 && pipes.length === 0)) return null;
  // Rodzaje z innej branży zapisują się w `kinds` (`storedKit`) — starsza wersja wycięłaby je z `forPoints`.
  const ids = [k.forPoints, (k as { kinds?: unknown }).kinds].flatMap((v) => (Array.isArray(v) ? v : []));
  const forPoints = ALL_POINT_TYPES.map((t) => t.id).filter((id) => ids.includes(id));
  const trade = cleanTrade(k.trade);
  return { id: k.id, name, fittings, pipes, ...(forPoints.length ? { forPoints } : {}), ...(trade ? { trade } : {}) };
}

/** Zestaw do zapisu w dokumencie: rodzaje punktów innej branży w polu, którego starsza wersja nie zna, więc go nie czyści. */
export function storedKit(kit: Kit): Kit & { kinds?: string[] } {
  if (!kit.trade || !kit.forPoints) return kit;
  const { forPoints, ...rest } = kit;
  return { ...rest, kinds: forPoints };
}

/**
 * Zestaw dopisany do pozycji wpisu: ta sama nazwa (bez wielkości liter i ogonków) dokłada sztuki albo
 * centymetry, nowe pozycje idą na koniec. Puste wiersze z formularza zostają (czyści je zapis wpisu).
 * `max` to limit pozycji we wpisie.
 */
export function applyKit(fittings: readonly Fitting[], pipes: readonly Pipe[], kit: Pick<Kit, "fittings" | "pipes">, max = { qty: FITTING_QTY_MAX, cm: PIPE_CM_MAX }): { fittings: Fitting[]; pipes: Pipe[] } {
  const f = fittings.map((x) => ({ ...x }));
  for (const add of kit.fittings) {
    const i = f.findIndex((x) => x.name && fittingKey(x.name) === fittingKey(add.name));
    if (i >= 0) f[i] = { ...f[i], qty: Math.min(max.qty, f[i].qty + add.qty) };
    else f.push({ ...add });
  }
  const p = pipes.map((x) => ({ ...x }));
  for (const add of kit.pipes) {
    const i = p.findIndex((x) => x.name && fittingKey(x.name) === fittingKey(add.name));
    if (i >= 0) p[i] = { ...p[i], cm: Math.min(max.cm, p[i].cm + add.cm) };
    else p.push({ ...add });
  }
  return { fittings: f, pipes: p };
}

/** „2 szt. · 4,5 m rur” — podpis pigułki zestawu, w słowach jego branży. */
export function kitSummary(kit: Kit): string {
  const pieces = kit.fittings.reduce((s, f) => s + f.qty, 0);
  const cm = kit.pipes.reduce((s, p) => s + p.cm, 0);
  const parts = [pieces > 0 && `${pieces} szt.`, cm > 0 && `${(cm / 100).toLocaleString("pl-PL", { maximumFractionDigits: 2 })} m ${sitePack(kit).material.lengths.gen}`].filter(Boolean);
  return parts.join(" · ");
}

interface PointsEstimate {
  fittings: Fitting[];
  pipes: Pipe[];
  /** Punkty policzone z zestawów. */
  covered: number;
  /** Typy punktów bez zestawu, z liczbą sztuk (do podpowiedzi „przypisz zestaw”). */
  uncovered: { type: string; count: number }[];
}

const cores = (name: string) => /(\d+)\s*[×x*]/i.exec(name)?.[1];

/**
 * Czy przewód obwodu idzie też do tego punktu. Wspólny obwód budowy (oświetlenie) ma różne przewody: schodowy potrzebuje
 * czterech żył, więc decyduje ich liczba. Punkt bez własnego obwodu (internet, domofon) zostaje przy skrętce.
 */
function circuitCableFits(type: string, kitCable: string, cable: string): boolean {
  const rule = pointType(type).circuit;
  return !!rule && (rule.per !== "site" || cores(kitCable) === cores(cable));
}

/**
 * H2.5 Szacunek materiału z punktów: każdy punkt dokłada zestaw przypisany do jego typu (pierwszy
 * pasujący z listy). To szacunek na podejścia, nie na piony i rozprowadzenie. Suma nie ma limitu wpisu: 200 punktów
 * po 8 m to 1600 m jednego przewodu. `cableOf` — przewód obwodu, który zasila punkt; zastępuje
 * jedyny przewód zestawu (`circuitCableFits`).
 */
export function estimateFromPoints(points: readonly { type: string; circuit?: string }[], kits: readonly Kit[], cableOf?: (circuit: string) => string | undefined): PointsEstimate {
  let acc: { fittings: Fitting[]; pipes: Pipe[] } = { fittings: [], pipes: [] };
  let covered = 0;
  const missing = new Map<string, number>();
  for (const p of points) {
    const kit = kits.find((k) => k.forPoints?.includes(p.type));
    if (!kit) { missing.set(p.type, (missing.get(p.type) ?? 0) + 1); continue; }
    const cable = p.circuit && kit.pipes.length === 1 ? cableOf?.(p.circuit) : undefined;
    acc = applyKit(acc.fittings, acc.pipes, cable && circuitCableFits(p.type, kit.pipes[0].name, cable) ? { fittings: kit.fittings, pipes: [{ ...kit.pipes[0], name: cable }] } : kit, { qty: Infinity, cm: Infinity });
    covered++;
  }
  return { ...acc, covered, uncovered: [...missing].map(([type, count]) => ({ type, count })) };
}
