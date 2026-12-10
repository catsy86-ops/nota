import { describe, expect, it } from "vitest";
import type { ShiftData, ShiftType } from "./model";
import { currentAndNextShift, monthSummary, monthSummaryToDate, recentlyEndedShift, shiftOccurrenceOn, shortRests, weeklyRestShort } from "./summary";
import { TEST_EMPTY_SHIFT_DATA, TEST_SHIFT_TYPES } from "./testShiftTypes";

// A4.7 (testy mutacyjne, 2026-12-02): przypadki dopisane po przeglądzie mutantów, które przeżyły w `summary.ts`
// (Stryker, `stryker.config.json`). Każdy blok mówi, której pomyłki w kodzie nie łapały wcześniejsze testy.
// Mutanty równoważne (bez testu): w dobie pracowniczej mieści się najwyżej jedna następna zmiana (dni są kluczem),
// więc `headOt[j]` w pętli `later` jest zawsze 0, a `over += take` i `break` nie mają drugiego obrotu.

const day = TEST_SHIFT_TYPES.find((t) => t.id === "d")!;
const custom = (id: string, start: string, end: string): ShiftType => ({ ...day, id, start, end });
const data = (patch: Partial<ShiftData>): ShiftData => ({ ...TEST_EMPTY_SHIFT_DATA, ...patch });
const withTypes = (...extra: ShiftType[]) => [...TEST_SHIFT_TYPES, ...extra];

describe("nadgodziny dobowe (mutanty: limit systemu równoważnego, nadwyżka w dobie)", () => {
  it("system równoważny: limit to godziny z grafiku, ale nie mniej niż 8 h i nie więcej niż 12 h", () => {
    const thirteen = custom("t", "07:00", "20:00");
    const six = custom("s", "06:00", "12:00");
    const eq = (t: ShiftType, extraMin?: number) =>
      monthSummary(data({ types: withTypes(t), workSystem: "equivalent", days: { "2026-10-05": { type: t.id, ...(extraMin ? { extraMin } : {}) } } }), 2026, 9).dailyOvertimeMinutes;
    expect(eq(thirteen)).toBe(60);
    expect(eq(six, 120)).toBe(0);
    expect(eq(six, 180)).toBe(60);
  });

  it("krótka zmiana i następna w tej samej dobie: nadgodziny to tylko nadwyżka ponad 8 h", () => {
    // 18–22 (4 h) w poniedziałek, 6–14 we wtorek w dobie poniedziałkowej (do 18:00): 12 h w dobie = 4 h nadgodzin.
    const short = custom("s", "18:00", "22:00");
    const s = monthSummary(data({ types: withTypes(short), days: { "2026-10-05": { type: "s" }, "2026-10-06": { type: "d" } } }), 2026, 9);
    expect(s.dailyOvertimeMinutes).toBe(240);
  });

  it("najpierw koniec własnej zmiany, potem początek następnej — ma to znaczenie dla dodatku", () => {
    // Sob. 6–15 (9 h), nd. 5–13 w dobie sobotniej (do 6:00): 2 h nadgodzin = sob. 14–15 (50%) i nd. 5–6 (noc, 100%).
    const early = custom("e", "05:00", "13:00");
    const s = monthSummary(data({ types: withTypes(early), hourlyRate: 60, days: { "2026-10-03": { type: "d", extraMin: 60 }, "2026-10-04": { type: "e" } } }), 2026, 9);
    expect(s.dailyOvertimeMinutes).toBe(120);
    expect(s.overtime100Minutes).toBe(60);
  });
});

describe("zmiana dnia, bieżąca, następna i zakończona (mutanty granic i kluczy dnia)", () => {
  const night = TEST_SHIFT_TYPES.find((t) => t.id === "n")!;

  it("shiftOccurrenceOn: godziny z dopisanym czasem; dzień bez zmiany albo bez godzin — null", () => {
    const d = data({ types: withTypes(custom("x", "", "")), days: { "2026-10-05": { type: "d", extraMin: 60 }, "2026-10-06": { type: "x" } } });
    const occ = shiftOccurrenceOn(d, "2026-10-05")!;
    expect([occ.start, occ.end]).toEqual([new Date(2026, 9, 5, 6), new Date(2026, 9, 5, 15)]);
    expect(shiftOccurrenceOn(d, "2026-10-06")).toBeNull();
    expect(shiftOccurrenceOn(d, "2026-10-07")).toBeNull();
  });

  it("początek zmiany to już „trwa”, koniec — już nie", () => {
    const d = data({ days: { "2026-10-05": { type: "d" } } });
    expect(currentAndNextShift(d, new Date(2026, 9, 5, 6)).current?.dayKey).toBe("2026-10-05");
    expect(currentAndNextShift(d, new Date(2026, 9, 5, 14)).current).toBeNull();
  });

  it("następna to najbliższa przyszła, nie zakończona wczoraj ani dalsza", () => {
    const d = data({ days: { "2026-10-04": { type: "d" }, "2026-10-07": { type: "d" }, "2026-10-09": { type: "d" } } });
    expect(currentAndNextShift(d, new Date(2026, 9, 5, 12)).next?.dayKey).toBe("2026-10-07");
  });

  it("zmiana dokładnie na końcu horyzontu jeszcze się liczy", () => {
    const d = data({ days: { "2026-10-15": { type: "d" } } });
    expect(currentAndNextShift(d, new Date(2026, 9, 5, 12), 10).next?.dayKey).toBe("2026-10-15");
    expect(currentAndNextShift(d, new Date(2026, 9, 5, 12), 9).next).toBeNull();
  });

  it("zakończona: nocna z wczoraj, granice okna łaski, najnowsza z dwóch", () => {
    const d = data({ types: withTypes(night), days: { "2026-10-04": { type: "n" } } });
    expect(recentlyEndedShift(d, new Date(2026, 9, 5, 7))?.dayKey).toBe("2026-10-04");
    expect(recentlyEndedShift(d, new Date(2026, 9, 5, 6))?.dayKey).toBe("2026-10-04");
    expect(recentlyEndedShift(d, new Date(2026, 9, 5, 7), 60 * 60_000)).toBeNull();
    const two = data({ types: withTypes(custom("q", "06:30", "07:00")), days: { "2026-10-04": { type: "n" }, "2026-10-05": { type: "q" } } });
    expect(recentlyEndedShift(two, new Date(2026, 9, 5, 8))?.dayKey).toBe("2026-10-05");
  });
});

describe("odpoczynek tygodniowy: dokładnie 35 h wystarcza (mutant: <= zamiast <)", () => {
  it("przerwa sob. 14:00 → pn. 1:00 to 35 h — tydzień nie jest oznaczony", () => {
    // Październik 2026: tydzień okresu 1–7 (czw.–śr.).
    const early = custom("e", "01:00", "09:00");
    const days = { "2026-10-01": { type: "d" }, "2026-10-02": { type: "d" }, "2026-10-03": { type: "d" }, "2026-10-05": { type: "e" }, "2026-10-06": { type: "d" }, "2026-10-07": { type: "d" } };
    expect(weeklyRestShort(data({ types: withTypes(early), days }), "2026-10-")).toEqual([]);
    const later = custom("e", "01:01", "09:01");
    expect(weeklyRestShort(data({ types: withTypes(later), days }), "2026-10-")).toEqual([]);
    const sooner = custom("e", "00:59", "08:59");
    expect(weeklyRestShort(data({ types: withTypes(sooner), days }), "2026-10-")).toEqual([{ weekStart: "2026-10-01", restMinutes: 35 * 60 - 1 }]);
  });
});

// G-1 planu ostatecznego (2026-12-10): kolejne mutanty, które przeżyły w `summary.ts`.
// Równoważne (bez testu), poza opisanymi wyżej dla doby pracowniczej:
// - `spans[j].start <= dobaEnd` i warunek pętli `true`: zmiana od końca doby wnosi do niej 0 minut;
// - `over < 0`, `ownOver >= 0`, `over += ownOver`: przy jednej następnej zmianie `take` i tak równa się `counted`;
// - pora nocna `nightPlan >= 0` / `true`: zmiana obejmująca 2:00–3:00 (zmiana czasu) zawsze ma minuty nocne;
// - pamięć `overtimeCache` i `i === index ? c : monthCore(…)`: ten sam wynik liczony drugi raz;
// - `bonuses ?? []` i `bonuses: []` z napisem: filtr po miesiącu odrzuca obcy element;
// - `occ.start >= now`: zmiana zaczynająca się teraz jest już „bieżąca” w pierwszej gałęzi;
// - `end >= found.end` przy zakończonej: dwie zmiany z tym samym końcem w oknie łaski to ta sama chwila;
// - `s.start > ws` w wyborze tygodnia: gdy jedyna zmiana miesiąca zaczyna się równo z tygodniem, odpoczynek ma ponad 35 h
//   (chyba że zmiana trwałaby ponad 5 dni) — tydzień i tak nie trafia na listę;
// - `s.end < ws` przy pomijaniu zmian sprzed tygodnia: zmiana kończąca się równo z jego początkiem nie przesuwa kursora;
// - `s.start <= we` / `true` w wyborze tygodnia i `s.start > we` przy pomijaniu: zmiana od końca tygodnia (albo spoza
//   niego) bez innych w tygodniu zostawia cały tydzień wolny, a dołożona daje tę samą przerwę co krok końcowy `we − cursor`;
// - `periodMinutes >= 0` w średniej stawce: bez minut nie ma nadgodzin okresu, więc stawka nie wchodzi do wyniku;
// - pierwszy element `["Stryker was here"]` w tablicy zmian: napis bez `start` ląduje przy sortowaniu na początku
//   i nie wnosi minut (porównania z `NaN` są fałszywe).

/** Dni robocze października 2026 (pn.–pt., bez świąt) — 22 dni. */
const OCT_WORKDAYS = Array.from({ length: 31 }, (_, i) => new Date(2026, 9, i + 1))
  .filter((d) => d.getDay() !== 0 && d.getDay() !== 6)
  .map((d) => `2026-10-${String(d.getDate()).padStart(2, "0")}`);

describe("nadgodziny okresu wyceniane średnią stawką okresu (mutanty: ?? na &&, sumy minut i podstawy)", () => {
  // Pół etatu z granicą nadgodzin na pół etatu: wszystko ponad połowę normy to nadgodziny okresu (100%).
  const half = (types: ShiftType[], dayType: (i: number) => string) => monthSummary(data({
    types, hourlyRate: 40, fte: 0.5, overtimeFrom: 0.5,
    days: Object.fromEntries(OCT_WORKDAYS.map((k, i) => [k, { type: dayType(i) }])),
  }), 2026, 9);

  it("rodzaj z własną stawką: dodatek liczy się z jego stawki, nie ze stawki ogólnej", () => {
    const s = half(withTypes({ ...day, id: "r", rate: 80 }), () => "r");
    expect(s.dailyOvertimeMinutes).toBe(0);
    expect(s.overtime100Minutes).toBeGreaterThan(0);
    expect(s.overtimePremium100).toBe(Math.round(s.overtime100Minutes / 60 * 80 * 100) / 100);
  });

  it("połowa dni po 80 zł, połowa po stawce ogólnej 40 zł: dodatek ze średniej 60 zł", () => {
    const s = half(withTypes({ ...day, id: "r", rate: 80 }), (i) => (i % 2 === 0 ? "r" : "d"));
    expect(s.overtimePremium100).toBe(Math.round(s.overtime100Minutes / 60 * 60 * 100) / 100);
  });
});

describe("odpoczynek dobowy: dokładnie 11 h wystarcza (mutant: <= zamiast <)", () => {
  it("6–14, potem 1:00 następnego dnia — bez ostrzeżenia; 0:59 — ostrzeżenie z 659 min", () => {
    const at = (start: string) => shortRests(data({ types: withTypes(custom("e", start, "09:00")), days: { "2026-10-05": { type: "d" }, "2026-10-06": { type: "e" } } }));
    expect(at("01:00")).toEqual([]);
    expect(at("00:59")).toEqual([{ dayKey: "2026-10-06", restMinutes: 659 }]);
  });
});

describe("podsumowanie do dziś (mutant: < zamiast <=)", () => {
  it("dzisiejsza zmiana się liczy, jutrzejsza nie", () => {
    const d = data({ days: { "2026-10-05": { type: "d" }, "2026-10-06": { type: "d" } } });
    expect(monthSummaryToDate(d, 2026, 9, "2026-10-05").daysWorked).toBe(1);
    expect(monthSummaryToDate(d, 2026, 9, "2026-10-06").daysWorked).toBe(2);
  });
});

describe("odpoczynek tygodniowy: ostatni pełny tydzień kończy się dokładnie z końcem okresu (mutant: >= zamiast >)", () => {
  it("luty 2027 (28 dni): tydzień 22–28 jest sprawdzany", () => {
    const days = Object.fromEntries(Array.from({ length: 7 }, (_, i) => [`2027-02-${22 + i}`, { type: "d" }]));
    expect(weeklyRestShort(data({ days }), "2027-02-")).toEqual([{ weekStart: "2027-02-22", restMinutes: 16 * 60 }]);
  });
});

describe("rodzaj bez godzin i nieobecność w regułach dodatku (mutanty: pominięte `continue`)", () => {
  it("dzień z rodzajem bez godzin nie psuje podsumowania ani odpoczynków", () => {
    const d = data({ types: withTypes(custom("x", "", "")), days: { "2026-10-05": { type: "d" }, "2026-10-06": { type: "x" }, "2026-10-07": { type: "d" } } });
    expect(monthSummary(d, 2026, 9).daysWorked).toBe(3);
    expect(shortRests(d)).toEqual([]);
  });

  it("urlop w niedzielę nie robi z niej dnia pracy — nadgodziny po 6:00 dalej 100%", () => {
    // Sob. 20:00–8:00 (12 h): 4 h nadgodzin w nd. 4–8; 4–6 to noc, 6–8 niedziela wolna wg grafiku.
    const long = custom("s", "20:00", "08:00");
    const s = monthSummary(data({ types: withTypes(long), days: { "2026-10-03": { type: "s" }, "2026-10-04": { type: "u" } } }), 2026, 9);
    expect(s.dailyOvertimeMinutes).toBe(240);
    expect(s.overtime100Minutes).toBe(240);
  });
});

describe("nieobecność zmniejsza też granicę nadgodzin okresu (mutant: + zamiast −)", () => {
  it("21 dni po 8 h, urlop w dzień roboczy i sobota: 8 h nadgodzin", () => {
    const [leave, ...work] = OCT_WORKDAYS;
    const days = Object.fromEntries([...work.map((k) => [k, { type: "d" }]), [leave, { type: "u" }], ["2026-10-10", { type: "d" }]]);
    const s = monthSummary(data({ days }), 2026, 9);
    expect(s.dailyOvertimeMinutes).toBe(0);
    expect(s.overtimeMinutes).toBe(480);
  });
});

describe("okres rozliczeniowy w podsumowaniu (mutanty: slice, null dla jednego miesiąca)", () => {
  const d = (months: 1 | 3) => data({ settlementMonths: months, days: { "2026-10-05": { type: "d" }, "2026-11-05": { type: "d" } } });
  it("jednomiesięczny: bez pola okresu", () => {
    expect(monthSummary(d(1), 2026, 9).period).toBeNull();
  });
  it("trzymiesięczny: minuty okresu tylko do bieżącego miesiąca", () => {
    expect(monthSummary(d(3), 2026, 9).period?.minutes).toBe(480);
    expect(monthSummary(d(3), 2026, 10).period?.minutes).toBe(960);
  });
});

describe("klucze dni z jedną cyfrą miesiąca i dnia (mutanty: padStart bez zera)", () => {
  it("luty: bieżąca i zakończona zmiana mają klucz 2027-02-05", () => {
    const d = data({ days: { "2027-02-05": { type: "d" } } });
    expect(currentAndNextShift(d, new Date(2027, 1, 5, 8)).current?.dayKey).toBe("2027-02-05");
    expect(currentAndNextShift(d, new Date(2027, 1, 4, 8)).next?.dayKey).toBe("2027-02-05");
    expect(recentlyEndedShift(d, new Date(2027, 1, 5, 14, 30))?.dayKey).toBe("2027-02-05");
  });
});

describe("odpoczynek tygodniowy: miesiąc tygodnia i zmiany poza tygodniem (mutanty warunków filtra)", () => {
  const daily = (from: number, to: number) => Object.fromEntries(Array.from({ length: to - from + 1 }, (_, i) => [`2026-10-${String(from + i).padStart(2, "0")}`, { type: "d" }]));

  it("okres trzymiesięczny: tydzień tylko z październikowymi zmianami nie trafia do listopada", () => {
    const d = data({ settlementMonths: 3, days: daily(15, 21) }); // 22–28 X ma zmianę czasu (25 X) — 17 h zamiast 16
    expect(weeklyRestShort(d, "2026-10-")).toEqual([{ weekStart: "2026-10-15", restMinutes: 16 * 60 }]);
    expect(weeklyRestShort(d, "2026-11-")).toEqual([]);
  });

  it("zmiana po końcu tygodnia nie wydłuża odpoczynku w tym tygodniu", () => {
    // 1–6 X po 6–14, wolne 7 i 8 X, zmiana 9 X: w tygodniu 1–7 najdłużej 6 X 14:00 → 8 X 0:00 = 34 h.
    const d = data({ days: { ...daily(1, 6), "2026-10-09": { type: "d" } } });
    expect(weeklyRestShort(d, "2026-10-")).toContainEqual({ weekStart: "2026-10-01", restMinutes: 34 * 60 });
  });
});

describe("średnia stawka okresu przy zerowej podstawie (mutanty warunku periodRate)", () => {
  it("rodzaj ze stawką 0 zł: dodatek z nadgodzin okresu liczy się ze stawki ogólnej", () => {
    const s = monthSummary(data({
      types: withTypes({ ...day, id: "z", rate: 0 }), hourlyRate: 40, fte: 0.5, overtimeFrom: 0.5,
      days: Object.fromEntries(OCT_WORKDAYS.map((k) => [k, { type: "z" }])),
    }), 2026, 9);
    expect(s.basePay).toBe(0);
    expect(s.overtimePremium100).toBe(Math.round(s.overtime100Minutes / 60 * 40 * 100) / 100);
    expect(s.overtimePremium100).toBeGreaterThan(0);
  });
});
