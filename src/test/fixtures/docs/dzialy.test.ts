import { afterEach, describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import * as Y from "yjs";
import { createYjsStore } from "@/lib/yjsStore";
import { SCHEMA_VERSION } from "@/lib/formatSchema";
import { DOC_MIGRATIONS } from "@/lib/migrations/registry";
import { runDocMigrations } from "@/lib/migrations/runner";
import { createPrivateNotes } from "@/lib/privateNotes";
import { createVersionsStore } from "@/lib/versionsStore";
import { resetDocFormatForTests } from "@/lib/docFormat";
import { createYDebts } from "@/lib/debts/yDebts";
import { debtProofRefsIn } from "@/lib/debts/proofs";
import { createYTraining } from "@/lib/training/yTraining";
import { createYDiet } from "@/lib/diet/yDiet";
import { createYSupplements } from "@/lib/supplements/ySupplements";
import { createYWeight } from "@/lib/weight/yWeight";
import { createYMeasures } from "@/lib/weight/yMeasures";
import { createYStudy } from "@/lib/study/yStudy";
import { journalRefsIn } from "@/lib/study/journalRefs";
import { createYEntryCheck } from "@/lib/study/yEntryCheck";
import { createYPoints } from "@/lib/study/yPoints";
import { createYBilling } from "@/lib/study/yBilling";
import { createYJobs } from "@/lib/study/yJobs";
import { createYPricing } from "@/lib/study/yPricing";
import { createYKits } from "@/lib/study/yKits";
import { createYVan } from "@/lib/study/yVan";
import { createYClients } from "@/lib/clients/yClients";
import { createYInvoices, verifyRecord } from "@/lib/ksef/yInvoices";
import { createYInvoiceStatus } from "@/lib/ksef/yInvoiceStatus";
import { createYPlans } from "@/lib/plans/yPlans";
import { planRefsIn } from "@/lib/plans/planRefs";

/**
 * 4.6 planu dopracowania: wzorce działów (`dzialy-<wersja>.update`, generator w `generateDzialy.test.ts`) — Długi, Praca,
 * Ćwiczenia, Plany i skarbiec zapisane kodem danej wersji formatu, czytane bieżącym. `<wersja>.update` sprawdzają tylko
 * notatki, foldery i etykiety. Tu każdy dokument przechodzi najpierw przez rejestr migracji, więc przyszła migracja działu
 * trafi od razu na prawdziwe stare kształty.
 */
const DIR = resolve(process.cwd(), "src/test/fixtures/docs");
const versions = readdirSync(DIR).flatMap((f) => /^dzialy-(\d+)\.update$/.exec(f)?.[1] ?? []).map(Number).sort((a, b) => a - b);
const T0 = 1_760_000_000_000;
const PASSWORD = "wzorzec-tylko-do-testow-1";
const H = (c: string) => c.repeat(64);

async function load(v: number) {
  const store = createYjsStore(`dzialy-${v}-${crypto.randomUUID()}`);
  Y.applyUpdate(store.doc, new Uint8Array(readFileSync(resolve(DIR, `dzialy-${v}.update`))));
  const res = await runDocMigrations(store.doc, DOC_MIGRATIONS, {
    lock: (fn) => fn(), snapshot: async () => {}, failures: { get: () => 0, set: () => {} }, log: () => {}, version: "test",
  });
  expect(res.failed).toEqual([]);
  return store;
}

/** Ile kluczy z danym początkiem ma mapa — projekcja nie może pokazać mniej (cicha strata przy odczycie). */
const count = (doc: Y.Doc, map: string, prefix = "") => [...doc.getMap(map).keys()].filter((k) => k.startsWith(prefix)).length;

afterEach(() => resetDocFormatForTests());

describe("wzorce działów (4.6)", () => {
  it("bieżąca wersja formatu i wszystkie wcześniejsze mają wzorzec działów", () => {
    expect(versions).toEqual(Array.from({ length: SCHEMA_VERSION }, (_, i) => i + 1));
  });

  it("wzorce naprawdę się różnią: działy i pola dochodzą z wersją", () => {
    const maps = versions.map((v) => {
      const doc = new Y.Doc();
      Y.applyUpdate(doc, new Uint8Array(readFileSync(resolve(DIR, `dzialy-${v}.update`))));
      return new Set([...doc.share.keys()]);
    });
    expect(maps[0].has("plans")).toBe(false);
    expect(maps[1].has("plans")).toBe(true);
    expect(maps[1].has("debtPlans")).toBe(false);
    expect(maps[2].has("debtPlans")).toBe(true);
    expect(maps[2].has("docFormat")).toBe(false);
    expect(maps[3].has("docFormat")).toBe(true);
  });

  it.each(versions)("wersja %i, Długi: wpisy, saldo w groszach, raty i dowód", async (v) => {
    const { doc } = await load(v);
    const y = createYDebts(doc);
    expect(y.get().map((e) => e.id)).toEqual(["d2", "d3", "d1"]);
    expect(y.get()[2]).toEqual({ id: "d1", person: "Osoba A", kind: "lent", amount: 120_000, at: "2025-10-01", note: "na materiał", created: T0, dueNoteId: "n1" });
    expect(y.get()[0]).toMatchObject({ kind: "repaid", amount: 20_050, ...(v >= 2 ? { settle: true } : {}) });
    expect(y.plans()).toEqual(v >= 3 ? [{ id: "rp1", entryId: "d1", count: 4, day: 31, first: "2025-10-31", created: T0 }] : []);
    expect([...debtProofRefsIn(doc)]).toEqual(v >= 3 ? [H("d")] : []);
  });

  it.each(versions)("wersja %i, Ćwiczenia: trening z własnym ćwiczeniem, dieta, suplementy, pomiary", async (v) => {
    const { doc } = await load(v);
    const t = createYTraining(doc);
    expect(t.getCustom()).toEqual([{ id: "wlasne-1", name: "Uginanie z podparciem", group: "biceps", equipment: ["hantle"], hint: "Łokcie przy ciele." }]);
    expect(t.getEntries()).toEqual([
      { id: "t1", day: "2025-10-06", time: "18:30", exerciseId: "biceps-uginanie", sets: [{ reps: 10, kg: 8, ...(v >= 3 ? { rir: 2 } : {}) }, { reps: 8, kg: 8.5 }], note: "lekko", created: T0 },
      { id: "t2", day: "2025-10-07", exerciseId: "wlasne-1", sets: [{ reps: 12 }], note: "", created: T0 + 1 },
    ]);
    expect(t.getPlans()).toEqual([{ id: "tp1", name: "Góra", exerciseIds: ["biceps-uginanie", "wlasne-1"], targetSets: 4, targetReps: 12, created: T0 }]);
    expect(t.getReminder()).toEqual({ time: "18:00", noteId: "n1" });
    expect(t.getEquipment()).toEqual({ dumbbellMaxKg: 20 });
    const diet = createYDiet(doc);
    expect(diet.get()).toEqual([{ id: "m1", day: "2025-10-06", time: "08:00", text: "Owsianka", kcal: 450, protein: 18, created: T0 }]);
    expect(diet.getGoals()).toEqual({ kcal: 2400, protein: 130 });
    expect(diet.getFavorites().map((f) => f.text)).toEqual(v >= 3 ? ["Kefir"] : []);
    const sup = createYSupplements(doc);
    expect(sup.get()).toEqual([{ id: "s1", name: "Kreatyna", dose: "5 g", when: "rano", created: T0 }]);
    expect(sup.getTaken().size).toBe(1);
    expect(createYWeight(doc).get()).toEqual(v >= 2 ? [{ day: "2025-10-06", kg: 81.4, created: T0 }] : []);
    expect(createYMeasures(doc).get()).toEqual(v >= 3 ? [{ day: "2025-10-06", part: "pas", cm: 88.5, created: T0 }] : []);
  });

  it.each(versions)("wersja %i, Praca: Dziennik, karty budów z listami, Nauka", async (v) => {
    const { doc } = await load(v);
    const s = createYStudy(doc).get();
    expect(s.journal.map((e) => e.id)).toEqual(["w1", "w2", "w3", ...(v >= 3 ? ["w4"] : []), ...(v >= 4 ? ["w5"] : [])]);
    expect(s.journal[0]).toMatchObject({
      kind: "ok", text: "Podejścia w łazience", siteId: "budowa-1", checked: ["dok-1"], images: [H("1"), H("2")],
      captions: { [H("1")]: "przed zakryciem" }, fittings: [{ name: "Kolano 16", qty: 4 }], stage: "woda",
      geo: { lat: 50, lng: 20, acc: 5 }, test: { medium: "water", bar: 6, minutes: 30, drop: 0, ok: true },
      ...(v >= 2 ? { pipes: [{ name: "Rura PEX 16×2", cm: 1250 }], by: "Ola", point: "p1", supply: "site" } : {}),
      ...(v >= 3 ? { wTemp: 7, wRain: 1.5, testSystem: "woda", testSigner: "Osoba A", testSigned: T0 + 9 } : {}),
    });
    expect(s.journal[1]).toMatchObject({ kind: "problem", topic: "spadki", resolved: T0 + 2, solution: "Wymieniona złączka", ...(v >= 2 ? { owner: "Osoba B", due: "2025-10-20", after: [H("3")] } : {}) });
    expect(s.journal[2]).toMatchObject({ site: "Dawna budowa" });
    expect(s.journal[2]).not.toHaveProperty("siteId");
    if (v >= 3) expect(s.journal[3]).toMatchObject({ extraWork: true, workAmount: 350, workAccepted: T0 + 4, workAcceptVia: "sms" });
    if (v >= 4) expect(s.journal[4]).toMatchObject({ faultStage: "fixing", faultStageAt: T0 + 4 });
    // Zdjęcia wpisów muszą być widoczne dla odśmiecania, inaczej stary dokument straciłby pliki.
    expect([...journalRefsIn(doc)].sort()).toEqual([H("1"), H("2"), ...(v >= 2 ? [H("3")] : [])]);

    expect(s.sites["budowa-1"]).toMatchObject({
      name: "Budowa 1", address: "Przykładowa 1", investor: "Osoba A", phone: "000000000", access: "kod 0000", geo: { lat: 50, lng: 20, acc: 10 },
      stages: [{ id: "woda", name: "Rozprowadzenie wody", done: T0 }, { id: "s-1", name: "Próba" }],
      shortages: [{ id: "b1", text: "Rura PEX 16", qty: "50 m", status: "ordered", ...(v >= 4 ? { place: "Łazienka" } : {}) }],
      hours: [{ id: "2025-10-06", minutes: 480 }], orders: [{ at: T0, items: [{ name: "Kolano 16", qty: 4 }] }], ...(v >= 2 ? { rate: 60 } : {}),
    });
    expect(s.sites["budowa-2"].archived).toBe(T0 + 5);
    // Problem we wpisie `w2` cofnął temat z „Umiem”.
    expect(s).toMatchObject({ board: { spadki: "doing" }, missed: { q1: true }, rounds: 1, bestPercent: 80 });
    expect(s.review.q1).toMatchObject({ due: "2025-10-07", last: "2025-10-06", lapses: 1, seen: 1, right: 0 });
    expect(s.custom).toMatchObject([{ id: "c-1", kind: "question", correct: "2%", wrong: ["0%", "10%", "20%"] }]);
    expect([...createYEntryCheck(doc).get().records.values()]).toEqual([{ site: "budowa-1", day: "2025-10-06", done: ["ochrona"], at: T0 }]);
  });

  it.each(versions.filter((v) => v >= 2))("wersja %i, Praca: punkty, rozliczenie, zlecenie, cennik, zestawy, auto, klient", async (v) => {
    const { doc } = await load(v);
    expect(createYPoints(doc).get("budowa-1")).toEqual({
      rooms: [{ id: "r1", name: "Łazienka", order: 0 }],
      points: [{ id: "p1", room: "r1", type: "umywalka", sides: ["z", "c", "k"], height: 55, steps: { podejscie: T0 }, order: 0, ...(v >= 3 ? { rate: 90 } : {}) }],
    });
    expect(createYBilling(doc).get("budowa-1")).toMatchObject({ modes: ["hours", "points"], pointRate: 80, typeRates: { umywalka: 95.5 }, payments: [{ id: "wp1", day: "2025-10-08", amount: 500, note: "zaliczka" }] });
    expect(createYJobs(doc).get("budowa-1")).toMatchObject({
      status: v >= 4 ? "done" : "quote", scope: "Łazienka", margin: 10, ...(v >= 4 ? { paidAmount: 100, doneAt: T0 + 7 } : {}),
      items: [{ id: "i1", kind: "labor", name: "Podejście", qty: 3, unit: "szt.", price: 120 }],
      doc: { number: "W/A/2025/001", issued: "2025-10-06", vatMode: "net", vatRate: 8, discount: 5 },
    });
    expect(createYPricing(doc).materials()).toEqual({ "kolano 16": 12.5 });
    const kits = createYKits(doc).get();
    expect(kits.kits).toHaveLength(count(doc, "studyKits", "k"));
    expect(kits.kits.at(-1)).toEqual({ id: "z1", name: "Mój zestaw", fittings: [{ name: "Trójnik 16", qty: 2 }], pipes: [{ name: "Rura PEX 16×2", cm: 300 }] });
    expect(createYVan(doc).get()).toMatchObject({ items: [{ id: "v1", name: "Kolano 16", min: 5 }], events: [{ id: "e1", item: "v1", kind: "count", qty: 20 }] });
    expect(createYClients(doc).clientOfSite("budowa-1")).toMatchObject({ id: "k1", name: "Firma Przykładowa", kind: "company", nip: "1234563218" });
  });

  it.each(versions.filter((v) => v >= 2))("wersja %i, faktura: rekord czytelny, a skrót nadal zgadza się z XML-em", async (v) => {
    const { doc } = await load(v);
    const y = createYInvoices(doc);
    expect(y.damaged()).toEqual([]);
    expect(y.all()).toHaveLength(1);
    expect(y.all()[0]).toMatchObject({ id: "fv1", number: "FV/A/2025/001", invoice: { lines: [{ qtyMilli: 3000, unitPrice: 12_960, rate: 8 }] } });
    expect(await verifyRecord(y.all()[0])).toBe(true);
    expect(createYInvoiceStatus(doc).all().get("fv1")).toEqual(v >= 4 ? { sentAt: T0 + 1, payments: [{ id: "fp1", day: "2025-10-09", amount: 10_000 }] } : undefined);
  });

  it.each(versions.filter((v) => v >= 2))("wersja %i, Plany: encje, a od 4 źródło (x) i znaczniki (a)", async (v) => {
    const { doc } = await load(v);
    const y = createYPlans(doc);
    expect(y.list().map((d) => d.project.id).sort()).toEqual(v >= 4 ? ["plan-1", "plan-2"] : ["plan-1"]);
    const p = y.get("plan-1")!;
    expect(p.project).toMatchObject({ name: "Parter", siteId: "budowa-1", status: "active", image: { ref: H("a"), w: 2000, h: 1000 } });
    expect(p).toMatchObject({
      calibration: { meters: 2 }, colors: [{ hex: "#0000ff", system: "cold" }],
      routes: [{ id: "r1", diameterMm: 16, pts: [0, 0, 100, 0, 100, 50.5], label: "pion" }],
      texts: [{ id: "t1", text: "DN16" }], symbols: [{ id: "s1", type: "valve" }], items: [{ id: "i1", quantity: 2, unit: "szt" }],
    });
    if (v < 4) {
      expect(p).toMatchObject({ source: null, marks: [], prices: {}, layers: null, align: null, blocks: null });
      expect([...planRefsIn(doc)]).toEqual([H("a")]);
      return;
    }
    expect(p.project).toMatchObject({ wastePct: 10, series: "plan-1", rev: 1 });
    expect(p.source).toEqual({ kind: "pdf", ref: H("b"), size: 5000, page: 2, pages: 3, pageW: 842, pageH: 595 });
    expect([...p.marks].sort((a, b) => a.id.localeCompare(b.id))).toEqual([
      { id: "a1", type: "measure", shape: "area", pts: [0, 0, 100, 0, 100, 100], at: T0 },
      { id: "a2", type: "pin", pts: [30, 40], text: "przeciek", color: "danger", entryId: "w2", at: T0 + 1 },
    ]);
    expect(p).toMatchObject({ prices: { "rura|cold|16": 7.25 }, blocks: { ZAWOR: "valve" } });
    expect(y.get("plan-2")).toMatchObject({ source: { kind: "dxf", ref: H("c"), minX: -10, w: 4000, units: 4 }, layers: ["OPISY"], align: { to: "plan-1", m: [1, 0, 0, 1, 5, 0] } });
    expect([...planRefsIn(doc)].sort()).toEqual([H("a"), H("b"), H("c")]);
  });

  it.each(versions)("wersja %i, skarbiec: hasło otwiera, żeton tamtej wersji się odszyfrowuje", async (v) => {
    const store = await load(v);
    expect(store.getVault("tajna")!.split(".")[0]).toBe(v === 1 ? "v1" : "v2");
    expect(JSON.stringify(store.doc.toJSON())).not.toContain("treść prywatna");
    const pn = createPrivateNotes(store, { iterations: 1000, minIterations: 1000, writeDelayMs: 5, versions: createVersionsStore(`dzialy.${crypto.randomUUID()}.`) });
    await expect(pn.unlock("inne-haslo-niz-we-wzorcu")).rejects.toThrow();
    await pn.unlock(PASSWORD);
    await pn.ensureDecrypted({ id: "tajna", vault: store.getVault("tajna")! });
    expect(pn.peek("tajna")).toMatchObject({ title: "Sejf", content: "treść prywatna", labels: ["dom"], checklist: [{ id: "c1", text: "klucz", checked: true }] });
    if (v < 4) return;
    expect(store.getVault("tajna-plik")!.startsWith("v3.")).toBe(true);
    await pn.ensureDecrypted({ id: "tajna-plik", vault: store.getVault("tajna-plik")! });
    expect(pn.peek("tajna-plik")).toMatchObject({ content: "umowa w załączniku" });
    const files = pn.vaultFilesOf("tajna-plik") as { name: string; blob: string }[];
    expect(files.map((f) => f.name)).toEqual(["umowa.pdf"]);
    expect(store.getVaultBlobs("tajna-plik")).toEqual([files[0].blob]);
  });

  it.each(versions)("wersja %i: edycja wpisu bieżącym kodem zmienia tylko tekst, a reszta wpisu zostaje", async (v) => {
    const { doc } = await load(v);
    const y = createYStudy(doc);
    const before = y.get().journal[0];
    y.updateEntry({ ...before, text: "Poprawiony" });
    expect(y.get().journal[0]).toEqual({ ...before, text: "Poprawiony" });
    // Świeże otwarcie zapisanego stanu widzi to samo (leniwa zamiana starych tablic na listy Yjs).
    const cold = new Y.Doc();
    Y.applyUpdate(cold, Y.encodeStateAsUpdate(doc));
    expect(createYStudy(cold).get().journal).toEqual(y.get().journal);
  });
});
