import { describe, expect, it } from "vitest";
import { REMINDER_PROBLEM_DAYS, studyReminders } from "./reminders";
import type { JournalEntry } from "./yStudy";

const DAY = 24 * 60 * 60 * 1000;
const NOW = new Date(2026, 9, 16, 12).getTime();

const entry = (p: Partial<JournalEntry>): JournalEntry => ({
  id: p.id ?? Math.random().toString(36).slice(2),
  at: NOW,
  kind: "ok",
  topic: null,
  text: "",
  site: "",
  checked: [],
  images: [],
  ...p,
});

describe("przypomnienia dziennika", () => {
  it("bez wpisów nie ma przypomnień", () => {
    expect(studyReminders([], NOW)).toEqual([]);
    const day = new Date(NOW);
    const term = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, "0")}-${String(day.getDate()).padStart(2, "0")}T14:00`;
    expect(studyReminders([], NOW, { z: { id: "z", name: "Nowak" } }, new Map([["z", { status: "booked", term }]])))
      .toEqual([{ kind: "job-today", siteId: "z", site: "Nowak", time: "14:00" }]);
  });

  it("problem otwarty starszy niż 3 dni przypomina; świeży i rozwiązany — nie", () => {
    const old = NOW - (REMINDER_PROBLEM_DAYS + 1) * DAY;
    const r = studyReminders([
      entry({ kind: "problem", at: old, text: "stara rura" }),
      entry({ kind: "problem", at: NOW - DAY, text: "świeży" }),
      entry({ kind: "problem", at: old, resolved: NOW, text: "rozwiązany" }),
    ], NOW);
    expect(r).toEqual([{ kind: "stale-problems", count: 1, oldest: old }]);
    expect(studyReminders([entry({ kind: "problem", at: old, text: "x", site: "K1", siteId: "k1" })], NOW, { k1: { id: "k1", name: "K1", archived: NOW } })).toEqual([]);
  });

  it("dokładnie 3 dni to jeszcze nie przypomnienie", () => {
    const r = studyReminders([entry({ kind: "problem", at: NOW - REMINDER_PROBLEM_DAYS * DAY })], NOW);
    expect(r).toEqual([]);
  });

  it("budowa z kształtkami bez protokołu → przypomnienie o próbie; z protokołem — nie", () => {
    const fittings = [{ kind: "kolano", count: 2 }] as unknown as JournalEntry["fittings"];
    const lack = studyReminders([entry({ siteId: "lipowa", site: "Lipowa 3", fittings })], NOW);
    expect(lack).toEqual([{ kind: "no-test", siteId: "lipowa", site: "Lipowa 3" }]);
    // Osprzęt elektryka jest w tym samym polu, a temat próby mógł zostać w szkicu — próby szczelności nie ma ani tu, ani tu.
    const electric = { lipowa: { id: "lipowa", name: "Lipowa 3", trade: "elektryk" } };
    expect(studyReminders([entry({ siteId: "lipowa", site: "Lipowa 3", fittings })], NOW, electric)).toEqual([]);
    expect(studyReminders([entry({ siteId: "lipowa", site: "Lipowa 3", topic: "proba-wody" })], NOW, electric)).toEqual([]);

    const done = studyReminders([
      entry({ siteId: "lipowa", site: "Lipowa 3", fittings }),
      entry({ siteId: "lipowa", site: "Lipowa 3", test: { medium: "air", bar: 6, minutes: 30, drop: 0, ok: true } }),
    ], NOW);
    expect(done).toEqual([]);
  });

  it("wpis z tematu próby też liczy się jako montaż; próba w innej budowie nie zdejmuje przypomnienia", () => {
    const r = studyReminders([
      entry({ siteId: "a", site: "A", topic: "proba-kan" }),
      entry({ siteId: "b", site: "B", test: { medium: "sewer", bar: null, minutes: 20, drop: null, ok: true } }),
    ], NOW);
    expect(r).toEqual([{ kind: "no-test", siteId: "a", site: "A" }]);
  });

  it("wpisy bez budowy nie dają przypomnienia o próbie", () => {
    const r = studyReminders([entry({ site: "", topic: "proba-wody" })], NOW);
    expect(r).toEqual([]);
  });

  it("nazwa budowy z najnowszego wpisu", () => {
    const r = studyReminders([
      entry({ siteId: "x", site: "Stara nazwa", at: NOW - 2 * DAY, topic: "proba-wody" }),
      entry({ siteId: "x", site: "Nowa nazwa", at: NOW - DAY, topic: "proba-wody" }),
    ], NOW);
    expect(r).toEqual([{ kind: "no-test", siteId: "x", site: "Nowa nazwa" }]);
  });
});

describe("przypomnienie: zamówione, a nie dojechało", () => {
  const card = (id: string, shortages: NonNullable<import("./sites").SiteCard["shortages"]>, extra: Partial<import("./sites").SiteCard> = {}) =>
    ({ id, name: id === "k1" ? "Lipowa 5" : "Polna 2", address: "", investor: "", created: 0, shortages, ...extra });
  const item = (id: string, text: string, status: "missing" | "ordered" | "delivered", changedDaysAgo: number) =>
    ({ id, text, qty: "", status, at: NOW - 10 * DAY, changed: NOW - changedDaysAgo * DAY });

  it("zamówione ponad 3 dni temu, niedostarczone — jedno przypomnienie na budowę z nazwami", () => {
    const sites = {
      k1: card("k1", [item("a", "Klej PCV", "ordered", 4), item("b", "Rura PEX 16", "ordered", 5), item("c", "Otulina", "ordered", 1), item("d", "Kolano", "delivered", 9)]),
      k2: card("k2", [item("e", "Syfon", "missing", 9)]),
    };
    expect(studyReminders([], NOW, sites)).toEqual([{ kind: "late-order", siteId: "k1", site: "Lipowa 5", items: ["Klej PCV", "Rura PEX 16"] }]);
  });

  it("budowa w archiwum i świeże zamówienia — bez przypomnienia", () => {
    expect(studyReminders([], NOW, { k1: card("k1", [item("a", "Klej PCV", "ordered", 9)], { archived: NOW }) })).toEqual([]);
    expect(studyReminders([], NOW, { k1: card("k1", [item("a", "Klej PCV", "ordered", 2)]) })).toEqual([]);
  });

  it("z datą dostawy: zaległe dopiero po końcu dnia dostawy, niezależnie od daty zmiany", () => {
    const withDue = (due: number, changedDaysAgo: number) => ({ ...item("a", "Klej PCV", "ordered", changedDaysAgo), due });
    // Dostawa wczoraj: zaległa już dziś rano, choć zamówienie świeże.
    expect(studyReminders([], NOW, { k1: card("k1", [withDue(NOW - DAY, 1)]) })).toHaveLength(1);
    // Dostawa dziś: jeszcze nie zaległa (jest tylko „dostawa dziś”, 2.2), mimo że zamówione dawno.
    expect(studyReminders([], NOW, { k1: card("k1", [withDue(NOW, 9)]) })).toEqual([{ kind: "delivery-today", siteId: "k1", site: "Lipowa 5", items: ["Klej PCV"] }]);
  });

  it("bez daty zmiany liczy się od dopisania", () => {
    const old = { id: "a", text: "Klej PCV", qty: "", status: "ordered" as const, at: NOW - 5 * DAY };
    expect(studyReminders([], NOW, { k1: card("k1", [old]) })).toHaveLength(1);
  });
});

describe("próba przed zakryciem z etapów karty (U1)", () => {
  type Card = Parameters<typeof studyReminders>[2] extends Readonly<Record<string, infer C>> | undefined ? C : never;
  const card = (id: string, stages: { id: string; name: string; done?: number }[], extra: Partial<Card> = {}) =>
    ({ id, name: "Lipowa 5", address: "", investor: "", created: 0, shortages: [], stages, ...extra }) as Card;
  const installed = { id: "kan-pod", name: "Kanalizacja podposadzkowa", done: NOW - DAY };
  const cover = { id: "zakrycie", name: "Zakrycie instalacji" };

  it("instalacja odhaczona, bez próby i zakrycia → przypomnienie przed zakryciem", () => {
    expect(studyReminders([], NOW, { k1: card("k1", [installed, cover]) })).toEqual([
      { kind: "pre-cover-test", siteId: "k1", site: "Lipowa 5" },
    ]);
  });

  it("budowa elektryka z odhaczonym etapem instalacji — bez przypomnienia o próbie", () => {
    expect(studyReminders([], NOW, { k1: card("k1", [installed, cover], { trade: "elektryk" }) })).toEqual([]);
  });

  it("remont elektryka z dołożonym etapem próby — przypomina", () => {
    const test = { id: "proba", name: "Próba szczelności" };
    expect(studyReminders([], NOW, { k1: card("k1", [installed, test, cover], { trade: "elektryk" }) })).toHaveLength(1);
  });

  it("zakrycie odhaczone, próba odhaczona albo brak odhaczonej instalacji — bez przypomnienia", () => {
    expect(studyReminders([], NOW, { k1: card("k1", [installed, { ...cover, done: NOW }]) })).toEqual([]);
    expect(studyReminders([], NOW, { k1: card("k1", [installed, { id: "proba", name: "Próba szczelności", done: NOW }, cover]) })).toEqual([]);
    expect(studyReminders([], NOW, { k1: card("k1", [{ ...cover }]) })).toEqual([]);
    expect(studyReminders([], NOW, { k1: card("k1", [installed, cover], { archived: NOW }) })).toEqual([]);
  });

  it("B11: nieszczelna albo trwająca próba nie zamyka przypomnienia", () => {
    const t = { medium: "air" as const, bar: 6, minutes: 30, drop: 0, ok: true };
    const kinds = (test: object) => studyReminders([entry({ siteId: "k1", site: "Lipowa 5", topic: "proba-wody", test: { ...t, ...test } })], NOW).map((r) => r.kind);
    expect(kinds({ ok: false })).toEqual(["no-test"]);
    expect(kinds({ startedAt: NOW })).toEqual(["no-test"]);
    expect(kinds({})).toEqual([]);
  });

  it("budowa z wpisem o montażu bez próby dostaje tylko przypomnienie „no-test”, bez duplikatu", () => {
    const r = studyReminders([entry({ siteId: "k1", site: "Lipowa 5", topic: "proba-wody" })], NOW, { k1: card("k1", [installed, cover]) });
    expect(r).toEqual([{ kind: "no-test", siteId: "k1", site: "Lipowa 5" }]);
  });

  it("„no-test” znika przy budowie w archiwum i przy odhaczonej próbie albo zakryciu na karcie", () => {
    const e = [entry({ siteId: "k1", site: "Lipowa 5", topic: "proba-wody" })];
    expect(studyReminders(e, NOW, { k1: card("k1", [installed, cover], { archived: NOW }) })).toEqual([]);
    expect(studyReminders(e, NOW, { k1: card("k1", [installed, { id: "proba", name: "Próba szczelności", done: NOW }, cover]) })).toEqual([]);
    expect(studyReminders(e, NOW, { k1: card("k1", [installed, { ...cover, done: NOW }]) })).toEqual([]);
  });

  it("protokół w dzienniku wyłącza przypomnienie z etapów", () => {
    const r = studyReminders([entry({ siteId: "k1", site: "Lipowa 5", topic: "proba-wody", test: { medium: "air", bar: 6, minutes: 15, drop: 0, ok: true } })], NOW, { k1: card("k1", [installed, cover]) });
    expect(r).toEqual([]);
  });
});

describe("dostawa dziś (2.2)", () => {
  const card = (id: string, shortages: NonNullable<import("./sites").SiteCard["shortages"]>) =>
    ({ id, name: "Lipowa 5", address: "", investor: "", created: 0, shortages });
  const item = (id: string, text: string, status: "missing" | "ordered" | "delivered", due?: number) =>
    ({ id, text, qty: "", status, at: NOW - 10 * DAY, changed: NOW - DAY, ...(due !== undefined ? { due } : {}) });

  it("zamówione z terminem na dziś — przypomnienie z pozycjami; jutro i wczoraj nie", () => {
    const sites = {
      k1: card("k1", [item("a", "Klej PCV", "ordered", NOW), item("b", "Rura", "ordered", NOW + DAY), item("c", "Kolano", "ordered", NOW - DAY)]),
    };
    const reminders = studyReminders([], NOW, sites);
    expect(reminders.filter((r) => r.kind === "delivery-today")).toEqual([{ kind: "delivery-today", siteId: "k1", site: "Lipowa 5", items: ["Klej PCV"] }]);
  });

  it("dostarczone albo bez terminu nie są dostawą dziś", () => {
    const sites = { k1: card("k1", [item("a", "Klej", "delivered", NOW), item("b", "Rura", "ordered")]) };
    expect(studyReminders([], NOW, sites).some((r) => r.kind === "delivery-today")).toBe(false);
  });
});

describe("przypomnienie: koniec gwarancji", () => {
  const card = (warranty: string) => ({ k1: { id: "k1", name: "Lipowa 5", warranty } });

  it("budowa w archiwum też przypomina o końcu gwarancji", () => {
    const now = new Date(2026, 9, 20, 12).getTime();
    const archived = { k1: { id: "k1", name: "Lipowa 5", warranty: "2026-11-01", archived: 1 } };
    expect(studyReminders([], now, archived)).toEqual([{ kind: "warranty-expiring", siteId: "k1", site: "Lipowa 5", daysLeft: 12 }]);
  });

  it("liczy dni od dzisiejszego dnia lokalnego, także zaraz po północy (w UTC jest jeszcze wczoraj)", () => {
    const night = new Date(2026, 9, 16, 0, 30).getTime();
    expect(studyReminders([], night, card("2026-11-15"))).toEqual([{ kind: "warranty-expiring", siteId: "k1", site: "Lipowa 5", daysLeft: 30 }]);
    expect(studyReminders([], night, card("2026-11-16"))).toEqual([]);
    expect(studyReminders([], night, card("2026-10-15"))).toEqual([]);
  });
});
