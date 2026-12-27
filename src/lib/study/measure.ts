import { dateLong } from "@/lib/dateFormat";
import { isImageRef } from "@/lib/imageStore";
import { fnv1a } from "@/lib/fnv1a";
import { pluralPl } from "@/lib/plural";
import { safeLine } from "@/lib/safeText";
import { isDayKey } from "./service";
import { cleanSignature, type SiteSignature } from "./signature";

/**
 * Protokół pomiarów instalacji elektrycznej na budowie: obwody z wynikami i nagłówek (data, osoba, miernik, podpis).
 * Aplikacja zapisuje wyniki i ich NIE ocenia (decyzja właściciela): żadnych progów, kolorów ani podpowiedzi, że wynik
 * jest dobry — `verdict` wybiera człowiek. Czyste dane; zapis w Yjs w `yMeasure.ts`, akcje w `measureStore.ts`,
 * PDF w `measurePdf.ts`.
 */

export const MEASURE_NOTICE = "Aplikacja zapisuje wyniki, nie ocenia ich. Protokół podpisuje osoba z uprawnieniami.";

/** Typy wyłączników różnicowoprądowych w kolejności na liście. */
export const RCD_TYPES = ["AC", "A", "F", "B"] as const;
export type RcdType = (typeof RCD_TYPES)[number];

/** Układ sieci w budynku; wybiera osoba mierząca. */
export const GRIDS = ["TN-S", "TN-C-S", "TN-C", "TT", "IT"] as const;
export type Grid = (typeof GRIDS)[number];
/** Napięcie próby izolacji nastawione na mierniku [V]. */
export const ISO_VOLTS = [250, 500, 1000] as const;
export type IsoVolts = (typeof ISO_VOLTS)[number];

export interface CircuitTest {
  id: string;
  order: number;
  name: string;
  /** Zabezpieczenie obwodu, np. „B16”. */
  protection?: string;
  /** Przewód obwodu, np. „YDYp 3×2,5”. */
  cable?: string;
  /** Pod którym wyłącznikiem różnicowoprądowym wisi obwód: nazwa grupy, np. „RCD 1”. */
  rcdGroup?: string;
  /** Typ tego wyłącznika — wspólny dla grupy (`boardStore.ts`). */
  rcdType?: RcdType;
  /** Ciągłość przewodu ochronnego [Ω]. */
  pe?: number;
  /** Rezystancja izolacji [MΩ]. */
  iso?: number;
  /** Miernik pokazał „>500”: `iso` to wtedy granica zakresu. Tylko razem z `iso`. */
  isoOver?: true;
  /** Impedancja pętli zwarcia [Ω]. */
  loop?: number;
  /** Prąd różnicowy [mA]. */
  rcdMa?: number;
  /** Czas zadziałania [ms]. */
  rcdMs?: number;
  polarity?: boolean;
  /** Ocena wpisana przez osobę mierzącą — nigdy wyliczona. */
  verdict?: "ok" | "bad";
  note?: string;
  /** Zdjęcie ekranu miernika: klucz w `imageStore`. */
  photo?: string;
}

export interface MeasureHead {
  /** Dzień pomiarów „2026-12-24”. */
  date?: string;
  person?: string;
  /** Numer uprawnień. */
  license?: string;
  meter?: string;
  grid?: Grid;
  isoVolts?: IsoVolts;
  /** Wynik oględzin wpisany przez człowieka, jak `verdict`. */
  visual?: "ok" | "bad";
  visualNote?: string;
  signature?: SiteSignature;
}

export interface SiteMeasure {
  circuits: CircuitTest[];
  head: MeasureHead;
}

export const CIRCUITS_MAX = 100;
export const CIRCUIT_NAME_MAX = 80;
export const PROTECTION_MAX = 30;
export const CABLE_MAX = 40;
export const RCD_GROUP_MAX = 30;
export const CIRCUIT_NOTE_MAX = 200;
export const PERSON_MAX = 80;
export const LICENSE_MAX = 60;
export const METER_MAX = 80;
export const VISUAL_NOTE_MAX = 200;
/** Górna granica liczby z pliku albo z klawiatury — odsiewa śmieci, nie ocenia wyniku. */
const READING_MAX = 1_000_000;

export type ReadingKey = "pe" | "iso" | "loop" | "rcdMa" | "rcdMs";

/** Pola liczbowe obwodu: etykieta w formularzu, skrót na liście, jednostka. */
export const READINGS: Readonly<Record<ReadingKey, { label: string; short: string; unit: string }>> = {
  pe: { label: "Ciągłość PE", short: "PE", unit: "Ω" },
  iso: { label: "Izolacja", short: "Izolacja", unit: "MΩ" },
  loop: { label: "Pętla zwarcia", short: "Pętla", unit: "Ω" },
  rcdMa: { label: "Prąd RCD", short: "RCD", unit: "mA" },
  rcdMs: { label: "Czas RCD", short: "RCD", unit: "ms" },
};

const POLARITY_LABEL = { yes: "zgodna", no: "niezgodna" } as const;
export const polarityLabel = (v: boolean) => (v ? POLARITY_LABEL.yes : POLARITY_LABEL.no);
export const VERDICT_LABEL: Readonly<Record<"ok" | "bad", string>> = { ok: "pozytywna", bad: "negatywna" };

export const VISUAL_LABEL: Readonly<Record<"ok" | "bad", string>> = { ok: "pozytywny", bad: "negatywny" };

/** Id w kluczu mapy: bez separatora, bo rozciąłby klucz na inne części. */
export const isMeasureId = (v: unknown): v is string => typeof v === "string" && v.length > 0 && v.length <= 64 && !v.includes("\u0001");
const line = (v: unknown, max: number) => (typeof v === "string" ? safeLine(v).slice(0, max).trim() : "");
const textField = <K extends string>(key: K, v: unknown, max: number) => {
  const t = line(v, max);
  return (t ? { [key]: t } : {}) as Partial<Record<K, string>>;
};
const reading = (v: unknown): number | undefined =>
  typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= READING_MAX ? Math.round(v * 10_000) / 10_000 : undefined;
const readingField = <K extends string>(key: K, v: unknown) => {
  const n = reading(v);
  return (n !== undefined ? { [key]: n } : {}) as Partial<Record<K, number>>;
};

/** Prawdziwy dzień z lat 2000–2100: „2026-02-31” i rok „0002” z pisania w polu daty odpadają. */
export function isMeasureDay(v: unknown): v is string {
  if (!isDayKey(v)) return false;
  const [y, m, d] = v.split("-").map(Number);
  const at = new Date(y, m - 1, d);
  return y >= 2000 && y <= 2100 && at.getMonth() === m - 1 && at.getDate() === d;
}

export function cleanCircuit(raw: unknown): CircuitTest | null {
  const c = raw as Partial<CircuitTest> | null;
  if (!c || typeof c !== "object" || !isMeasureId(c.id)) return null;
  const name = line(c.name, CIRCUIT_NAME_MAX);
  if (!name) return null;
  const iso = reading(c.iso);
  return {
    id: c.id,
    order: typeof c.order === "number" && Number.isFinite(c.order) ? c.order : 0,
    name,
    ...textField("protection", c.protection, PROTECTION_MAX),
    ...textField("cable", c.cable, CABLE_MAX),
    ...textField("rcdGroup", c.rcdGroup, RCD_GROUP_MAX),
    ...(RCD_TYPES.includes(c.rcdType as RcdType) ? { rcdType: c.rcdType } : {}),
    ...readingField("pe", c.pe),
    ...(iso !== undefined ? { iso, ...(c.isoOver === true ? { isoOver: true as const } : {}) } : {}),
    ...readingField("loop", c.loop),
    ...readingField("rcdMa", c.rcdMa),
    ...readingField("rcdMs", c.rcdMs),
    ...(typeof c.polarity === "boolean" ? { polarity: c.polarity } : {}),
    ...(c.verdict === "ok" || c.verdict === "bad" ? { verdict: c.verdict } : {}),
    ...textField("note", c.note, CIRCUIT_NOTE_MAX),
    ...(typeof c.photo === "string" && isImageRef(c.photo) ? { photo: c.photo } : {}),
  };
}

export function cleanMeasureHead(raw: unknown): MeasureHead {
  const h = raw as Partial<MeasureHead> | null;
  if (!h || typeof h !== "object") return {};
  const signature = cleanSignature(h.signature);
  return {
    ...(isMeasureDay(h.date) ? { date: h.date } : {}),
    ...textField("person", h.person, PERSON_MAX),
    ...textField("license", h.license, LICENSE_MAX),
    ...textField("meter", h.meter, METER_MAX),
    ...(GRIDS.includes(h.grid as Grid) ? { grid: h.grid } : {}),
    ...(ISO_VOLTS.includes(h.isoVolts as IsoVolts) ? { isoVolts: h.isoVolts } : {}),
    ...(h.visual === "ok" || h.visual === "bad" ? { visual: h.visual } : {}),
    ...textField("visualNote", h.visualNote, VISUAL_NOTE_MAX),
    ...(signature ? { signature } : {}),
  };
}

/** Kolejność obwodów; remis `order` (dodane naraz na dwóch telefonach) rozstrzyga id — inaczej zależałaby od urządzenia. */
export const byCircuitOrder = (a: CircuitTest, b: CircuitTest) => a.order - b.order || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** Lista obwodów z pliku: czyszczona, bez powtórzonych id, do limitu. */
export function cleanCircuits(raw: unknown): CircuitTest[] {
  const out = new Map<string, CircuitTest>();
  for (const v of Array.isArray(raw) ? raw.slice(0, CIRCUITS_MAX) : []) {
    const c = cleanCircuit(v);
    if (c && !out.has(c.id)) out.set(c.id, c);
  }
  return [...out.values()].sort(byCircuitOrder);
}

/** Liczba po polsku: „0,35”. */
const plNumber = (n: number) => String(n).replace(".", ",");
/** „0,35” albo „>500”; brak pomiaru = pusty napis. */
export const readingText = (value: number | undefined, over?: true) => (value === undefined ? "" : `${over ? ">" : ""}${plNumber(value)}`);

/**
 * Odczyt wpisany z klawiatury: „0,35”, „0.35”, „1 000”, „>500” (tylko z `allowOver`). Pusty = `{}`, czyli brak pomiaru;
 * `null` = to nie jest liczba.
 */
export function parseReading(raw: string, allowOver = false): { value?: number; over?: true } | null {
  const t = raw.replace(/\s+/g, "");
  if (!t) return {};
  const m = /^(>?)(\d+[.,]?\d*|[.,]\d+)$/.exec(t);
  if (!m || (m[1] && !allowOver)) return null;
  const value = reading(Number(m[2].replace(",", ".")));
  if (value === undefined) return null;
  return m[1] ? { value, over: true } : { value };
}

const RESULT_KEYS = ["pe", "iso", "isoOver", "loop", "rcdMa", "rcdMs", "polarity", "verdict"] as const satisfies readonly (keyof CircuitTest)[];

/** Czy obwód ma jakikolwiek wynik albo ocenę (a nie samą nazwę, zabezpieczenie i uwagę). */
export const hasResults = (c: CircuitTest) => RESULT_KEYS.some((k) => c[k] !== undefined);
/** Opis obwodu bez nazwy: import uzupełnia go pole po polu, a kopia obwodu i następny protokół przenoszą. */
const DESCRIPTION_KEYS = ["protection", "cable", "rcdGroup", "rcdType"] as const;
const sameResults = (a: CircuitTest, b: CircuitTest) => RESULT_KEYS.every((k) => a[k] === b[k]);

/**
 * Obwód do następnego protokołu: zostaje opis (nazwa, zabezpieczenie, przewód, RCD), kolejność i id, na którym wiszą punkty.
 * Uwaga też odpada: jest drukowana w protokole, a „do wymiany” sprzed 5 lat nie może wejść pod nowy podpis.
 */
export const blankCircuit = (c: CircuitTest): CircuitTest =>
  ({ id: c.id, order: c.order, name: c.name, ...Object.fromEntries(DESCRIPTION_KEYS.map((k) => [k, c[k]])) });

/** Nagłówek następnego protokołu: bez daty, oględzin i podpisu. */
export const blankHead = ({ date: _date, visual: _visual, visualNote: _note, signature: _signature, ...rest }: MeasureHead): MeasureHead => rest;

/** Wyniki obwodu do wiersza listy: „PE 0,35 Ω”, „RCD 30 mA · 22 ms”, „Ocena pozytywna”; pusta lista = bez wyników. */
export function circuitFacts(c: CircuitTest): { label: string; value: string }[] {
  const withUnit = (key: ReadingKey, over?: true) => (c[key] === undefined ? "" : `${readingText(c[key], over)} ${READINGS[key].unit}`);
  return [
    { label: READINGS.pe.short, value: withUnit("pe") },
    { label: READINGS.iso.short, value: withUnit("iso", c.isoOver) },
    { label: READINGS.loop.short, value: withUnit("loop") },
    { label: READINGS.rcdMa.short, value: [withUnit("rcdMa"), withUnit("rcdMs")].filter(Boolean).join(" · ") },
    { label: "Biegunowość", value: c.polarity === undefined ? "" : polarityLabel(c.polarity) },
    { label: "Ocena", value: c.verdict ? VERDICT_LABEL[c.verdict] : "" },
  ].filter((f) => f.value);
}

export const circuitsPl = (n: number) => `${n} ${pluralPl(n, ["obwód", "obwody", "obwodów"])}`;

/** Dzień pomiarów słownie: „24 grudnia 2026”. */
function measureDayLabel(day: string): string {
  const [y, m, d] = day.split("-").map(Number);
  return dateLong(new Date(y, m - 1, d));
}

/** „8 obwodów · 24 grudnia 2026”; bez obwodów pusty napis. */
export const measureSummary = (m: SiteMeasure): string =>
  m.circuits.length === 0 ? "" : [circuitsPl(m.circuits.length), m.head.date ? measureDayLabel(m.head.date) : ""].filter(Boolean).join(" · ");

/** Nazwa kopii obwodu: kolejny wolny numer („Gniazda” → „Gniazda 2”, „Gniazda 2” → „Gniazda 3”). */
export function copyCircuitName(name: string, taken: readonly string[]): string {
  const m = /^(.*\S)\s+(\d{1,3})$/.exec(name);
  const base = m ? m[1] : name;
  const used = new Set(taken);
  for (let n = m ? Number(m[2]) + 1 : 2; ; n++) {
    const suffix = ` ${n}`;
    const next = `${base.slice(0, CIRCUIT_NAME_MAX - suffix.length).trimEnd()}${suffix}`;
    if (!used.has(next)) return next;
  }
}

/**
 * Odcisk treści pod podpisem (jak `handoverPrint`): wszystkie obwody w kolejności i nagłówek bez samego podpisu.
 * Liczony z danych, nie z gotowych napisów — inne sformułowanie w nowej wersji aplikacji nie udaje zmiany po podpisie.
 * Bez przewodu i grupy RCD z opisu rozdzielnicy: protokół ich nie drukuje, więc ich dopisanie nie unieważnia podpisu.
 * Pola z E4 dochodzą na końcu i tylko wypełnione: protokół podpisany przed nimi ma ten sam odcisk co wtedy.
 */
export function measurePrint({ circuits, head }: SiteMeasure): string {
  const added = circuits.filter((c) => c.rcdType || c.photo).map((c) => [c.id, c.rcdType ?? "", c.photo ?? ""]);
  const addedHead = [head.grid ?? "", head.isoVolts ?? null, head.visual ?? "", head.visualNote ?? ""];
  return fnv1a(JSON.stringify([
    circuits.map((c) => [
      c.id, c.name, c.protection ?? "", c.pe ?? null, c.iso ?? null, c.isoOver ?? false, c.loop ?? null, c.rcdMa ?? null, c.rcdMs ?? null,
      c.polarity ?? null, c.verdict ?? "", c.note ?? "",
    ]),
    [head.date ?? "", head.person ?? "", head.license ?? "", head.meter ?? ""],
    ...(added.length > 0 || addedHead.some(Boolean) ? [added, addedHead] : []),
  ]));
}

/** Czy wyniki albo nagłówek zmieniły się po podpisie. Podpis bez odcisku nie mówi, czego dotyczy, więc też jest nieaktualny. */
export const measureSignatureStale = (m: SiteMeasure): boolean => !!m.head.signature && m.head.signature.print !== measurePrint(m);

/**
 * Osoba, uprawnienia i miernik z ostatnich pomiarów na innych budowach — tylko w puste pola tej budowy. Numer uprawnień
 * idzie wyłącznie ze swoją osobą. `null` = nie ma czego podpowiedzieć.
 */
export function suggestHead(all: ReadonlyMap<string, SiteMeasure>, site: string): Pick<MeasureHead, "person" | "license" | "meter"> | null {
  const mine = all.get(site)?.head ?? {};
  const others = [...all].filter(([id]) => id !== site)
    .sort(([a, x], [b, y]) => (y.head.date ?? "").localeCompare(x.head.date ?? "") || (a < b ? -1 : 1))
    .map(([, m]) => m.head);
  // Wpisany tu numer uprawnień bez osoby pasuje tylko do osoby z tym samym numerem.
  const who = others.find((h) => h.person && (mine.person ? h.person === mine.person : !mine.license || h.license === mine.license));
  const meter = others.find((h) => h.meter)?.meter;
  const out = {
    ...(!mine.person && who?.person ? { person: who.person } : {}),
    ...(!mine.license && who?.license ? { license: who.license } : {}),
    ...(!mine.meter && meter ? { meter } : {}),
  };
  return Object.keys(out).length > 0 ? out : null;
}

/** Protokół gotowy do druku: same napisy, puste pola jako „—”. */
export interface MeasureProtocol {
  site: string;
  address?: string;
  investor?: string;
  date: string;
  /** Wiersze tabeli w kolejności `MEASURE_COLUMNS` (`measurePdf.ts`). */
  rows: string[][];
  /** „3. Gniazda kuchnia: puszka za lodówką” — uwagi pod tabelą, z numerem wiersza. */
  notes: string[];
  /** Zdjęcia miernika z podpisem „3. Gniazda kuchnia”. */
  photos: { ref: string; caption: string }[];
  grid: string;
  isoVolts: string;
  visual: string;
  person: string;
  license: string;
  meter: string;
  signature?: SiteSignature;
  /** Wyniki zmieniono po podpisie. */
  signatureStale: boolean;
}

const DASH = "—";

export function buildMeasureProtocol(site: { name: string; address?: string; investor?: string }, m: SiteMeasure): MeasureProtocol {
  const { head, circuits } = m;
  const or = (t: string | undefined) => t || DASH;
  return {
    site: site.name,
    ...(site.address ? { address: site.address } : {}),
    ...(site.investor ? { investor: site.investor } : {}),
    date: head.date ? measureDayLabel(head.date) : DASH,
    rows: circuits.map((c, i) => [
      String(i + 1), c.name, or(c.protection), or(readingText(c.pe)), or(readingText(c.iso, c.isoOver)), or(readingText(c.loop)),
      or(c.rcdType), or(readingText(c.rcdMa)), or(readingText(c.rcdMs)), c.polarity === undefined ? DASH : polarityLabel(c.polarity), c.verdict ? VERDICT_LABEL[c.verdict] : DASH,
    ]),
    notes: circuits.flatMap((c, i) => (c.note ? [`${i + 1}. ${c.name}: ${c.note}`] : [])),
    photos: circuits.flatMap((c, i) => (c.photo ? [{ ref: c.photo, caption: `${i + 1}. ${c.name}` }] : [])),
    grid: or(head.grid),
    isoVolts: head.isoVolts ? `${head.isoVolts} V` : DASH,
    visual: or([head.visual ? VISUAL_LABEL[head.visual] : "", head.visualNote].filter(Boolean).join(" — ")),
    person: or(head.person),
    license: or(head.license),
    meter: or(head.meter),
    ...(head.signature ? { signature: head.signature } : {}),
    signatureStale: measureSignatureStale(m),
  };
}

/** Pomiary do paczki `.budowa`: bez osoby, numeru uprawnień i podpisu (dane osobowe zostają na urządzeniu) oraz bez zdjęć miernika. */
export interface PackageMeasure {
  circuits: CircuitTest[];
  date?: string;
  meter?: string;
}

/** Ta sama droga przy eksporcie i przy odczycie obcego pliku; `undefined` = nie ma czego wysłać. */
export function packageMeasure(raw: unknown): PackageMeasure | undefined {
  const m = raw as { circuits?: unknown; date?: unknown; meter?: unknown } | null;
  if (!m || typeof m !== "object") return undefined;
  const circuits = cleanCircuits(m.circuits).map(({ photo: _photo, ...c }) => c);
  if (circuits.length === 0) return undefined;
  const { date, meter } = cleanMeasureHead({ date: m.date, meter: m.meter });
  return { circuits, ...(date ? { date } : {}), ...(meter ? { meter } : {}) };
}

export interface MeasureImport {
  /** Obwody do zapisania: nowe i te, które dostały wyniki. */
  circuits: CircuitTest[];
  head: Pick<MeasureHead, "date" | "meter">;
  /** Data albo miernik z pliku inne niż tutaj, gdy dochodzą wyniki — protokół ma jeden nagłówek, więc zostaje tutejszy. */
  other?: Pick<MeasureHead, "date" | "meter">;
  /** Obwody z innymi wynikami albo opisem niż na tym urządzeniu — zostają tutejsze. */
  kept: number;
  dropped: number;
}

/**
 * Scalenie pomiarów z paczki. Obwód nie ma czasu zmiany, więc nic wpisanego tutaj nie jest nadpisywane: dochodzą nowe
 * obwody, a obwód bez żadnych wyników dostaje komplet z pliku (lista nazw wysłana pomocnikowi wraca z pomiarami).
 * Puste pola opisu (zabezpieczenie, przewód, RCD) uzupełniają się z pliku także przy obwodzie, który ma tu wyniki.
 * Wyniki idą zawsze razem z oceną — ocena z pliku nie trafi do cudzych liczb.
 * Grupa RCD to jeden aparat: typ z tego urządzenia wygrywa, a typ z pliku dostaje cała grupa, która go tu nie ma.
 */
export function planMeasureImport(incoming: PackageMeasure | undefined, local: SiteMeasure): MeasureImport {
  const out: MeasureImport = { circuits: [], head: {}, kept: 0, dropped: 0 };
  if (!incoming) return out;
  const mine = new Map(local.circuits.map((c) => [c.id, c]));
  let slots = CIRCUITS_MAX - local.circuits.length;
  let results = false;
  for (const c of incoming.circuits) {
    const l = mine.get(c.id);
    if (!l) {
      if (slots <= 0) { out.dropped++; continue; }
      slots--;
      out.circuits.push(c);
      results ||= hasResults(c);
      continue;
    }
    const gains = !hasResults(l) && hasResults(c);
    // Typ RCD należy do grupy, więc z pliku wchodzi tylko z tą samą grupą.
    const fill = DESCRIPTION_KEYS.filter((k) => l[k] === undefined && c[k] !== undefined && (k !== "rcdType" || !l.rcdGroup || l.rcdGroup === c.rcdGroup));
    if (gains) { out.circuits.push({ ...c, ...l, ...(c.rcdType && !l.rcdType && !fill.includes("rcdType") ? { rcdType: undefined } : {}) }); results = true; }
    else if (fill.length > 0) out.circuits.push({ ...l, ...Object.fromEntries(fill.map((k) => [k, c[k]])) });
    if ((hasResults(l) && hasResults(c) && !sameResults(l, c)) || DESCRIPTION_KEYS.some((k) => l[k] !== undefined && c[k] !== undefined && l[k] !== c[k])) out.kept++;
  }
  for (const group of new Set(out.circuits.flatMap((c) => c.rcdGroup ?? []))) {
    const mates = local.circuits.filter((c) => c.rcdGroup === group);
    const own = mates.find((c) => c.rcdType)?.rcdType;
    // Potem typ tutejszego obwodu, który dopiero wchodzi do grupy, na końcu typ z pliku.
    const entering = out.circuits.filter((c) => c.rcdGroup === group);
    const rcdType = own ?? entering.map((c) => mine.get(c.id)?.rcdType).find(Boolean) ?? entering.find((c) => c.rcdType)?.rcdType;
    if (!rcdType) continue;
    out.circuits = out.circuits.map((c) => {
      if (c.rcdGroup !== group || c.rcdType === rcdType) return c;
      const l = mine.get(c.id);
      // Tutejszy typ inny niż w grupie: obwód do niej nie wchodzi, bo grupa to jeden aparat.
      if (l?.rcdType) {
        if (l.rcdGroup) return c;
        out.kept++;
        return { ...c, rcdGroup: undefined };
      }
      if (c.rcdType) out.kept++;
      return { ...c, rcdType };
    });
    const planned = new Set(out.circuits.map((c) => c.id));
    if (!own) out.circuits.push(...mates.filter((c) => !planned.has(c.id)).map((c) => ({ ...c, rcdType })));
  }
  // Samo uzupełnienie opisu nie przypisuje tutejszym wynikom cudzej daty ani miernika.
  if (out.circuits.length > 0 && (results || !local.circuits.some(hasResults))) {
    if (!local.head.date && incoming.date) out.head.date = incoming.date;
    if (!local.head.meter && incoming.meter) out.head.meter = incoming.meter;
    const date = local.head.date && incoming.date !== local.head.date ? incoming.date : undefined;
    const meter = local.head.meter && incoming.meter !== local.head.meter ? incoming.meter : undefined;
    if ((date || meter) && results) out.other = { ...(date ? { date } : {}), ...(meter ? { meter } : {}) };
  }
  return out;
}
