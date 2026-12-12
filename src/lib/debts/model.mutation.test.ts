import { describe, expect, it } from "vitest";
import { avatarHue, balances, byNewest, cleanDebt, doubleSettle, knownPeople, monthNumbers, parseAmount, personReminder, personStatement, reminderDue, type DebtEntry, type DebtKind, type PersonDebts } from "./model";

// A4.7 (testy mutacyjne, 2026-12-02): przypadki dopisane po przeglądzie mutantów, które przeżyły w `model.ts`
// (Stryker, `stryker.config.json`). Każdy blok mówi, której pomyłki w kodzie nie łapały wcześniejsze testy.
// Mutanty równoważne (bez testu): `KIND_SIGN >= 0` (znak nigdy nie jest 0), `balance > 0` w `debtSide` i `totals`
// (przy zerze obie gałęzie dają to samo), `new Array()` w `runningBalances`, `side < 0` w `repaidShare`.

const e = (id: string, kind: DebtKind, amount: number, at = "2026-01-01", over: Partial<DebtEntry> = {}): DebtEntry => ({ id, person: "Jan", kind, amount, at, note: "", created: 0, ...over });
const person = (balance: number, over: Partial<PersonDebts> = {}): PersonDebts => ({ key: "jan", name: "Jan", balance, entries: [], ...over });

describe("cleanDebt: granice pól (mutanty: < zamiast <=, && zamiast ||, brak przycięcia)", () => {
  const raw = { id: "d-1", person: "Jan", kind: "lent", amount: 5000, at: "2026-01-01", note: "", created: 5 };

  it("poprawny wpis wraca w całości", () => {
    expect(cleanDebt({ ...raw, dueNoteId: "n-1", settle: true })).toEqual({ ...raw, dueNoteId: "n-1", settle: true });
  });

  it("nie-obiekt — null", () => {
    expect(cleanDebt(null)).toBeNull();
    expect(cleanDebt("d-1")).toBeNull();
  });

  it("id: niepusty napis do 64 znaków", () => {
    expect(cleanDebt({ ...raw, id: "x".repeat(64) })?.id).toHaveLength(64);
    expect(cleanDebt({ ...raw, id: "x".repeat(65) })).toBeNull();
    expect(cleanDebt({ ...raw, id: "" })).toBeNull();
    expect(cleanDebt({ ...raw, id: 7 })).toBeNull();
  });

  it("osoba: spacje zwinięte, przycięta do 40 znaków; pusta — null", () => {
    expect(cleanDebt({ ...raw, person: "  Jan   Kowalski " })?.person).toBe("Jan Kowalski");
    expect(cleanDebt({ ...raw, person: "x".repeat(50) })?.person).toHaveLength(40);
    expect(cleanDebt({ ...raw, person: 7 })).toBeNull();
  });

  it("kwota: całe grosze 1…100 000 000", () => {
    expect(cleanDebt({ ...raw, amount: 1 })?.amount).toBe(1);
    expect(cleanDebt({ ...raw, amount: 100_000_000 })?.amount).toBe(100_000_000);
    expect(cleanDebt({ ...raw, amount: 100_000_001 })).toBeNull();
    expect(cleanDebt({ ...raw, amount: 0 })).toBeNull();
    expect(cleanDebt({ ...raw, amount: 10.5 })).toBeNull();
    expect(cleanDebt({ ...raw, amount: "5000" })).toBeNull();
  });

  it("dzień: tylko `YYYY-MM-DD`", () => {
    expect(cleanDebt({ ...raw, at: 20260101 })).toBeNull();
    expect(cleanDebt({ ...raw, at: "1.01.2026" })).toBeNull();
  });

  it("created: tylko skończona liczba, inaczej 0", () => {
    expect(cleanDebt({ ...raw, created: Infinity })?.created).toBe(0);
    expect(cleanDebt({ ...raw, created: "5" })?.created).toBe(0);
  });

  it("opis: przycięty z brzegów i do 200 znaków; nie-napis — pusty", () => {
    expect(cleanDebt({ ...raw, note: "  za obiad  " })?.note).toBe("za obiad");
    expect(cleanDebt({ ...raw, note: "x".repeat(250) })?.note).toHaveLength(200);
    expect(cleanDebt({ ...raw, note: 7 })?.note).toBe("");
  });

  it("dueNoteId: niepusty napis do 64 znaków, inaczej pominięty", () => {
    expect(cleanDebt({ ...raw, dueNoteId: "x".repeat(64) })?.dueNoteId).toHaveLength(64);
    expect(cleanDebt({ ...raw, dueNoteId: "x".repeat(65) })).not.toHaveProperty("dueNoteId");
    expect(cleanDebt({ ...raw, dueNoteId: "" })).not.toHaveProperty("dueNoteId");
    expect(cleanDebt({ ...raw, dueNoteId: 7 })).not.toHaveProperty("dueNoteId");
  });
});

describe("avatarHue: skrót nazwy (mutanty: odejmowanie, dzielenie)", () => {
  it("stałe barwy dla znanych nazw", () => {
    expect([avatarHue("Anna"), avatarHue("Jan"), avatarHue("ab"), avatarHue("ba")]).toEqual(["coral", "rose", "peach", "rose"]);
  });
});

describe("parseAmount: górna granica włącznie", () => {
  it("1 000 000 zł przechodzi, grosz więcej — nie", () => {
    expect(parseAmount("1000000")).toBe(100_000_000);
    expect(parseAmount("1000000,01")).toBeNull();
  });
});

describe("byNewest i balances: kolejność (mutanty porównań i rangi)", () => {
  it("najnowszy dzień pierwszy; ten sam dzień i `created` — id rosnąco", () => {
    const list = [e("b", "lent", 1, "2026-01-02"), e("a", "lent", 1, "2026-01-02"), e("c", "lent", 1, "2026-01-01"), e("d", "lent", 1, "2026-01-03")];
    expect([...list].sort(byNewest).map((x) => x.id)).toEqual(["d", "a", "b", "c"]);
    expect([...list].reverse().sort(byNewest).map((x) => x.id)).toEqual(["d", "a", "b", "c"]);
  });

  it("najpierw winni nam (od największej kwoty), potem my winni, na końcu rozliczeni; remis — po nazwie", () => {
    const entries = [
      e("z1", "lent", 100, "2026-01-01", { person: "Zero" }), e("z2", "repaid", 100, "2026-01-02", { person: "Zero" }),
      e("m", "borrowed", 900, "2026-01-01", { person: "Minus" }),
      e("s", "lent", 100, "2026-01-01", { person: "Mały" }),
      e("b", "lent", 500, "2026-01-01", { person: "Duży" }),
      e("t", "lent", 100, "2026-01-01", { person: "Ala" }),
    ];
    expect(balances(entries).map((p) => p.name)).toEqual(["Duży", "Ala", "Mały", "Minus", "Zero"]);
  });
});

describe("doubleSettle (mutanty: sortowanie, granica minuty, warunki)", () => {
  const s = (id: string, created: number, over: Partial<DebtEntry> = {}) => e(id, "repaid", 5000, "2026-01-02", { created, settle: true, ...over });

  it("szuka par w kolejności dodania, nie w kolejności listy", () => {
    const entries = [e("loan", "lent", 10000), s("s2", 100_000), s("s1", 0), s("s3", 30_000)];
    expect(doubleSettle(entries)?.id).toBe("s3");
  });

  it("dokładnie minuta odstępu — jeszcze podwójne; dalej — nie", () => {
    expect(doubleSettle([e("loan", "lent", 5000), s("a", 1_000_000), s("b", 1_060_000)])?.id).toBe("b");
    expect(doubleSettle([e("loan", "lent", 5000), s("a", 1_000_000), s("b", 1_060_001)])).toBeNull();
  });

  it("inny rodzaj, inna kwota albo saldo nie po drugiej stronie — nie podwójne", () => {
    expect(doubleSettle([e("loan", "lent", 5000), s("a", 0), s("b", 1000, { kind: "returned" })])).toBeNull();
    expect(doubleSettle([e("loan", "lent", 5000), s("a", 0), s("b", 1000, { amount: 4000 })])).toBeNull();
    expect(doubleSettle([e("loan", "lent", 6000), s("a", 0), s("b", 1000)])).toBeNull();
  });
});

describe("knownPeople, monthNumbers, reminderDue (mutanty: sort, rodzaj, granica)", () => {
  it("osoby alfabetycznie po polsku", () => {
    const entries = ["Żaneta", "Adam", "Łukasz", "Lena"].map((p, i) => e(`k${i}`, "lent", 1, "2026-01-01", { person: p }));
    expect(knownPeople(entries)).toEqual(["Adam", "Lena", "Łukasz", "Żaneta"]);
  });

  it("pożyczka od kogoś liczy się jako pożyczka, nie zwrot", () => {
    expect(monthNumbers([e("a", "borrowed", 300), e("b", "returned", 100)], "2026-01")).toEqual({ lent: 300, repaid: 100, change: -200, count: 2 });
  });

  it("termin równy „teraz” jest jeszcze nadchodzący", () => {
    expect(reminderDue([500, 1000, 2000], 1000)).toBe(1000);
  });
});

describe("personStatement i personReminder (mutanty: nagłówek, znak, granice)", () => {
  const nl = String.fromCharCode(10);

  it("nagłówek dla trzech stanów salda", () => {
    expect(personStatement(person(0)).split(nl)[1]).toBe("Rozliczone.");
    expect(personStatement(person(5000)).split(nl)[1]).toMatch(/^Do oddania: 50,00\s?zł$/);
    expect(personStatement(person(-5000)).split(nl)[1]).toMatch(/^Do zwrotu ode mnie: 50,00\s?zł$/);
  });

  it("przypomnienie tylko przy dodatnim saldzie; termin równy „teraz” to „do”", () => {
    expect(personReminder(person(0), null, 0)).toBeNull();
    const due = new Date(2026, 0, 15, 12).getTime();
    expect(personReminder(person(5000), due, due)).toContain(" do 15.01.2026");
  });
});
