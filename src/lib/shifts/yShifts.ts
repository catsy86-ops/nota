import * as Y from "yjs";
import { BONUS_MAX_PER_DATA, cleanBonus, cleanPaidGross, DEFAULT_LEAVE_DAYS, DEFAULT_PATTERNS, DEFAULT_SHIFT_TYPES, dayOfEntryKey, dayType, isWorkType, migrate, secondShiftKey, shiftHours, type DayEntry, type SettlementMonths, type ShiftBonus, type ShiftData, type ShiftPattern, type ShiftType, type WorkSystem } from "./model";
import { shiftMinutes } from "./time";
import { mergeStored } from "@/lib/extraFields";

/** Pola znane tej wersji (D1.1): reszta wpisu z dokumentu przechodzi przy zapisie (`mergeStored`). */
const DAY_KNOWN = ["type", "note", "extraMin", "offSchedule", "inLieu", "plannedMin", "timeOff", "hours", "customHours"];
const TYPE_KNOWN = ["id", "name", "short", "color", "start", "end", "breakMin", "breakAt", "alarmMin", "rate", "kind", "absenceKind", "dayOff", "order"];
const PATTERN_KNOWN = ["id", "name", "steps", "order", "anchor", "appliedUntil", "kind"];
const BONUS_KNOWN = ["id", "month", "name", "amount"];

/**
 * Grafik w Y.Doc — tym samym, który niosą synchronizacja P2P i plik, więc
 * zmiany przechodzą między urządzeniami bez osobnego transportu.
 *
 * Każdy dzień, rodzaj i cykl to osobny wpis mapy (wartość = zwykły obiekt):
 * dwa telefony malujące różne dni scalają się bez strat, a ten sam dzień
 * wygrywa jedna wersja w całości. Rodzaje i cykle niosą `order`, bo kolejność
 * kluczy w Y.Map nie jest ta sama na każdym urządzeniu.
 *
 * Rodzaje i cykle startowe nie są zapisywane, dopóki ktoś ich nie zmieni
 * (`typesInit`/`patternsInit`) — świeże urządzenie, które zapisałoby domyślne
 * od razu, mogłoby przy scaleniu nadpisać czyjeś poprawki tych samych id.
 */

type Meta = "hourlyRate" | "nightRate" | "workSystem" | "settlementMonths" | "settlementStart" | "fte" | "leaveDays" | "overtimeFrom" | "sundayFrom" | "nightFrom" | "alarmBeforeMin" | "typesInit" | "patternsInit" | "presetBudowa" | "presetDniowka";

/** Origin transakcji Grafiku — odróżnia lokalne zmiany od tych z sieci i z migracji. */
/** Zmiany bez cofania: import, przywracanie kopii, migracje i Cofnij z tostu. Nie trafiają na stos Ctrl+Z. */
const PAID_GROSS_PREFIX = "paidGross:";
/** Poprzednia stawka obowiązująca do tego miesiąca włącznie (T2): `rateUntil:YYYY-MM` → zł/h. */
const RATE_UNTIL_PREFIX = "rateUntil:";

/** Wypłaty z mapy `meta` (B5), oczyszczone tak samo jak w `migrate`. */
function readMonths(meta: Y.Map<unknown>, prefix: string): Record<string, number> {
  const raw: Record<string, unknown> = {};
  meta.forEach((v, k) => { if (k.startsWith(prefix)) raw[k.slice(prefix.length)] = v; });
  return cleanPaidGross(raw);
}

export const SHIFTS_SYSTEM_ORIGIN = "shifts-system";
const SHIFTS_ORIGIN = "shifts";

/** Do „Cofnij” po usunięciu rodzaju: tylko to, co usunięcie zabrało. */
export interface DeletedShiftType {
  type: ShiftType;
  days: Record<string, DayEntry>;
  patterns: ShiftPattern[];
}

const localDayKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** Kolejność wpisu; od peera może przyjść cokolwiek, więc nie-liczba to 0. */
const orderOf = (v: { order?: unknown }) => (typeof v.order === "number" && Number.isFinite(v.order) ? v.order : 0);
// Remis (dwa telefony bez łączności nadają ten sam `order` z `nextOrder`) rozstrzyga id — inaczej kolejność zależała
// od kolejności odbioru i różniła się między urządzeniami (Z-17.9, §6.1).
const byOrder = <T extends { order?: unknown; id?: unknown }>(a: T, b: T) =>
  orderOf(a) - orderOf(b) || (String(a.id) < String(b.id) ? -1 : String(a.id) > String(b.id) ? 1 : 0);
/** Wartości mapy bez śmieci od peera (`null`, napisy) — `migrate` dostaje same obiekty, sortowanie się nie wywraca. */
const objectValues = <T extends object>(m: Y.Map<T>): T[] => Array.from(m.values()).filter((v): v is T => !!v && typeof v === "object");

/** Nazwy map jednego grafiku (bez prefiksu). Pierwszy grafik („main”) używa ich wprost — dane sprzed wielu grafików zostają na miejscu. */
export const SHIFTS_MAP_BASE_NAMES = ["shiftTypes", "shiftDays", "shiftPatterns", "shiftBonuses", "shiftMeta", "shiftMigrations"] as const;
export const MAIN_SCHEDULE_ID = "main";

/** Nazwa mapy dla danego grafiku: „main” bez prefiksu, pozostałe z identyfikatorem. */
export function shiftsMapName(scheduleId: string, base: (typeof SHIFTS_MAP_BASE_NAMES)[number]): string {
  return scheduleId === MAIN_SCHEDULE_ID ? base : `${scheduleId}:${base}`;
}

/** Grafik jako zestaw map w dokumencie. Każdy grafik ma własne `types`, `days`, cykle, premie i migracje. */
export function createYShifts(doc: Y.Doc, scheduleId: string = MAIN_SCHEDULE_ID) {
  const types = doc.getMap<ShiftType>(shiftsMapName(scheduleId, "shiftTypes"));
  const days = doc.getMap<DayEntry>(shiftsMapName(scheduleId, "shiftDays"));
  const patterns = doc.getMap<ShiftPattern>(shiftsMapName(scheduleId, "shiftPatterns"));
  const bonuses = doc.getMap<ShiftBonus>(shiftsMapName(scheduleId, "shiftBonuses"));
  const meta = doc.getMap<unknown>(shiftsMapName(scheduleId, "shiftMeta"));
  /** Urządzenia, których stary zapis jest już w dokumencie (id urządzenia → czas). */
  const migrations = doc.getMap<number>(shiftsMapName(scheduleId, "shiftMigrations"));

  let snapshot: ShiftData | null = null;
  const listeners = new Set<() => void>();
  const onChange = () => {
    snapshot = null;
    listeners.forEach((l) => l());
  };
  for (const m of [types, days, patterns, bonuses, meta]) m.observe(onChange);

  /** Projekcja dokumentu na `ShiftData`, przez `migrate` — śmieci od peera nie wywrócą widoku. */
  function get(): ShiftData {
    if (snapshot) return snapshot;
    const settings: Record<string, unknown> = {};
    for (const k of ["hourlyRate", "nightRate", "workSystem", "settlementMonths", "settlementStart", "fte", "leaveDays", "overtimeFrom", "sundayFrom", "nightFrom", "alarmBeforeMin"] as const) if (meta.has(k)) settings[k] = meta.get(k);
    snapshot = migrate({
      version: 2,
      ...settings,
      types: meta.get("typesInit") ? objectValues(types).sort(byOrder) : undefined,
      patterns: meta.get("patternsInit") ? objectValues(patterns).sort(byOrder) : undefined,
      days: Object.fromEntries(days.entries()),
      bonuses: objectValues(bonuses),
      paidGross: readMonths(meta, PAID_GROSS_PREFIX),
      rateUntil: readMonths(meta, RATE_UNTIL_PREFIX),
    });
    return snapshot;
  }

  function subscribe(cb: () => void): () => void {
    listeners.add(cb);
    return () => listeners.delete(cb);
  }

  const transact = (fn: () => void, origin: string = SHIFTS_ORIGIN) => doc.transact(fn, origin);
  const transactSystem = (fn: () => void) => doc.transact(fn, SHIFTS_SYSTEM_ORIGIN);

  // Cofnij (Ctrl+Z) dla Grafiku: tylko lokalne zmiany dni. Zmiany z innego urządzenia (origin dostawcy)
  // i zapisy systemowe nie są śledzone, więc Ctrl+Z nie cofa cudzych ani importowanych danych.
  const undoManager = new Y.UndoManager([days], { trackedOrigins: new Set([SHIFTS_ORIGIN]), captureTimeout: 400 });

  /** Przed pierwszą zmianą rodzajów zapisuje widoczne startowe — od teraz żyją w dokumencie. */
  function ensureTypes() {
    if (meta.get("typesInit")) return;
    DEFAULT_SHIFT_TYPES.forEach((t, i) => types.set(t.id, { ...t, order: i }));
    meta.set("typesInit", true);
  }

  function ensurePatterns() {
    if (meta.get("patternsInit")) return;
    DEFAULT_PATTERNS.forEach((p, i) => patterns.set(p.id, { ...p, order: i }));
    meta.set("patternsInit", true);
  }

  const nextOrder = <T extends { order?: number }>(m: Y.Map<T>) => Math.max(-1, ...objectValues(m).map(orderOf)) + 1;

  /**
   * Druga zmiana bez pierwszej (pierwszą usunęła starsza wersja) staje się pierwszą. Odczyt robi to samo w pamięci (`migrate`),
   * a tu, w transakcji zapisu dnia, wyrównuje się dokument.
   */
  function settle(dayKey: string): void {
    const other = secondShiftKey(dayKey);
    const entry = days.get(other);
    if (!entry || days.get(dayKey)) return;
    days.set(dayKey, entry);
    days.delete(other);
  }

  /** Godziny zmiany, którą urlop zastępuje w tym dniu (`plannedMin`); `undefined`, gdy to nie urlop nad pracą. */
  function plannedMinutesFor(dayKey: string, typeId: string, prev: DayEntry | undefined): number | undefined {
    const types = get().types;
    if (types.find((t) => t.id === typeId)?.kind !== "absence" || !prev) return undefined;
    const base = types.find((t) => t.id === prev.type);
    if (!base || base.kind === "absence") return undefined;
    // Urlop zastępuje cały dzień, więc także drugą zmianę (`setDayShift` ją zdejmuje).
    const other = days.get(secondShiftKey(dayKey));
    const otherBase = other && types.find((t) => t.id === other.type);
    return shiftMinutes(base) + (otherBase && isWorkType(otherBase) ? shiftMinutes(dayType(otherBase, other)) : 0);
  }

  /**
   * Ustawia zmianę na dzień; `null` czyści dzień, ta sama zmiana nic nie robi.
   * Zmiana rodzaju zachowuje notatkę i szczegóły dnia (`extraMin`, `offSchedule`, `inLieu`):
   * to, co użytkownik wpisał przy dniu, nie znika przy malowaniu innym pędzlem.
   * Własne godziny (`hours`, `customHours`) i `timeOff` zdejmowane — należą do starego rodzaju.
   * Druga zmiana: `null` czyści cały dzień, inny rodzaj pracy ją zostawia, a nieobecność i dzień wolny w miejscu pracy
   * zastępują obie (inaczej w dniu L4 liczyłyby się godziny).
   */
  function setDayShift(dayKey: string, typeId: string | null): void {
    transact(() => {
      settle(dayKey);
      const other = secondShiftKey(dayKey);
      const prev = days.get(dayKey);
      if (!typeId) { if (prev) days.delete(dayKey); if (days.has(other)) days.delete(other); return; }
      if (prev?.type === typeId) return;
      const next: DayEntry = { type: typeId };
      if (prev?.note) next.note = prev.note;
      if (prev?.extraMin) next.extraMin = prev.extraMin;
      if (prev?.offSchedule) next.offSchedule = true;
      if (prev?.inLieu) next.inLieu = true;
      const planned = plannedMinutesFor(dayKey, typeId, prev);
      if (planned) next.plannedMin = planned;
      const works = (id: string | undefined) => { const t = get().types.find((x) => x.id === id); return !!t && isWorkType(t); };
      if (days.has(other) && works(prev?.type) && !works(typeId)) days.delete(other);
      days.set(dayKey, mergeStored(next, days.get(dayKey), DAY_KNOWN) as DayEntry);
    });
  }

  /**
   * Zapisuje pełny wpis (rodzaj, notatka, odchylenie); `null` go usuwa. Klucz dnia to pierwsza zmiana, `secondShiftKey` — druga.
   * `second` zapisuje obie jednym krokiem; bez niego druga zostaje nietknięta, a po usunięciu pierwszej wchodzi na jej miejsce.
   */
  function setDayEntry(entryKey: string, entry: DayEntry | null, second?: DayEntry | null): void {
    const day = dayOfEntryKey(entryKey);
    const put = (key: string, e: DayEntry | null) => {
      if (e) days.set(key, mergeStored(e, days.get(key), DAY_KNOWN) as DayEntry);
      else if (days.has(key)) days.delete(key);
    };
    transact(() => {
      settle(day);
      put(entryKey, entry);
      if (second !== undefined) put(secondShiftKey(day), second);
      settle(day);
    });
  }

  /**
   * Zapisuje zmienione dni z `next` (`null` = wyczyść). Zwraca ich poprzednie
   * wartości — „Cofnij” przywraca tylko te dni, a nie cały grafik, więc nie
   * kasuje tego, co w międzyczasie przyszło z innego urządzenia. Klucze jak w dokumencie: drugą zmianę dnia
   * podaje się osobno (`secondShiftKey`).
   */
  function writeDays(next: Record<string, DayEntry | null>, origin: string = SHIFTS_ORIGIN): Record<string, DayEntry | null> {
    const before: Record<string, DayEntry | null> = {};
    transact(() => {
      const touched = new Set(Object.keys(next).map(dayOfEntryKey));
      touched.forEach(settle);
      for (const [k, entry] of Object.entries(next)) {
        before[k] = days.get(k) ?? null;
        if (entry) days.set(k, entry);
        else days.delete(k);
      }
      // Została sama druga zmiana: wchodzi na miejsce pierwszej, a „Cofnij” musi znać oba wpisy.
      for (const day of touched) {
        const other = secondShiftKey(day);
        if (days.get(day) || !days.get(other)) continue;
        if (!(day in before)) before[day] = null;
        if (!(other in before)) before[other] = days.get(other) ?? null;
        settle(day);
      }
    }, origin);
    return before;
  }

  /**
   * Zapisuje rodzaj. Gdy zmieniają się jego godziny, dni sprzed `todayKey`
   * dostają kopię dotychczasowych — wrzesień nie przelicza się po tym, jak
   * „Dzień” od października zaczyna się godzinę później.
   */
  function saveShiftType(type: ShiftType, todayKey = localDayKey(new Date())): void {
    transact(() => {
      const before = get().types.find((t) => t.id === type.id);
      ensureTypes();
      const prev = types.get(type.id);
      if (before && (before.start !== type.start || before.end !== type.end || before.breakMin !== type.breakMin || before.breakAt !== type.breakAt)) {
        const hours = shiftHours(before);
        days.forEach((e, k) => { if (e.type === type.id && k < todayKey && !e.hours) days.set(k, { ...e, hours }); });
      }
      types.set(type.id, mergeStored({ ...type, order: prev?.order ?? type.order ?? nextOrder(types) }, types.get(type.id), TYPE_KNOWN) as ShiftType);
    });
  }

  /** Usuwa rodzaj razem z jego dniami i krokami w cyklach. */
  function deleteShiftType(id: string): DeletedShiftType | null {
    const type = get().types.find((t) => t.id === id);
    if (!type) return null;
    const removed: DeletedShiftType = { type, days: {}, patterns: [] };
    transact(() => {
      ensureTypes();
      ensurePatterns();
      types.delete(id);
      days.forEach((e, k) => { if (e.type === id) removed.days[k] = e; });
      for (const k of Object.keys(removed.days)) days.delete(k);
      patterns.forEach((p) => {
        if (!p.steps.includes(id)) return;
        removed.patterns.push(p);
        patterns.set(p.id, { ...p, steps: p.steps.map((s) => (s === id ? null : s)) });
      });
    });
    return removed;
  }

  /** Odwraca `deleteShiftType`; dni ustawione od tamtej pory na innym urządzeniu zostają. */
  function restoreShiftType({ type, days: removedDays, patterns: removedPatterns }: DeletedShiftType): void {
    transact(() => {
      types.set(type.id, type);
      for (const [k, e] of Object.entries(removedDays)) if (!days.has(k)) days.set(k, e);
      for (const p of removedPatterns) if (patterns.has(p.id)) patterns.set(p.id, p);
    });
  }

  function addDefaultShiftTypes(): void {
    transact(() => {
      ensureTypes();
      let order = nextOrder(types);
      for (const t of DEFAULT_SHIFT_TYPES) if (!types.has(t.id)) types.set(t.id, { ...t, order: order++ });
    });
  }

  /**
   * Jednorazowo dokłada rodzaj startowy dodany w nowszej wersji (np. „Budowa”) do
   * grafiku, który ma już własne rodzaje. Znacznik w dokumencie: usunięty rodzaj
   * nie wraca, a dwa urządzenia dodają ten sam wpis (to samo id). Pusty zestaw
   * rodzajów (ktoś usunął wszystkie) zostaje pusty.
   */
  function addPresetOnce(marker: Extract<Meta, "presetBudowa" | "presetDniowka">, id: string): void {
    if (meta.get(marker)) return;
    const preset = DEFAULT_SHIFT_TYPES.find((t) => t.id === id);
    transact(() => {
      if (preset && meta.get("typesInit") && types.size > 0 && !types.has(id)) types.set(id, { ...preset, order: nextOrder(types) });
      meta.set(marker, true);
    }, "shifts-migration");
  }

  function savePattern(pattern: ShiftPattern): void {
    transact(() => {
      ensurePatterns();
      const prev = patterns.get(pattern.id);
      patterns.set(pattern.id, mergeStored({ ...pattern, order: prev?.order ?? pattern.order ?? nextOrder(patterns) }, patterns.get(pattern.id), PATTERN_KNOWN) as ShiftPattern);
    });
  }

  function deletePattern(id: string): void {
    transact(() => { ensurePatterns(); patterns.delete(id); });
  }

  /** Zapis premii (dodanie albo poprawka o tym samym id). `false` = niepoprawne dane albo pełna lista. */
  function saveBonus(bonus: ShiftBonus): boolean {
    const clean = cleanBonus(bonus);
    if (!clean) return false;
    if (!bonuses.has(clean.id) && bonuses.size >= BONUS_MAX_PER_DATA) return false;
    transact(() => bonuses.set(clean.id, mergeStored(clean, bonuses.get(clean.id), BONUS_KNOWN) as ShiftBonus));
    return true;
  }

  /** Usunięcie premii; zwraca ją, żeby dało się cofnąć. */
  function deleteBonus(id: string): ShiftBonus | null {
    const prev = cleanBonus(bonuses.get(id));
    if (!prev) return null;
    transact(() => bonuses.delete(id));
    return prev;
  }

  /** Wypłata brutto miesiąca (B5): klucz `paidGross:YYYY-MM` w mapie `meta`; 0 usuwa wpis. */
  function setPaidGross(month: string, amount: number): void {
    transact(() => {
      const key = PAID_GROSS_PREFIX + month;
      if (amount > 0) meta.set(key, Math.round(amount * 100) / 100);
      else meta.delete(key);
    });
  }

  /**
   * Nowa stawka obowiązuje od miesiąca `month` (`YYYY-MM`). Poprzednia zostaje przy wcześniejszych miesiącach, jeśli są
   * w nich jakieś dni i nie mają już swojej. Pole zapisuje się przy każdym znaku, więc zapamiętuje się tylko stawka sprzed
   * pisania (`before`; bez niej pierwsza cyfra „45” zostawała w minionych miesiącach jako 4 zł), a powrót do niej zdejmuje wpis.
   */
  function changeRate(rate: number, month: string, before?: number): void {
    const { hourlyRate: current, rateUntil = {}, days: worked } = get();
    if (current === rate) return;
    const prev = before ?? current;
    const [y, m] = month.split("-").map(Number);
    const last = m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
    const covered = Object.keys(rateUntil).filter((k) => k >= last);
    transact(() => {
      if (covered.length === 1 && rateUntil[last] === rate) meta.delete(RATE_UNTIL_PREFIX + last);
      else if (covered.length === 0 && prev > 0 && prev !== rate && Object.keys(worked).some((day) => day < month)) meta.set(RATE_UNTIL_PREFIX + last, prev);
      meta.set("hourlyRate", rate);
    });
  }

  /** Przesuwa koniec poprzedniej stawki na miesiąc `to`; `null` ją usuwa i te miesiące biorą następną. */
  function moveRateUntil(from: string, to: string | null): void {
    const rate = get().rateUntil?.[from];
    if (rate !== undefined) transact(() => { meta.delete(RATE_UNTIL_PREFIX + from); if (to) meta.set(RATE_UNTIL_PREFIX + to, rate); });
  }

  function restoreRateUntil(month: string, rate: number): void {
    transact(() => meta.set(RATE_UNTIL_PREFIX + month, rate));
  }

  function setMeta(key: Meta, value: number | WorkSystem | SettlementMonths | boolean): void {
    transact(() => { if (meta.get(key) !== value) meta.set(key, value); });
  }

  /** Cały Grafik naraz (przywrócenie kopii) — zastępuje, nie scala. */
  function replaceAll(data: ShiftData): void {
    transactSystem(() => {
      for (const m of [types, days, patterns, bonuses] as Y.Map<unknown>[]) for (const k of Array.from(m.keys())) m.delete(k);
      data.types.forEach((t, i) => types.set(t.id, { ...t, order: i }));
      data.patterns.forEach((p, i) => patterns.set(p.id, { ...p, order: i }));
      for (const b of data.bonuses ?? []) if (cleanBonus(b)) bonuses.set(b.id, cleanBonus(b) as ShiftBonus);
      for (const [k, e] of Object.entries(data.days)) days.set(k, e);
      for (const [k, e] of Object.entries(data.second ?? {})) days.set(secondShiftKey(k), e);
      meta.set("hourlyRate", data.hourlyRate);
      meta.set("nightRate", data.nightRate ?? 0);
      meta.set("workSystem", data.workSystem);
      meta.set("settlementMonths", data.settlementMonths);
      meta.set("settlementStart", data.settlementStart);
      meta.set("fte", data.fte);
      meta.set("leaveDays", data.leaveDays);
      meta.set("overtimeFrom", data.overtimeFrom);
      meta.set("sundayFrom", data.sundayFrom);
      meta.set("nightFrom", data.nightFrom);
      if (data.alarmBeforeMin !== undefined) meta.set("alarmBeforeMin", data.alarmBeforeMin);
      for (const k of Array.from(meta.keys())) if (k.startsWith(PAID_GROSS_PREFIX) || k.startsWith(RATE_UNTIL_PREFIX)) meta.delete(k);
      for (const [month, v] of Object.entries(cleanPaidGross(data.rateUntil))) meta.set(RATE_UNTIL_PREFIX + month, v);
      for (const [month, v] of Object.entries(cleanPaidGross(data.paidGross))) meta.set(PAID_GROSS_PREFIX + month, v);
      meta.set("typesInit", true);
      meta.set("patternsInit", true);
    });
  }

  /**
   * Dokłada dane z innego źródła (stary zapis w localStorage) bez nadpisywania
   * tego, co już jest w dokumencie — np. dni, które przyszły z drugiego telefonu.
   * Wywołana drugi raz z tym samym wejściem niczego nie zmienia.
   * `marker` ląduje w tej samej transakcji co dane: zapisują się na dysk
   * razem albo wcale, więc przerwany zapis oznacza tylko powtórkę migracji.
   */
  function mergeIn(data: ShiftData, marker?: string): void {
    transact(() => {
      if (marker) migrations.set(marker, Date.now());
      if (!meta.get("typesInit")) {
        data.types.forEach((t, i) => types.set(t.id, { ...t, order: i }));
        meta.set("typesInit", true);
      } else {
        let order = nextOrder(types);
        for (const t of data.types) if (!types.has(t.id)) types.set(t.id, { ...t, order: order++ });
      }
      if (!meta.get("patternsInit")) {
        data.patterns.forEach((p, i) => patterns.set(p.id, { ...p, order: i }));
        meta.set("patternsInit", true);
      } else {
        let order = nextOrder(patterns);
        for (const p of data.patterns) if (!patterns.has(p.id)) patterns.set(p.id, { ...p, order: order++ });
      }
      // Druga zmiana wchodzi tylko do dnia wziętego w całości ze źródła albo z tą samą pierwszą — nie do cudzego dnia.
      const sameDay = new Set<string>();
      for (const [k, e] of Object.entries(data.days)) {
        settle(k);
        if (!days.has(k)) { days.set(k, e); sameDay.add(k); } else if (days.get(k)?.type === e.type) sameDay.add(k);
      }
      for (const [k, e] of Object.entries(data.second ?? {})) if (sameDay.has(k) && !days.has(secondShiftKey(k))) days.set(secondShiftKey(k), e);
      for (const b of data.bonuses ?? []) {
        const clean = cleanBonus(b);
        if (clean && !bonuses.has(clean.id) && bonuses.size < BONUS_MAX_PER_DATA) bonuses.set(clean.id, clean);
      }
      // Własna stawka = własna historia: dawne granice z kopii policzyłyby miesiące po podwyżce ze starej stawki.
      const ownRate = meta.has("hourlyRate");
      if (!ownRate && data.hourlyRate) meta.set("hourlyRate", data.hourlyRate);
      if (!meta.has("nightRate") && data.nightRate) meta.set("nightRate", data.nightRate);
      if (!meta.has("workSystem")) meta.set("workSystem", data.workSystem);
      if (!meta.has("settlementMonths") && data.settlementMonths !== 1) meta.set("settlementMonths", data.settlementMonths);
      if (!meta.has("settlementStart") && data.settlementStart !== 0) meta.set("settlementStart", data.settlementStart);
      if (!meta.has("fte") && data.fte !== 1) meta.set("fte", data.fte);
      if (!meta.has("leaveDays") && data.leaveDays !== DEFAULT_LEAVE_DAYS) meta.set("leaveDays", data.leaveDays);
      if (!meta.has("overtimeFrom") && data.overtimeFrom !== 1) meta.set("overtimeFrom", data.overtimeFrom);
      if (!meta.has("sundayFrom") && data.sundayFrom !== 6) meta.set("sundayFrom", data.sundayFrom);
      if (!meta.has("nightFrom") && data.nightFrom !== 22) meta.set("nightFrom", data.nightFrom);
      if (!meta.has("alarmBeforeMin") && data.alarmBeforeMin !== undefined) meta.set("alarmBeforeMin", data.alarmBeforeMin);
      for (const [month, v] of Object.entries(cleanPaidGross(data.paidGross))) {
        if (!meta.has(PAID_GROSS_PREFIX + month)) meta.set(PAID_GROSS_PREFIX + month, v);
      }
      if (!ownRate) for (const [month, v] of Object.entries(cleanPaidGross(data.rateUntil))) {
        if (!meta.has(RATE_UNTIL_PREFIX + month)) meta.set(RATE_UNTIL_PREFIX + month, v);
      }
    }, "shifts-migration");
  }

  const isMerged = (marker: string) => migrations.has(marker);

  return {
    get, subscribe, isMerged,
    setDayShift, setDayEntry, writeDays, setPaidGross,
    undo: (): boolean => undoManager.undo() !== null,
    canUndo: (): boolean => undoManager.canUndo(),
    redo: (): boolean => undoManager.redo() !== null,
    canRedo: (): boolean => undoManager.canRedo(),
    /** Powiadamia, gdy zmienia się stos cofania/ponawiania (przyciski na telefonie). */
    subscribeUndo: (listener: () => void): (() => void) => {
      const events = ["stack-item-added", "stack-item-popped", "stack-cleared"] as const;
      events.forEach((e) => undoManager.on(e, listener));
      return () => events.forEach((e) => undoManager.off(e, listener));
    },
    saveShiftType, deleteShiftType, restoreShiftType, addDefaultShiftTypes, addPresetOnce,
    savePattern, deletePattern, saveBonus, deleteBonus, setMeta, changeRate, moveRateUntil, restoreRateUntil, replaceAll, mergeIn,
  };
}

export type YShifts = ReturnType<typeof createYShifts>;
