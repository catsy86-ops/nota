/**
 * Kalkulatory dla elektryka (mieszkania i domy): spadek napięcia, przekrój z zabezpieczeniem, długość kabla,
 * pętla zwarcia, moc mieszkania i moduły rozdzielnicy.
 * Każda liczba ma źródło w komentarzu i była porównana w co najmniej dwóch publikacjach (2026-12-24); przy wartościach z E6 (2026-12-27) źródła są podane osobno.
 * Czyste funkcje; widok w `components/study/ElectricCalculators.tsx`. Złe albo puste dane → `null`, nigdy domysł.
 */

export type Phase = "1f" | "3f";

/** Napięcie znamionowe sieci nn w Polsce: 230 V faza–zero, 400 V między fazami. Żyły obciążone: L+N albo L1+L2+L3. */
export const PHASES: Readonly<Record<Phase, { label: string; volt: number; loadedCores: 2 | 3 }>> = {
  "1f": { label: "1-faz 230 V", volt: 230, loadedCores: 2 },
  "3f": { label: "3-faz 400 V", volt: 400, loadedCores: 3 },
};

export type Conductor = "cu" | "al";

/**
 * Rezystywność żyły w temperaturze normalnej pracy [Ω·mm²/m] = 1,25 × rezystywność w 20 °C.
 * IEC 60364-5-52:2009, zał. G (cabledatasheet.com — odpis załącznika; docs.aveva.com — „IEC Cable Sizing”).
 */
export const CONDUCTORS: Readonly<Record<Conductor, { label: string; resistivity: number }>> = {
  cu: { label: "Miedź", resistivity: 0.0225 },
  al: { label: "Aluminium", resistivity: 0.036 },
};

/** Przewodność [m/(Ω·mm²)] — odwrotność rezystywności. */
export const conductivity = (c: Conductor) => 1 / CONDUCTORS[c].resistivity;

/**
 * Zalecany największy spadek [%] od początku instalacji do odbiornika przy zasilaniu z sieci publicznej.
 * IEC 60364-5-52:2009, zał. G (informacyjny), tabl. G.52.1 — odpisy: cabledatasheet.com, normacs.info.
 */
export const DROP_LIMIT = { lighting: 3, other: 5 } as const;

export const DROP_SOURCE = "Źródło: IEC 60364-5-52 (w Polsce PN-HD 60364-5-52), załącznik G.";

/** Przekroje do wyboru przy spadku [mm²]: szereg znormalizowany; 35 — wewnętrzne linie zasilające. */
export const DROP_SIZES = [1.5, 2.5, 4, 6, 10, 16, 25, 35] as const;

const SQRT3 = Math.sqrt(3);

const isPositive = (v: number | null): v is number => v !== null && Number.isFinite(v) && v > 0;

/** Prąd obciążenia Ib [A]: P / (U·cos φ), w układzie 3-faz P / (√3·U·cos φ). Cos φ spoza (0, 1] → `null`. */
export function loadCurrent(phase: Phase, powerW: number | null, cosPhi: number | null = 1): number | null {
  if (!isPositive(powerW) || !isPositive(cosPhi) || cosPhi > 1) return null;
  return powerW / ((phase === "3f" ? SQRT3 : 1) * PHASES[phase].volt * cosPhi);
}

interface VoltageDrop {
  /** Spadek [V]; w układzie 3-faz — między fazami. */
  volts: number;
  /** Spadek [%] napięcia 230 V albo 400 V. */
  percent: number;
}

/**
 * Spadek napięcia: 1-faz ΔU = 2·ρ·l·I/S, 3-faz ΔU = √3·ρ·l·I/S (l — długość w jedną stronę).
 * Bez reaktancji i przy cos φ = 1; z mocy wynik nie zależy od cos φ, z prądu to największy spadek na rezystancji.
 */
export function voltageDrop(
  phase: Phase,
  currentA: number | null,
  lengthM: number | null,
  areaMm2: number | null,
  conductor: Conductor,
): VoltageDrop | null {
  if (!isPositive(currentA) || !isPositive(lengthM) || !isPositive(areaMm2)) return null;
  const volts = ((phase === "3f" ? SQRT3 : 2) * CONDUCTORS[conductor].resistivity * lengthM * currentA) / areaMm2;
  return { volts, percent: (volts / PHASES[phase].volt) * 100 };
}

/** Prądy znamionowe wyłączników nadprądowych [A] do 63 A: IEC 60898-1, p. 5.3.2 (norma ma też 8 A — rzadko spotykane, pominięte). */
export const BREAKERS = [6, 10, 13, 16, 20, 25, 32, 40, 50, 63] as const;

export type LayMethod = "C" | "B2" | "A2";

/** Sposoby ułożenia przewodu wielożyłowego (np. YDYp) wg IEC 60364-5-52, tabl. B.52.1. */
export const LAY_METHODS: readonly { id: LayMethod; label: string }[] = [
  { id: "C", label: "W tynku, na ścianie (C)" },
  { id: "B2", label: "W rurze na ścianie (B2)" },
  { id: "A2", label: "W rurze w izolacji ściany (A2)" },
];

/**
 * Obciążalność długotrwała Iz [A]: miedź, izolacja PVC (żyła 70 °C), powietrze 30 °C, jeden obwód.
 * PN-HD/IEC 60364-5-52, tabl. B.52.2 (2 żyły obciążone) i B.52.4 (3 żyły) — wartości porównane w:
 * tablicach Elpar dla YDY, BS 7671 tabl. 4D2A (odpis Eland Cables) i tablicy ABB wg DIN VDE 0298-4.
 * Jedyna różnica: 1,5 mm², A2, 2 żyły — DIN VDE podaje 15,5 A; tu niższe 14 A (Elpar, BS 7671).
 * Najmniejszy przekrój to pierwszy wiersz, 1,5 mm².
 */
export const AMPACITY: readonly { areaMm2: number; iz: Readonly<Record<LayMethod, Readonly<Record<2 | 3, number>>>> }[] = [
  { areaMm2: 1.5, iz: { A2: { 2: 14, 3: 13 }, B2: { 2: 16.5, 3: 15 }, C: { 2: 19.5, 3: 17.5 } } },
  { areaMm2: 2.5, iz: { A2: { 2: 18.5, 3: 17.5 }, B2: { 2: 23, 3: 20 }, C: { 2: 27, 3: 24 } } },
  { areaMm2: 4, iz: { A2: { 2: 25, 3: 23 }, B2: { 2: 30, 3: 27 }, C: { 2: 36, 3: 32 } } },
  { areaMm2: 6, iz: { A2: { 2: 32, 3: 29 }, B2: { 2: 38, 3: 34 }, C: { 2: 46, 3: 41 } } },
  { areaMm2: 10, iz: { A2: { 2: 43, 3: 39 }, B2: { 2: 52, 3: 46 }, C: { 2: 63, 3: 57 } } },
  { areaMm2: 16, iz: { A2: { 2: 57, 3: 52 }, B2: { 2: 69, 3: 62 }, C: { 2: 85, 3: 76 } } },
  { areaMm2: 25, iz: { A2: { 2: 75, 3: 68 }, B2: { 2: 90, 3: 80 }, C: { 2: 112, 3: 96 } } },
];

export const AMPACITY_SOURCE = "Źródło: PN-HD 60364-5-52, tablice B.52.2 i B.52.4 — przewód wielożyłowy, miedź, izolacja PVC, powietrze 30 °C.";

/** Zapas na błąd zaokrąglenia liczb zmiennoprzecinkowych (16,000000000000004 A to dalej 16 A). */
const EPS = 1e-9;

/** Najmniejszy wyłącznik z In ≥ Ib; powyżej 63 A → `null`. */
export const pickBreaker = (ib: number): number | null => BREAKERS.find((n) => n >= ib - EPS) ?? null;

/** Najmniejszy przekrój z Iz ≥ In dla sposobu ułożenia i liczby żył obciążonych; `k` — współczynnik kilku przewodów razem (`groupingFactor`). */
export function pickCable(inA: number, method: LayMethod, loadedCores: 2 | 3, k = 1): { areaMm2: number; iz: number } | null {
  const row = AMPACITY.find((r) => r.iz[method][loadedCores] * k >= inA - EPS);
  return row ? { areaMm2: row.areaMm2, iz: row.iz[method][loadedCores] * k } : null;
}

export interface CableRun {
  /** Długość odcinka [m]. */
  lengthM: number | null;
  /** Ile takich odcinków. */
  times: number | null;
}

/** Krążek przewodu [m]. */
const COIL_M = 100;

/**
 * Długość kabla: (Σ odcinek × ile razy + 2 końce każdego odcinka × zapas) × (1 + zapas %).
 * Metry w górę do 0,1 m, krążki w górę do całych — żeby nie zabrakło przez zaokrąglenie.
 */
export function cableLength(runs: readonly CableRun[], endCm: number | null, reservePct: number | null): { totalM: number; coils: number } | null {
  if (runs.length === 0 || endCm === null || reservePct === null) return null;
  let route = 0;
  let pieces = 0;
  for (const { lengthM, times } of runs) {
    if (!isPositive(lengthM) || !isPositive(times) || !Number.isInteger(times)) return null;
    route += lengthM * times;
    pieces += times;
  }
  const exact = (route + (pieces * 2 * endCm) / 100) * (1 + reservePct / 100);
  const totalM = Math.ceil(exact * 10 - EPS) / 10;
  return { totalM, coils: Math.ceil(totalM / COIL_M) };
}

/**
 * Współczynnik dla przewodów ułożonych razem: PN-HD/IEC 60364-5-52, tabl. B.52.17, wiersz 1 (wiązka, sposoby A–F)
 * i 2 (jedna warstwa na ścianie, sposób C) — odpis: ABB „Podręcznik techniczny” 2014, tabela 5 na s. 283. Indeks = liczba obwodów − 1.
 */
export const GROUPING = {
  bundle: { label: "W wiązce", k: [1, 0.8, 0.7, 0.65, 0.6, 0.57, 0.54, 0.52, 0.5] },
  layer: { label: "Obok siebie, jedna warstwa", k: [1, 0.85, 0.79, 0.75, 0.73, 0.72, 0.72, 0.71, 0.7] },
} as const;
export type Grouping = keyof typeof GROUPING;
export const GROUP_MAX = GROUPING.bundle.k.length;
export const GROUPING_SOURCE = "Kilka przewodów razem: PN-HD 60364-5-52, tablica B.52.17, przewody jednakowo obciążone.";

/** Współczynnik dla `count` obwodów razem; warstwa ma sens tylko na ścianie (C), w rurze liczy się wiązka. Zła liczba → `null`. */
export const groupingFactor = (count: number | null, how: Grouping, method: LayMethod): number | null =>
  count === null ? null : (GROUPING[method === "C" ? how : "bundle"].k[count - 1] ?? null);

export type BreakerCurve = "B" | "C" | "D";
/**
 * Krotność In, przy której wyłącznik na pewno zadziała od razu (górna granica pasma, PN-EN 60898-1):
 * Sonel, „Przewodnik po normach PN-HD 60364-6”, prąd wyłączający Ia.
 */
export const CURVES: Readonly<Record<BreakerCurve, number>> = { B: 5, C: 10, D: 20 };

/** W dół do 0,01 Ω: granica zaokrąglona w górę przepuściłaby za duży wynik (C16: 1,4375 Ω → 1,43, nie 1,44). */
const floorOhm = (v: number) => Math.floor(v * 100 + EPS) / 100;

/**
 * Największa impedancja pętli zwarcia w układzie TN: Zs ≤ U0 / Ia (PN-HD 60364-4-41, p. 411.4.4). `cold` — 2/3 tej wartości,
 * informacyjny załącznik PN-HD 60364-6 dla pomiaru małym prądem w temperaturze pokojowej.
 */
export function maxLoop(curve: BreakerCurve, inA: number): { ia: number; ohm: number; cold: number } {
  const ia = CURVES[curve] * inA;
  const exact = PHASES["1f"].volt / ia;
  return { ia, ohm: floorOhm(exact), cold: floorOhm((exact * 2) / 3) };
}

export type HomeWater = "own" | "central" | "gas";
export const HOME_WATER: Readonly<Record<HomeWater, string>> = { own: "Własna ciepła woda (piec, bojler)", central: "Ciepła woda z sieci miejskiej", gas: "Remont, kuchnia na gaz" };

/**
 * Moc zapotrzebowana [kVA] według liczby mieszkań: N SEP-E-002 — A. Boczkowski (SEP, 2013), tablica na s. 3; wiersze do 30
 * zgodne z H. Markiewicz, A. Klajn (Leonardo Energy, EIM06313), tabl. 2. Bez ogrzewania elektrycznego.
 */
export const HOME_POWER: readonly (readonly [homes: number, own: number, central: number, gas: number])[] = [
  [1, 30, 12.5, 7], [2, 44, 22, 13], [3, 55, 28, 17], [4, 64, 33, 20], [5, 72, 37, 23], [6, 80, 41, 25], [7, 86, 44, 28], [8, 91, 47, 30],
  [9, 97, 49, 32], [10, 101, 51, 34], [12, 110, 55, 38], [14, 116, 59, 41], [16, 123, 62, 44], [18, 128, 66, 47], [20, 133, 69, 50], [25, 144, 74, 55], [30, 153, 80, 61],
];
export const HOMES_MAX = 30;
export const HOME_POWER_SOURCE = "Źródło: N SEP-E-002, według opracowań SEP (A. Boczkowski, 2013) i Leonardo Energy.";

/** Moc i prąd 3-faz dla liczby mieszkań; brak wiersza (np. 11) → następny większy, `row` mówi który. */
export function homePower(homes: number | null, water: HomeWater): { row: number; kva: number; amps: number } | null {
  if (!isPositive(homes) || !Number.isInteger(homes)) return null;
  const found = HOME_POWER.find(([n]) => n >= homes);
  if (!found) return null;
  const kva = found[{ own: 1, central: 2, gas: 3 }[water] as 1 | 2 | 3];
  return { row: found[0], kva, amps: (kva * 1000) / (SQRT3 * PHASES["3f"].volt) };
}

/** Typowe szerokości aparatów w modułach (1 moduł ≈ 18 mm); ograniczniki i rozłączniki różnią się między producentami. */
export const DEVICES = [
  { id: "mcb1", label: "Wyłącznik 1-faz (B16)", modules: 1 },
  { id: "mcb3", label: "Wyłącznik 3-faz (B16 3P)", modules: 3 },
  { id: "rcd2", label: "RCD 1-faz (2P)", modules: 2 },
  { id: "rcd4", label: "RCD 3-faz (4P)", modules: 4 },
  { id: "main", label: "Rozłącznik główny 4P", modules: 4 },
  { id: "spd", label: "Ogranicznik przepięć 4P", modules: 4 },
] as const;
export type DeviceId = (typeof DEVICES)[number]["id"];
export const ROW_MODULES = [12, 18, 24] as const;

/** Moduły rozdzielnicy z zapasem i liczba rzędów, w górę do całych. Zła liczba → `null`, zero aparatów → `null`. */
export function boardModules(counts: Readonly<Partial<Record<DeviceId, number | null>>>, reservePct: number | null, perRow: number): { used: number; total: number; rows: number } | null {
  if (reservePct === null || reservePct < 0) return null;
  let used = 0;
  for (const d of DEVICES) {
    const n = counts[d.id] === undefined ? 0 : counts[d.id]!;
    if (n === null || !Number.isInteger(n) || n < 0) return null;
    used += n * d.modules;
  }
  if (used === 0) return null;
  const total = Math.ceil(used * (1 + reservePct / 100) - EPS);
  return { used, total, rows: Math.ceil(total / perRow) };
}
