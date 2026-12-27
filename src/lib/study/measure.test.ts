import { describe, expect, it } from "vitest";
import {
  buildMeasureProtocol, CIRCUITS_MAX, circuitFacts, cleanCircuit, cleanCircuits, cleanMeasureHead, copyCircuitName, hasResults, MEASURE_NOTICE, measurePrint, measureSignatureStale,
  measureSummary, packageMeasure, parseReading, planMeasureImport, readingText, suggestHead, type CircuitTest, type SiteMeasure,
} from "./measure";

const c = (id: string, over: Partial<CircuitTest> = {}): CircuitTest => ({ id, order: 1, name: `Obwód ${id}`, ...over });
const IMG = "a".repeat(64);

describe("odczyt z miernika", () => {
  it.each([
    ["0,35", { value: 0.35 }], ["0.35", { value: 0.35 }], [",5", { value: 0.5 }], ["5,", { value: 5 }], [" 1 000 ", { value: 1000 }],
    ["0", { value: 0 }], ["", {}], ["   ", {}], ["0,123456", { value: 0.1235 }],
  ])("„%s”", (raw, out) => expect(parseReading(raw)).toEqual(out));

  it("„>500” tylko tam, gdzie miernik pokazuje przekroczenie zakresu", () => {
    expect(parseReading(">500", true)).toEqual({ value: 500, over: true });
    expect(parseReading("> 500", true)).toEqual({ value: 500, over: true });
    expect(parseReading(">500")).toBeNull();
    expect(parseReading(">", true)).toBeNull();
  });

  it("odrzuca to, co nie jest liczbą", () => {
    for (const bad of ["-1", "abc", "0,3a", "1,2,3", "1e5", "NaN", "9999999999", "<0,1"]) expect(parseReading(bad, true)).toBeNull();
  });

  it("zapis po polsku", () => {
    expect(readingText(0.35)).toBe("0,35");
    expect(readingText(500, true)).toBe(">500");
    expect(readingText(undefined, true)).toBe("");
  });
});

describe("czyszczenie danych", () => {
  it("obwód: nazwa wystarczy, zły typ pola znika, reszta zostaje", () => {
    expect(cleanCircuit({ id: "a", name: "  Gniazda  " })).toEqual({ id: "a", order: 0, name: "Gniazda" });
    expect(cleanCircuit({ id: "a", order: 3, name: "Gniazda", protection: "B16", pe: "0,3", iso: -1, isoOver: true, loop: 0.8, rcdMa: Infinity, rcdMs: 22, polarity: "tak", verdict: "świetnie", note: 5, xFuture: 1 }))
      .toEqual({ id: "a", order: 3, name: "Gniazda", protection: "B16", loop: 0.8, rcdMs: 22 });
  });

  it("obwód bez id, nazwy albo z separatorem w id odpada", () => {
    for (const bad of [null, 5, "x", [], {}, { id: "a" }, { id: "a", name: " " }, { name: "x" }, { id: "a\u0001b", name: "x" }, { id: "a".repeat(65), name: "x" }]) expect(cleanCircuit(bad)).toBeNull();
  });

  it("„>” tylko razem z wynikiem izolacji", () => {
    expect(cleanCircuit({ id: "a", name: "x", isoOver: true })).not.toHaveProperty("isoOver");
    expect(cleanCircuit({ id: "a", name: "x", iso: 500, isoOver: true })).toMatchObject({ iso: 500, isoOver: true });
  });

  it("teksty przycięte do limitów, bez znaków sterujących", () => {
    const x = cleanCircuit({ id: "a", name: "n".repeat(200), protection: "p".repeat(99), note: `a\nb${"c".repeat(400)}` })!;
    expect([x.name.length, x.protection!.length, x.note!.length]).toEqual([80, 30, 200]);
    expect(x.note).not.toMatch(/\n/);
  });

  it("nagłówek: prawdziwa data, puste pola znikają", () => {
    expect(cleanMeasureHead({ date: "2026-12-24", person: " Jan ", license: "", meter: 7 })).toEqual({ date: "2026-12-24", person: "Jan" });
    for (const date of ["2026-02-31", "0002-01-01", "24.12.2026", 5]) expect(cleanMeasureHead({ date })).toEqual({});
    expect(cleanMeasureHead(null)).toEqual({});
  });

  it("lista z pliku: limit, bez powtórzonych id, w kolejności", () => {
    expect(cleanCircuits(Array.from({ length: CIRCUITS_MAX + 50 }, (_, i) => c(`x${i}`)))).toHaveLength(CIRCUITS_MAX);
    expect(cleanCircuits([c("b", { order: 2 }), c("a", { order: 1 }), c("b", { order: 0 })]).map((x) => x.id)).toEqual(["a", "b"]);
    expect(cleanCircuits("nie lista")).toEqual([]);
  });
});

describe("napisy", () => {
  it("podsumowanie z odmianą i datą", () => {
    const list = Array.from({ length: 8 }, (_, i) => c(`x${i}`));
    expect(measureSummary({ circuits: list, head: { date: "2026-12-24" } })).toBe("8 obwodów · 24 grudnia 2026");
    expect(measureSummary({ circuits: list.slice(0, 2), head: {} })).toBe("2 obwody");
    expect(measureSummary({ circuits: [], head: { date: "2026-12-24" } })).toBe("");
  });

  it("wiersz listy: tylko to, co wpisano", () => {
    expect(circuitFacts(c("a", { pe: 0.35, iso: 500, isoOver: true, rcdMa: 30, rcdMs: 22, polarity: false, verdict: "bad" })).map((f) => `${f.label} ${f.value}`))
      .toEqual(["PE 0,35 Ω", "Izolacja >500 MΩ", "RCD 30 mA · 22 ms", "Biegunowość niezgodna", "Ocena negatywna"]);
    expect(circuitFacts(c("a", { protection: "B16", note: "x" }))).toEqual([]);
  });

  it("nazwa kopii dostaje kolejny wolny numer i mieści się w limicie", () => {
    expect(copyCircuitName("Gniazda", ["Gniazda"])).toBe("Gniazda 2");
    expect(copyCircuitName("Gniazda 2", ["Gniazda 2", "Gniazda 3"])).toBe("Gniazda 4");
    expect(copyCircuitName("n".repeat(80), []).length).toBe(80);
  });

  // Decyzja właściciela: aplikacja nie ocenia. Zerowe i skrajne wyniki nie dostają żadnego komentarza.
  it("bez oceny wyników", () => {
    const facts = circuitFacts(c("a", { pe: 999, iso: 0, loop: 999, rcdMs: 9999 }));
    expect(facts.map((f) => f.label)).not.toContain("Ocena");
    const p = buildMeasureProtocol({ name: "Lipowa" }, { circuits: [c("a", { pe: 999, iso: 0 })], head: {} });
    expect(p.rows[0].at(-1)).toBe("—");
    expect(MEASURE_NOTICE).toBe("Aplikacja zapisuje wyniki, nie ocenia ich. Protokół podpisuje osoba z uprawnieniami.");
  });
});

describe("podpis pod dokładnie tą treścią", () => {
  const base: SiteMeasure = { circuits: [c("a", { pe: 0.35 }), c("b", { order: 2 })], head: { date: "2026-12-24", person: "Jan" } };
  const signed: SiteMeasure = { ...base, head: { ...base.head, signature: { image: IMG, name: "Jan", at: 1, print: measurePrint(base) } } };

  it("bez zmian aktualny, sam podpis nie zmienia odcisku", () => {
    expect(measureSignatureStale(signed)).toBe(false);
    expect(measureSignatureStale(base)).toBe(false);
  });

  it("każda zmiana wyniku, nazwy, kolejności i nagłówka go unieważnia", () => {
    const [a, b] = signed.circuits;
    const edits: Partial<CircuitTest>[] = [{ pe: 0.36 }, { pe: undefined }, { iso: 500 }, { loop: 1 }, { rcdMa: 30 }, { rcdMs: 20 }, { polarity: true }, { verdict: "ok" }, { note: "x" }, { name: "Inna" }, { protection: "B10" }];
    for (const e of edits) expect(measureSignatureStale({ ...signed, circuits: [{ ...a, ...e }, b] })).toBe(true);
    expect(measureSignatureStale({ ...signed, circuits: [b, a] })).toBe(true);
    expect(measureSignatureStale({ ...signed, circuits: [a] })).toBe(true);
    for (const e of [{ date: "2026-12-23" }, { person: "Ola" }, { license: "E/1" }, { meter: "MPI" }]) expect(measureSignatureStale({ ...signed, head: { ...signed.head, ...e } })).toBe(true);
  });

  it("„500” i „>500” to różne treści; podpis bez odcisku nie potwierdza niczego", () => {
    const m = (over: Partial<CircuitTest>) => measurePrint({ circuits: [c("a", { iso: 500, ...over })], head: {} });
    expect(m({})).not.toBe(m({ isoOver: true }));
    expect(measureSignatureStale({ ...base, head: { signature: { image: IMG, name: "", at: 1 } } })).toBe(true);
  });
});

describe("podpowiedź nagłówka z innych budów", () => {
  const all = new Map<string, SiteMeasure>([
    ["stara", { circuits: [], head: { date: "2026-01-01", person: "Ola", license: "E/2", meter: "Stary miernik" } }],
    ["nowa", { circuits: [], head: { date: "2026-12-01", person: "Jan", license: "E/1" } }],
    ["ta", { circuits: [], head: {} }],
  ]);

  it("osoba z numerem z ostatniej budowy, miernik z ostatniej, na której go wpisano", () => {
    expect(suggestHead(all, "ta")).toEqual({ person: "Jan", license: "E/1", meter: "Stary miernik" });
  });

  it("nie nadpisuje wpisanych pól i nie podaje numeru innej osoby", () => {
    expect(suggestHead(new Map([...all, ["ta", { circuits: [], head: { person: "Ola", meter: "Mój" } }]]), "ta")).toEqual({ license: "E/2" });
    expect(suggestHead(new Map([...all, ["ta", { circuits: [], head: { person: "Ktoś", meter: "Mój" } }]]), "ta")).toBeNull();
    expect(suggestHead(new Map([...all, ["ta", { circuits: [], head: { license: "E/2", meter: "Mój" } }]]), "ta")).toEqual({ person: "Ola" });
    expect(suggestHead(new Map([...all, ["ta", { circuits: [], head: { license: "E/9", meter: "Mój" } }]]), "ta")).toBeNull();
  });

  it("nic do podpowiedzenia: pierwsza budowa", () => expect(suggestHead(new Map(), "ta")).toBeNull());
});

describe("protokół do druku", () => {
  it("puste pola to kreski, uwagi mają numer wiersza", () => {
    const p = buildMeasureProtocol({ name: "Lipowa 5", address: "", investor: "Ewa" }, { circuits: [c("a", { iso: 500, isoOver: true, polarity: true, verdict: "ok" }), c("b", { note: "za lodówką" })], head: { date: "2026-12-24" } });
    expect(p.rows).toEqual([
      ["1", "Obwód a", "—", "—", ">500", "—", "—", "—", "—", "zgodna", "pozytywna"],
      ["2", "Obwód b", "—", "—", "—", "—", "—", "—", "—", "—", "—"],
    ]);
    expect(p).toMatchObject({ date: "24 grudnia 2026", person: "—", license: "—", meter: "—", notes: ["2. Obwód b: za lodówką"], signatureStale: false });
    expect(p).not.toHaveProperty("address");
  });
});

describe("paczka .budowa", () => {
  const sig = { image: IMG, name: "Jan", at: 1, print: "0a1b2c3d" };

  it("bez osoby, numeru uprawnień i podpisu", () => {
    const out = packageMeasure({ circuits: [c("a")], date: "2026-12-24", person: "Jan", license: "E/1", meter: "MPI", signature: sig });
    expect(out).toEqual({ circuits: [c("a")], date: "2026-12-24", meter: "MPI" });
  });

  it("obcy plik: śmieci i pusta lista nie dają nic", () => {
    for (const bad of [null, 5, "x", [], {}, { circuits: "x" }, { circuits: [{ id: "a" }] }]) expect(packageMeasure(bad)).toBeUndefined();
  });

  it("nowe dochodzą, puste dostają wyniki, wpisane tutaj zostają", () => {
    const local: SiteMeasure = { circuits: [c("pusty", { name: "Nazwa stąd" }), c("moj", { pe: 0.1 }), c("taki-sam", { pe: 0.2 })], head: { meter: "Mój" } };
    const plan = planMeasureImport({ circuits: [c("pusty", { pe: 0.5, verdict: "ok" }), c("moj", { pe: 0.9 }), c("taki-sam", { pe: 0.2 }), c("nowy")], date: "2026-12-24", meter: "Obcy" }, local);
    expect(plan.circuits).toEqual([c("pusty", { name: "Nazwa stąd", pe: 0.5, verdict: "ok" }), c("nowy")]);
    expect(plan).toMatchObject({ kept: 1, dropped: 0, head: { date: "2026-12-24" } });
    expect(plan.head).not.toHaveProperty("meter");
    expect(plan.other).toEqual({ meter: "Obcy" });
  });

  it("wyniki z innego dnia i miernika dochodzą z ostrzeżeniem; same nazwy i zgodny nagłówek bez niego", () => {
    const local: SiteMeasure = { circuits: [], head: { date: "2026-12-01", meter: "A" } };
    expect(planMeasureImport({ circuits: [c("x", { pe: 0.1 })], date: "2026-12-10", meter: "B" }, local)).toMatchObject({ head: {}, other: { date: "2026-12-10", meter: "B" } });
    expect(planMeasureImport({ circuits: [c("x")], date: "2026-12-10", meter: "B" }, local)).not.toHaveProperty("other");
    expect(planMeasureImport({ circuits: [c("x", { pe: 0.1 })], date: "2026-12-01", meter: "A" }, local)).not.toHaveProperty("other");
  });

  it("ponad limit liczy pominięte; plik bez pomiarów nic nie zmienia", () => {
    const local: SiteMeasure = { circuits: Array.from({ length: CIRCUITS_MAX - 1 }, (_, i) => c(`l${i}`)), head: {} };
    const plan = planMeasureImport({ circuits: [c("n1"), c("n2"), c("n3")] }, local);
    expect([plan.circuits.length, plan.dropped]).toEqual([1, 2]);
    expect(planMeasureImport(undefined, local)).toEqual({ circuits: [], head: {}, kept: 0, dropped: 0 });
  });

  it("opis obwodu z pliku uzupełnia puste pola, także przy tutejszych wynikach; różnice zostają i są policzone", () => {
    const local: SiteMeasure = { circuits: [c("a"), c("b", { pe: 0.2, cable: "YDYp 3×1,5" }), c("d", { rcdGroup: "RCD 1" })], head: { date: "2026-12-01" } };
    const from = { cable: "YDYp 3×2,5", rcdGroup: "RCD 2", rcdType: "A" as const };
    const plan = planMeasureImport({ circuits: [c("a", from), c("b", from), c("d", from)], date: "2026-12-10" }, local);
    expect(plan.circuits).toEqual([c("a", from), c("b", { pe: 0.2, cable: "YDYp 3×1,5", rcdGroup: "RCD 2", rcdType: "A" }), c("d", { rcdGroup: "RCD 1", cable: "YDYp 3×2,5" })]);
    expect(plan.kept).toBe(2);
    expect(plan).not.toHaveProperty("other");
  });

  it("uzupełnienie samego opisu nie nadaje tutejszym wynikom daty ani miernika z pliku", () => {
    const local: SiteMeasure = { circuits: [c("a", { pe: 0.2 })], head: {} };
    const plan = planMeasureImport({ circuits: [c("a", { pe: 0.9, cable: "YDYp 3×2,5" })], date: "2026-12-01", meter: "MPI-540" }, local);
    expect(plan.circuits).toEqual([c("a", { pe: 0.2, cable: "YDYp 3×2,5" })]);
    expect(plan.head).toEqual({});
  });

  it("import trzyma jeden typ w grupie RCD: wygrywa tutejszy, a grupa bez typu dostaje typ z pliku", () => {
    const rcd = (t?: "A" | "AC") => ({ rcdGroup: "RCD 1", ...(t ? { rcdType: t } : {}) });
    const typed = planMeasureImport({ circuits: [c("x", rcd("A")), c("n", rcd("A"))] }, { circuits: [c("m", rcd("AC")), c("x")], head: {} });
    expect(typed.circuits.map((k) => [k.id, k.rcdType])).toEqual([["x", "AC"], ["n", "AC"]]);
    expect(typed.kept).toBe(2);
    // Tutejszy typ bez grupy: narzuca go nowej grupie z pliku, a do grupy z innym typem obwód nie wchodzi.
    const lone = [c("n", rcd("AC")), c("x", rcd("AC"))];
    const fresh = planMeasureImport({ circuits: lone }, { circuits: [c("x", { rcdType: "A" })], head: {} });
    expect(fresh.circuits.map((k) => [k.id, k.rcdGroup, k.rcdType])).toEqual([["n", "RCD 1", "A"], ["x", "RCD 1", "A"]]);
    const clash = planMeasureImport({ circuits: lone }, { circuits: [c("m", rcd("AC")), c("x", { rcdType: "A" })], head: {} });
    expect(clash.circuits.map((k) => [k.id, k.rcdGroup, k.rcdType])).toEqual([["n", "RCD 1", "AC"], ["x", undefined, "A"]]);
    const bare = planMeasureImport({ circuits: [c("n", rcd("A"))] }, { circuits: [c("m", { ...rcd(), pe: 0.2 })], head: {} });
    expect(bare.circuits).toEqual([c("n", rcd("A")), c("m", { ...rcd("A"), pe: 0.2 })]);
    expect(bare.kept).toBe(0);
  });

  it("pola protokołu z E4: złe wartości odpadają, wypełnione zmieniają odcisk, a bez nich odcisk jest stary", () => {
    const photo = "b".repeat(64);
    expect(cleanMeasureHead({ grid: "TN-X", isoVolts: 501, visual: "tak", visualNote: " " })).toEqual({});
    expect(cleanMeasureHead({ grid: "TT", isoVolts: 500, visual: "bad", visualNote: "brak osłony" })).toEqual({ grid: "TT", isoVolts: 500, visual: "bad", visualNote: "brak osłony" });
    expect(cleanCircuit({ ...c("a"), photo: "http://x" })).toEqual(c("a"));
    const base: SiteMeasure = { circuits: [c("a", { pe: 0.3 })], head: { date: "2026-12-24", person: "Jan" } };
    // Stała z wersji sprzed E4: podpisy złożone wcześniej muszą zostać ważne.
    expect(measurePrint(base)).toBe(measurePrint({ ...base, circuits: [c("a", { pe: 0.3, cable: "YDYp", rcdGroup: "RCD 1" })] }));
    expect(measurePrint(base)).toBe("ab94318b");
    const prints = [base, { ...base, head: { ...base.head, grid: "TT" as const } }, { ...base, head: { ...base.head, visual: "ok" as const } }, { ...base, circuits: [c("a", { pe: 0.3, photo })] }, { ...base, circuits: [c("a", { pe: 0.3, rcdType: "A" })] }].map(measurePrint);
    expect(new Set(prints).size).toBe(prints.length);
    expect(packageMeasure({ circuits: [c("a", { photo })] })?.circuits).toEqual([c("a")]);
  });

  it("hasResults: sama nazwa, zabezpieczenie i uwaga to jeszcze nie wynik", () => {
    expect(hasResults(c("a", { protection: "B16", note: "x" }))).toBe(false);
    expect(hasResults(c("a", { polarity: false }))).toBe(true);
    expect(hasResults(c("a", { pe: 0 }))).toBe(true);
  });
});
