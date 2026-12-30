import { allEntries, dayOfEntryKey, dayShifts, dayType, hourlyRateIn, isAbsence, isDayOff, isSecondShiftKey, isWorkType, replacedMinutes, type DayEntry, type SettlementMonths, type ShiftBonus, type ShiftData, type ShiftType } from "./model";
import { settlementPeriod } from "./settlement";
export { settlementPeriod };
import { dstShiftMinutes, entryMinutesOn, isNightHour, nightMinutes, shiftMinutes, shiftSpan, wallToWork, workToWall } from "./time";
import { holidayName, isNormDay, workNormMinutes } from "./holidays";

export interface ShiftTypeTotal {
  type: ShiftType;
  count: number;
  minutes: number;
}

export interface MonthSummary {
  daysWorked: number;
  /** Przepracowane minuty (tylko zmiany `work`, z odchyleniami). */
  minutes: number;
  nightMinutes: number;
  /** Wymiar czasu pracy (wg etatu) po odjęciu nieobecności. */
  normMinutes: number;
  /**
   * Godziny ponadwymiarowe (niepełny etat): ponad normę etatu, ale w normie
   * pełnego etatu — bez dodatku za nadgodziny. Jak nadgodziny ponad normę,
   * wykazane w ostatnim miesiącu okresu.
   */
  extraTimeMinutes: number;
  /** Wszystkie nadgodziny: dobowe + ponad normę okresu (już bez dobowych). */
  overtimeMinutes: number;
  /** Z tego nadgodziny dobowe (ponad limit w dobie pracowniczej). */
  dailyOvertimeMinutes: number;
  /** Z tego z dodatkiem 100% (noc, niedziela, święto, ponad normę okresu) — reszta ma 50%. */
  overtime100Minutes: number;
  absenceDays: number;
  /** Zarobek brutto w zł (z dodatkami za nadgodziny i premiami); 0 gdy brak stawek. */
  earnings: number;
  /** Podstawa: godziny rodzajów w zł (suma zaokrąglonych pozycji); bez nieobecności. */
  basePay: number;
  /** Dodatek za nadgodziny w zł (dobowe i okresowe) — część `earnings`. */
  overtimePremium: number;
  /** Z tego dodatek 100% w zł (noc, niedziela, święto, przekroczenie normy okresu). */
  overtimePremium100: number;
  /** Z tego dodatek 50% w zł (pozostałe nadgodziny dobowe). */
  overtimePremium50: number;
  /** Premie tego miesiąca (już w `earnings`). */
  bonuses: ShiftBonus[];
  /** Suma premii tego miesiąca w zł. */
  bonusTotal: number;
  byType: ShiftTypeTotal[];
  /** Zmiany tego miesiąca zaczynające się po odpoczynku krótszym niż 11 h. */
  shortRests: ShortRest[];
  /** Tygodnie tego miesiąca bez 35 h ciągłego odpoczynku (art. 133 KP). */
  weeklyRestShort: ShortWeekRest[];
  /** Okres rozliczeniowy dłuższy niż miesiąc; `null` przy miesięcznym. */
  period: PeriodSummary | null;
}

export interface PeriodSummary {
  year: number;
  startMonth: number;
  months: SettlementMonths;
  /** Wymiar całego okresu po odjęciu nieobecności. */
  normMinutes: number;
  /** Przepracowane od początku okresu do tego miesiąca włącznie. */
  minutes: number;
  /** Ostatni miesiąc okresu — wtedy liczy się przekroczenie normy. */
  isLast: boolean;
}

export interface ShortRest {
  /** Dzień zmiany, przed którą zabrakło odpoczynku. */
  dayKey: string;
  restMinutes: number;
}

/** Odpoczynek dobowy — art. 132 § 1 KP. */
const MIN_REST_MINUTES = 11 * 60;

const round2 = (n: number) => Math.round(n * 100) / 100;

const DAY_MS = 24 * 60 * 60_000;

interface WorkSpan {
  key: string;
  start: number;
  /** Minuty pracy (z odchyleniem i zmianą czasu); przerwa skraca koniec. */
  len: number;
  /** Dobowy limit tej zmiany w minutach. */
  limit: number;
  /** Godziny zmiany tego dnia — do umieszczenia przerwy w czasie. */
  type: ShiftType;
}

/** Odcinek nadgodzin dobowych: zmiana, do której należy, i czas ścienny (ms). */
interface OvertimeSpan {
  key: string;
  from: number;
  to: number;
  /** Stawka godzinowa zmiany (zł), od której liczy się dodatek. */
  rate: number;
}

/**
 * Nadgodziny dobowe (art. 151 § 1 pkt 1 KP) jako odcinki czasu.
 * Doba pracownicza to 24 h od początku zmiany (art. 128 § 3), więc np.
 * popołudniówka 14–22 i ranna 6–14 następnego dnia to 8 h nadgodzin —
 * mimo że każda zmiana ma tylko 8 h. Minuty uznane za nadgodziny w jednej
 * dobie nie liczą się już w następnej. Nadwyżka własnej zmiany to jej
 * koniec, a wniesiona do cudzej doby — początek następnej zmiany. Przerwa
 * z godziną (`breakAt`) rozcina zmianę; bez godziny skraca jej koniec.
 * Dwie zmiany jednego dnia to jedna doba: zaczyna ją wcześniejsza z nich (art. 128 § 3 KP), a dłuższa norma
 * dobowa w systemie równoważnym patrzy na sumę ich godzin z grafiku.
 */
function dailyOvertimeSpans(data: ShiftData): OvertimeSpan[] {
  const typesById = new Map(data.types.map((t) => [t.id, t]));
  const spans: (WorkSpan & { rate: number })[] = [];
  const plannedOn = new Map<string, number>();
  for (const { key, entry } of allEntries(data)) {
    const base = typesById.get(entry.type);
    if (!base || !isWorkType(base)) continue;
    const type = dayType(base, entry);
    const span = shiftSpan(type);
    if (!span) continue;
    const [y, m, d] = key.split("-").map(Number);
    const planned = shiftMinutes(type);
    // Równoważny: norma dobowa to godziny z grafiku, najwyżej 12 h; podstawowy: 8 h.
    const dayPlanned = (plannedOn.get(key) ?? 0) + planned;
    plannedOn.set(key, dayPlanned);
    const limit = data.workSystem === "equivalent" ? Math.min(12 * 60, Math.max(8 * 60, dayPlanned)) : 8 * 60;
    spans.push({ key, start: new Date(y, m - 1, d, 0, span.from).getTime(), len: entryMinutesOn(type, entry, key), limit, type, rate: type.rate ?? hourlyRateIn(data, key.slice(0, 7)) });
  }
  spans.sort((a, b) => a.start - b.start);
  // Limit dnia z dwiema zmianami zna dopiero druga z nich.
  const limitOn = new Map<string, number>();
  for (const s of spans) limitOn.set(s.key, Math.max(limitOn.get(s.key) ?? 0, s.limit));
  const started = new Set<string>();

  // Minuty od początku zmiany, które już poszły jako nadgodziny poprzedniej doby.
  const headOt = new Array<number>(spans.length).fill(0);
  const result: OvertimeSpan[] = [];
  const push = (i: number, fromMin: number, minutes: number) => {
    const s = spans[i];
    for (const [a, z] of workToWall(s.type, fromMin, fromMin + minutes)) {
      result.push({ key: s.key, from: s.start + a * 60_000, to: s.start + z * 60_000, rate: s.rate });
    }
  };
  for (let i = 0; i < spans.length; i++) {
    if (started.has(spans[i].key)) continue;
    started.add(spans[i].key);
    const limit = limitOn.get(spans[i].key)!;
    const own = Math.max(0, spans[i].len - headOt[i]);
    const dobaEnd = spans[i].start + DAY_MS;
    const later: { j: number; counted: number }[] = [];
    for (let j = i + 1; j < spans.length && spans[j].start < dobaEnd; j++) {
      const inDoba = Math.min(spans[j].len, wallToWork(spans[j].type, (dobaEnd - spans[j].start) / 60_000));
      later.push({ j, counted: Math.max(0, inDoba - headOt[j]) });
    }
    let over = own + later.reduce((sum, l) => sum + l.counted, 0) - limit;
    if (over <= 0) continue;
    // Nadwyżka własnej zmiany ponad limit, potem to, co następne zmiany wniosły do tej doby.
    const ownOver = Math.min(over, Math.max(0, own - limit));
    if (ownOver > 0) push(i, spans[i].len - ownOver, ownOver);
    over -= ownOver;
    for (const { j, counted } of later) {
      if (over <= 0) break;
      const take = Math.min(over, counted);
      push(j, headOt[j], take);
      headOt[j] += take;
      over -= take;
    }
  }
  return result;
}

const localKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** Co decyduje o dodatku 100% (art. 151¹ § 1 pkt 1 KP): pora nocna i dni wolne. */
interface PremiumRules {
  /** Dni ze zmianą z grafiku — niedziela czy święto są wtedy dniem pracy. */
  scheduled: ReadonlySet<string>;
  /** Dni wolne udzielone w zamian za pracę w niedzielę lub święto. */
  inLieu: ReadonlySet<string>;
  /** Godzina, od której liczy się niedziela i święto (art. 151¹⁰ KP). */
  sundayFrom: number;
  /** Początek pory nocnej (art. 151⁷ KP). */
  nightFrom: number;
}

function premiumRules(data: ShiftData): PremiumRules {
  const typesById = new Map(data.types.map((t) => [t.id, t]));
  const scheduled = new Set<string>();
  const inLieu = new Set<string>();
  for (const { key, entry } of allEntries(data)) {
    const type = typesById.get(entry.type);
    if (!type || !isWorkType(type)) continue;
    if (entry.inLieu) inLieu.add(key);
    else if (!entry.offSchedule) scheduled.add(key);
  }
  return { scheduled, inLieu, sundayFrom: data.sundayFrom, nightFrom: data.nightFrom };
}

/**
 * Minuty odcinka z dodatkiem 100% (art. 151¹ § 1 pkt 1 KP): w porze nocnej
 * (`nightFrom`, 8 h) zawsze; w niedzielę i w święto — gdy wg grafiku to dzień wolny,
 * czyli nie ma w nim zaplanowanej zmiany; w dzień wolny udzielony w zamian
 * za pracę w niedzielę lub święto. Doba takiego dnia biegnie od godziny
 * `sundayFrom` (art. 151¹⁰ KP: domyślnie 6:00 do 6:00 następnego dnia).
 */
function premium100Minutes({ from, to }: Pick<OvertimeSpan, "from" | "to">, days: PremiumRules): number {
  let total = 0;
  for (let t = from; t < to; t += 60_000) {
    const d = new Date(t);
    const h = d.getHours();
    if (isNightHour(h, days.nightFrom)) { total++; continue; }
    // Dzień, do którego należy ta minuta, gdy doba zaczyna się o `sundayFrom`.
    const day = new Date(d.getFullYear(), d.getMonth(), d.getDate(), h - days.sundayFrom, d.getMinutes());
    const key = localKey(day);
    if (days.inLieu.has(key) || ((day.getDay() === 0 || holidayName(key)) && !days.scheduled.has(key))) total++;
  }
  return total;
}

/** Przedziały czasu pracy (ms, czas lokalny), posortowane wg początku; bez nieobecności. */
export function shiftSpansMs(data: ShiftData): { key: string; start: number; end: number }[] {
  const typesById = new Map(data.types.map((t) => [t.id, t]));
  const spans: { key: string; start: number; end: number }[] = [];
  for (const { key, entry } of allEntries(data)) {
    const base = typesById.get(entry.type);
    if (!base || !isWorkType(base)) continue;
    const type = dayType(base, entry);
    const span = shiftSpan(type);
    if (!span) continue;
    const [y, m, d] = key.split("-").map(Number);
    spans.push({ key, start: new Date(y, m - 1, d, 0, span.from).getTime(), end: new Date(y, m - 1, d, 0, span.to + (entry.extraMin ?? 0)).getTime() });
  }
  return spans.sort((a, b) => a.start - b.start);
}

/**
 * Dni, przed którymi od końca poprzedniego dnia pracy (z odchyleniem) minęło mniej
 * niż 11 h. Uproszczenie: art. 132 KP liczy odpoczynek w dobie pracowniczej,
 * ale to ta sama przerwa między dniami pracy. Przerwa między dwiema zmianami jednego dnia
 * nie jest odpoczynkiem dobowym: liczy się od końca późniejszej z nich.
 */
export function shortRests(data: ShiftData): ShortRest[] {
  const byDay = new Map<string, { key: string; start: number; end: number }>();
  for (const s of shiftSpansMs(data)) {
    const day = byDay.get(s.key);
    if (day) day.end = Math.max(day.end, s.end);
    else byDay.set(s.key, { ...s });
  }
  const spans = [...byDay.values()];
  const out: ShortRest[] = [];
  for (let i = 1; i < spans.length; i++) {
    const rest = Math.round((spans[i].start - spans[i - 1].end) / 60_000);
    if (rest < MIN_REST_MINUTES) out.push({ dayKey: spans[i].key, restMinutes: Math.max(0, rest) });
  }
  return out;
}

interface MonthCore {
  minutes: number;
  night: number;
  base: number;
  daysWorked: number;
  absenceDays: number;
  normMinutes: number;
  /** Granica nadgodzin przy niepełnym etacie (pełny etat albo umowna) po odjęciu nieobecności. */
  overtimeNormMinutes: number;
  totals: Map<string, ShiftTypeTotal>;
  dailyOvertime: number;
  daily100: number;
  /** Dodatek dobowy: 100% za godziny w porze nocnej, niedzielę i święto, 50% za resztę. */
  premium100: number;
  premium50: number;
}

const monthPrefix = (year: number, month: number) => `${year}-${String(month + 1).padStart(2, "0")}-`;

function monthCore(data: ShiftData, year: number, month: number, otSpans: OvertimeSpan[], days: PremiumRules): MonthCore {
  const prefix = monthPrefix(year, month);
  const typesById = new Map(data.types.map((t) => [t.id, t]));
  const c: MonthCore = { minutes: 0, night: 0, base: 0, daysWorked: 0, absenceDays: 0, normMinutes: 0, overtimeNormMinutes: 0, totals: new Map(), dailyOvertime: 0, daily100: 0, premium100: 0, premium50: 0 };
  let absenceMinutes = 0;
  const rate = hourlyRateIn(data, prefix.slice(0, -1));

  const workedDays = new Set<string>();
  for (const { key, entry, second } of allEntries(data)) {
    if (!key.startsWith(prefix)) continue;
    const base = typesById.get(entry.type);
    // Dzień wolny to tylko znacznik w grafiku: bez godzin, bez dnia pracy, bez zmiany normy.
    if (!base || isDayOff(base) || (second && !isWorkType(base))) continue;
    const type = dayType(base, entry);
    const m = entryMinutesOn(type, entry, key);
    const t = c.totals.get(base.id) ?? { type: base, count: 0, minutes: 0 };
    t.count += 1;
    t.minutes += m;
    c.totals.set(base.id, t);
    if (isAbsence(type)) {
      c.absenceDays += 1;
      // Art. 130 § 3 KP: norma maleje o godziny, które przypadały do przepracowania według rozkładu.
      // Gdy nieobecność zastąpiła zmianę z grafiku (`plannedMin`), to jej godziny — także w sobotę,
      // niedzielę i święto. Bez zmiany pod spodem: godziny rodzaju w dzień roboczy, w pozostałe nic.
      absenceMinutes += replacedMinutes(data, entry) ?? (isNormDay(key) ? m : 0);
      continue;
    }
    workedDays.add(key);
    c.minutes += m;
    const nightPlan = nightMinutes(type, data.nightFrom, entry.extraMin);
    // Zmiana czasu wypada o 2–3 w nocy, więc dodatkowa/brakująca godzina jest godziną nocną.
    c.night += nightPlan > 0 ? Math.max(0, nightPlan + dstShiftMinutes(type, key, entry.extraMin ?? 0)) : 0;
    c.base += (m / 60) * (type.rate ?? rate);
  }

  c.daysWorked = workedDays.size;

  // Niepełny etat: norma proporcjonalna (art. 130 KP), nieobecność zdejmuje swoje godziny z obu.
  const full = workNormMinutes(year, month);
  c.normMinutes = Math.max(0, Math.round(full * data.fte) - absenceMinutes);
  c.overtimeNormMinutes = Math.max(0, Math.round(full * Math.max(data.fte, data.overtimeFrom)) - absenceMinutes);
  for (const span of otSpans) {
    if (!span.key.startsWith(prefix)) continue;
    const all = (span.to - span.from) / 60_000;
    const full = premium100Minutes(span, days);
    c.dailyOvertime += all;
    c.daily100 += full;
    c.premium100 += (span.rate / 60) * full;
    c.premium50 += (span.rate / 60) * (all - full) * 0.5;
  }
  return c;
}

/**
 * Nadgodziny dobowe raz na obiekt danych (G3.1): rok to 12 wywołań `monthSummary`
 * (`leave`, `absenceEstimate`, `timeOff`). Dane traktujemy jako niezmienne — zmiana to nowy obiekt.
 */
const overtimeCache = new WeakMap<ShiftData, OvertimeSpan[]>();
function overtimeSpansOf(data: ShiftData): OvertimeSpan[] {
  let spans = overtimeCache.get(data);
  if (!spans) {
    spans = dailyOvertimeSpans(data);
    overtimeCache.set(data, spans);
  }
  return spans;
}

/** Godziny ponad granicę całego okresu rozliczeniowego; już uznane za nadgodziny dobowe nie liczą się drugi raz. */
const periodOvertimeOf = (cores: readonly MonthCore[]): number =>
  Math.max(0, cores.reduce((n, m) => n + m.minutes - m.dailyOvertime - m.overtimeNormMinutes, 0));

/**
 * Miesiące policzone dla tych samych danych: rok przy rocznym okresie rozliczeniowym liczyłby każdy miesiąc 12 razy.
 * Klucz to obiekt danych — magazyn po każdej zmianie daje nowy, więc pamięć nie bywa nieaktualna.
 */
const coresOf = new WeakMap<ShiftData, (abs: number) => MonthCore>();

/** Składniki miesiąca o numerze `rok * 12 + miesiąc`. */
function monthCores(data: ShiftData): (abs: number) => MonthCore {
  const known = coresOf.get(data);
  if (known) return known;
  const otSpans = overtimeSpansOf(data);
  const days = premiumRules(data);
  const cores = new Map<number, MonthCore>();
  const at = (abs: number): MonthCore => {
    let c = cores.get(abs);
    if (!c) cores.set(abs, c = monthCore(data, Math.floor(abs / 12), abs % 12, otSpans, days));
    return c;
  };
  coresOf.set(data, at);
  return at;
}

/** Suma `monthSummary().overtimeMinutes` od stycznia do `toMonth` włącznie: każdy miesiąc liczony raz, bez kwot i odpoczynków. */
export function yearOvertimeMinutes(data: ShiftData, year: number, toMonth: number): number {
  const coreAt = monthCores(data);
  let minutes = 0;
  for (let m = 0; m <= toMonth; m++) {
    minutes += coreAt(year * 12 + m).dailyOvertime;
    const p = settlementPeriod(year, m, data.settlementMonths, data.settlementStart);
    const first = p.year * 12 + p.startMonth;
    if (year * 12 + m === first + p.months - 1) minutes += periodOvertimeOf(Array.from({ length: p.months }, (_, i) => coreAt(first + i)));
  }
  return minutes;
}

/**
 * Podsumowanie miesiąca (`month` od 0). Dzień należy do miesiąca, w którym
 * zmiana się zaczęła. Nadgodziny = dobowe (`dailyOvertimeSpans`) plus
 * przekroczenie normy okresu rozliczeniowego przez pozostałe godziny
 * (art. 151 § 1 KP) — to drugie wykazane w ostatnim miesiącu okresu, bo
 * dopiero wtedy wiadomo, czy norma została przekroczona. Dodatek
 * (art. 151¹ KP) do stawki, którą każda godzina dostała już w podstawie:
 * 100% w nocy, w niedzielę i święto wolne wg grafiku, w dzień wolny za
 * niedzielę lub święto oraz za przekroczenie normy okresu, 50% za pozostałe nadgodziny dobowe.
 */
export function monthSummary(data: ShiftData, year: number, month: number): MonthSummary {
  const coreAt = monthCores(data);
  const c = coreAt(year * 12 + month);
  const rate = hourlyRateIn(data, monthPrefix(year, month).slice(0, -1));
  const p = settlementPeriod(year, month, data.settlementMonths, data.settlementStart);
  // Miesiąc liczony od początku okresu — okres może przechodzić przez Nowy Rok.
  const index = (year - p.year) * 12 + month - p.startMonth;
  const cores = Array.from({ length: p.months }, (_, i) => coreAt(p.year * 12 + p.startMonth + i));
  const sum = (f: (m: MonthCore) => number, upTo: number = p.months) => cores.slice(0, upTo).reduce((acc, m) => acc + f(m), 0);
  const periodNorm = sum((m) => m.normMinutes);
  const isLast = index === p.months - 1;
  // Godziny już uznane za nadgodziny dobowe nie liczą się drugi raz do normy.
  const worked = sum((m) => m.minutes - m.dailyOvertime);
  // Przy niepełnym etacie nadgodziny zaczynają się ponad normę pełnego etatu albo ponad granicę
  // z umowy (art. 151 § 5 KP); między normą etatu a tą granicą są godziny ponadwymiarowe.
  const periodOvertime = isLast ? periodOvertimeOf(cores) : 0;
  const extraTime = isLast ? Math.max(0, worked - periodNorm) - periodOvertime : 0;
  // Przekroczenie normy okresu zawsze 100% (art. 151¹ § 2 KP).
  // M6: nadgodziny okresowe wyceniamy średnią stawką godzinową okresu (zarobek z godzin / godziny),
  // a nie ogólną stawką — rodzaje z własną stawką zmieniają wartość godziny.
  const periodMinutes = sum((m) => m.minutes);
  const periodBase = sum((m) => m.base);
  const periodRate = periodMinutes > 0 && periodBase > 0 ? periodBase / (periodMinutes / 60) : rate;
  // Dodatek 100% (noc, niedziela, święto, przekroczenie normy okresu) i 50% (reszta nadgodzin dobowych) — osobno w rachunku.
  const premium100 = round2(c.premium100 + (periodOvertime / 60) * periodRate);
  const premium50 = round2(c.premium50);
  const prefix = monthPrefix(year, month);
  // Premie tego miesiąca (kwoty brutto) dolicza się do zarobku, nie do godzin ani norm.
  const monthKey = prefix.slice(0, -1);
  const bonuses = (data.bonuses ?? []).filter((b) => b.month === monthKey);
  const bonusTotal = round2(bonuses.reduce((acc, b) => acc + b.amount, 0));
  const byType = data.types.map((t) => c.totals.get(t.id)).filter((t): t is ShiftTypeTotal => !!t);
  // Podstawa liczona jak w rachunku: każda pozycja rodzaju zaokrąglona osobno, żeby suma linii zgadzała się z `earnings` co do grosza.
  const basePay = round2(byType
    .filter((t) => !isAbsence(t.type))
    .reduce((acc, t) => acc + round2((t.minutes / 60) * (t.type.rate ?? rate)), 0));
  const overtimePremium = round2(premium100 + premium50);

  return {
    daysWorked: c.daysWorked,
    minutes: c.minutes,
    nightMinutes: c.night,
    normMinutes: c.normMinutes,
    extraTimeMinutes: extraTime,
    overtimeMinutes: c.dailyOvertime + periodOvertime,
    dailyOvertimeMinutes: c.dailyOvertime,
    overtime100Minutes: c.daily100 + periodOvertime,
    absenceDays: c.absenceDays,
    earnings: round2(basePay + overtimePremium + bonusTotal),
    basePay,
    overtimePremium,
    overtimePremium100: premium100,
    overtimePremium50: premium50,
    bonuses,
    bonusTotal,
    byType,
    shortRests: shortRests(data).filter((r) => r.dayKey.startsWith(prefix)),
    weeklyRestShort: weeklyRestShort(data, prefix),
    period: p.months === 1 ? null : {
      ...p,
      normMinutes: periodNorm,
      // Do bieżącego miesiąca włącznie — tyle, ile już wiadomo.
      minutes: sum((m) => m.minutes, index + 1),
      isLast,
    },
  };
}

export interface ShiftOccurrence {
  dayKey: string;
  type: ShiftType;
  entry: DayEntry;
  start: Date;
  end: Date;
  /** Druga zmiana dnia: zapis idzie pod `secondShiftKey(dayKey)`. */
  second?: true;
}

/**
 * Zmiana spod klucza wpisu (dzień albo `secondShiftKey`); `null` = bez zmiany albo urlop. Akcja „Koniec zmiany” z powiadomienia
 * (G4.1). Druga, która po usunięciu pierwszej została jedyną, znajduje się też pod dawnym kluczem.
 */
export function shiftOccurrenceOn(data: ShiftData, entryKey: string): ShiftOccurrence | null {
  const day = dayOfEntryKey(entryKey);
  const all = shiftOccurrencesOn(data, day);
  if (!isSecondShiftKey(entryKey)) return all.find((o) => !o.second) ?? null;
  return all.find((o) => o.second) ?? (all.length === 1 ? all[0] : null);
}

/** Zmiany pracy dnia (najwyżej dwie), od wcześniejszej. */
export function shiftOccurrencesOn(data: ShiftData, dayKey: string): ShiftOccurrence[] {
  return occurrences(data, dayKey, new Map(data.types.map((t) => [t.id, t])));
}

function occurrences(data: ShiftData, dayKey: string, typesById: Map<string, ShiftType>): ShiftOccurrence[] {
  const [y, m, d] = dayKey.split("-").map(Number);
  const out: ShiftOccurrence[] = [];
  for (const { type, entry, second } of dayShifts(data, typesById, dayKey)) {
    const span = isWorkType(type) ? shiftSpan(type) : null;
    if (!span) continue;
    const start = new Date(y, m - 1, d, 0, span.from);
    const end = new Date(y, m - 1, d, 0, span.to + (entry.extraMin ?? 0));
    out.push({ dayKey, type, entry, start, end, ...(second ? { second } : {}) });
  }
  return out;
}

/**
 * Zmiana trwająca teraz (także nocna z wczoraj) i najbliższa następna,
 * szukana do `horizonDays` dni naprzód.
 */
export function currentAndNextShift(data: ShiftData, now: Date, horizonDays = 60): { current: ShiftOccurrence | null; next: ShiftOccurrence | null } {
  const typesById = new Map(data.types.map((t) => [t.id, t]));
  let current: ShiftOccurrence | null = null;
  let next: ShiftOccurrence | null = null;
  for (let i = -1; i <= horizonDays && !next; i++) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i);
    const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    for (const occ of occurrences(data, k, typesById)) {
      if (occ.start <= now && now < occ.end) current = occ;
      else if (occ.start > now) next ??= occ;
    }
  }
  return { current, next };
}

/** Ile po planowanym końcu zmiany nadal da się ją zamknąć przyciskiem „Koniec zmiany teraz” (nadgodziny). */
const FINISH_GRACE_MS = 4 * 60 * 60 * 1000;

/**
 * Zmiana, która właśnie się skończyła (w oknie łaski) i nie trwa już teraz — ktoś zostaje dłużej,
 * więc karta ma nadal pokazać „Koniec zmiany teraz”. Najnowsza, jeśli takich kilka.
 */
export function recentlyEndedShift(data: ShiftData, now: Date, graceMs = FINISH_GRACE_MS): ShiftOccurrence | null {
  const typesById = new Map(data.types.map((t) => [t.id, t]));
  let found: ShiftOccurrence | null = null;
  for (let i = -1; i <= 0; i++) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i);
    const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    for (const occ of occurrences(data, k, typesById)) {
      const end = occ.end.getTime();
      if (end <= now.getTime() && now.getTime() - end < graceMs && (!found || end > found.end.getTime())) found = occ;
    }
  }
  return found;
}

/** Czy zmiana wpisana na dziś (przy dwóch: każda) już się skończyła. Nocka z wczoraj się nie liczy: po niej może być jeszcze dzisiejsza zmiana. */
export function todayShiftDone(data: ShiftData, now: Date): boolean {
  const key = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  const all = shiftOccurrencesOn(data, key);
  return all.length > 0 && all.every((o) => o.end.getTime() <= now.getTime());
}

/**
 * Podsumowanie miesiąca tylko za dni do `todayKey` włącznie — „przepracowane do dziś”.
 * Premie pomijamy (są miesięczne i wchodzą do prognozy na koniec miesiąca).
 */
export function monthSummaryToDate(data: ShiftData, year: number, month: number, todayKey: string): MonthSummary {
  const upTo = (entries: Record<string, DayEntry>) => Object.fromEntries(Object.entries(entries).filter(([k]) => k <= todayKey));
  return monthSummary({ ...data, days: upTo(data.days), second: data.second && upTo(data.second), bonuses: [] }, year, month);
}

/** Tygodniowy odpoczynek ciągły — art. 133 § 1 KP (35 h w każdym 7-dniowym okresie). */
const WEEK_REST_MINUTES = 35 * 60;

export interface ShortWeekRest {
  /** Pierwszy dzień tygodnia (liczonego od początku okresu rozliczeniowego), `RRRR-MM-DD`. */
  weekStart: string;
  /** Najdłuższy ciągły odpoczynek w tym tygodniu (minuty). */
  restMinutes: number;
}

/**
 * Tygodnie z co najmniej jedną zmianą w miesiącu `prefix` (`RRRR-MM-`), w których najdłuższy
 * ciągły odpoczynek jest krótszy niż 35 h. Tydzień to 7 kolejnych dni od pierwszego dnia okresu
 * rozliczeniowego (art. 128 § 3 pkt 2 KP), nie od poniedziałku; niepełny tydzień na końcu okresu
 * nie jest sprawdzany. Odpoczynek musi mieścić się w tygodniu — wolne sprzed jego początku się nie liczy.
 */
export function weeklyRestShort(data: ShiftData, prefix: string): ShortWeekRest[] {
  const spans = shiftSpansMs(data);
  const [py, pm] = prefix.split("-").map(Number);
  const p = settlementPeriod(py, pm - 1, data.settlementMonths, data.settlementStart);
  const periodEnd = new Date(p.year, p.startMonth + p.months, 1).getTime();
  const out: ShortWeekRest[] = [];
  for (let i = 0; ; i++) {
    const ws = new Date(p.year, p.startMonth, 1 + 7 * i).getTime();
    const we = new Date(p.year, p.startMonth, 8 + 7 * i).getTime();
    if (we > periodEnd) break;
    if (!spans.some((s) => s.key.startsWith(prefix) && s.start >= ws && s.start < we)) continue;
    let cursor = ws;
    let longest = 0;
    for (const s of spans) {
      if (s.start >= we || s.end <= ws) continue;
      longest = Math.max(longest, s.start - cursor);
      cursor = Math.max(cursor, s.end);
    }
    longest = Math.max(longest, we - cursor);
    const restMinutes = Math.round(longest / 60_000);
    if (restMinutes < WEEK_REST_MINUTES) out.push({ weekStart: localKey(new Date(ws)), restMinutes });
  }
  return out;
}
