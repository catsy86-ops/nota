import { expect, it, vi } from "vitest";
import { mkdirSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { dirname, resolve } from "node:path";
import * as Y from "yjs";
import { createYjsStore } from "@/lib/yjsStore";
import { createPrivateNotes } from "@/lib/privateNotes";
import { createVersionsStore } from "@/lib/versionsStore";
import { createYDebts } from "@/lib/debts/yDebts";
import { createYTraining } from "@/lib/training/yTraining";
import { createYDiet } from "@/lib/diet/yDiet";
import { createYSupplements } from "@/lib/supplements/ySupplements";
import { createYStudy } from "@/lib/study/yStudy";
import { createYEntryCheck } from "@/lib/study/yEntryCheck";
import { SCHEMA_VERSION } from "@/lib/formatSchema";

/**
 * Generator wzorców działów (4.6 planu dopracowania): `dzialy-<wersja>.update` obok `<wersja>.update`, które mają tylko
 * notatki, foldery i etykiety i są w każdej wersji takie same. Tu każdy wzorzec powstał z kodu **swojej** wersji:
 * Długi, Praca, Ćwiczenia, Plany i skarbiec w kształcie, w jakim tamten kod je zapisywał.
 *
 * Bieżąca wersja (tylko przy podniesieniu `SCHEMA_VERSION`):
 *   GEN_DOC_FIXTURE=1 npx vitest run src/test/fixtures/docs/generateDzialy.test.ts
 * Starsza: ten sam plik uruchomiony w drzewie commita sprzed podniesienia wersji, wynik do `GEN_DZIALY_FIXTURE_OUT`:
 * 1 → `98706d2f^`, 2 → `ec8be170^`, 3 → `e8fd645c^`. Dlatego działy, których wtedy nie było, ładuje `import.meta.glob`
 * (brak pliku = brak działu), a pola nowsze niż dana wersja są pod warunkiem `V`. Istniejącego wzorca nie nadpisywać.
 *
 * Dane zmyślone: osoby „Osoba A”, telefony 000…, NIP 1234563218 z podręczników, hasło tylko do tego pliku.
 */
const V: number = SCHEMA_VERSION;
const T0 = 1_760_000_000_000;
const PASSWORD = "wzorzec-tylko-do-testow-1";
const H = (c: string) => c.repeat(64);

/** Fabryka z modułu, którego starsza wersja może nie mieć; `null` = działu jeszcze nie było. */
type Api = Record<string, (...args: never[]) => unknown>;
const LATER = import.meta.glob([
  "/src/lib/plans/yPlans.ts", "/src/lib/study/yPoints.ts", "/src/lib/study/yBilling.ts", "/src/lib/study/yJobs.ts",
  "/src/lib/study/yPricing.ts", "/src/lib/study/yKits.ts", "/src/lib/study/yVan.ts", "/src/lib/clients/yClients.ts",
  "/src/lib/weight/yWeight.ts", "/src/lib/weight/yMeasures.ts", "/src/lib/ksef/yInvoices.ts", "/src/lib/ksef/yInvoiceStatus.ts", "/src/lib/ksef/fa3.ts",
]);
async function later(path: string, factory: string, doc: Y.Doc): Promise<Api | null> {
  const load = LATER[`/src/lib/${path}.ts`];
  if (!load) return null;
  return ((await load()) as Record<string, (d: Y.Doc) => Api>)[factory](doc);
}
/** Wywołanie z kontrolą: magazyn, który odrzucił wpis (`false` albo `null`), zostawiłby cichą dziurę we wzorcu. */
function call(api: Api, name: string, ...args: unknown[]): void {
  expect(api[name], `${name}: brak funkcji w tej wersji`).toBeTypeOf("function");
  const result = (api[name] as (...a: unknown[]) => unknown)(...args);
  expect(result === false || result === null, `${name} odrzucone: ${JSON.stringify(args)}`).toBe(false);
}

const note = (id: string, over: Record<string, unknown> = {}) => ({
  id, title: `Notatka ${id}`, content: `Treść ${id}`, color: "default", pinned: false, archived: false,
  trashed: false, trashedAt: null, labels: [], reminder: null, priority: "none", images: [], checklist: [],
  folderId: null, order: 0, createdAt: T0, updatedAt: T0, ...over,
});

function debts(doc: Y.Doc) {
  const y = createYDebts(doc) as unknown as Api;
  call(y, "add", { id: "d1", person: "Osoba A", kind: "lent", amount: 120_000, at: "2025-10-01", note: "na materiał", created: T0, dueNoteId: "n1" });
  call(y, "add", { id: "d2", person: "Osoba A", kind: "repaid", amount: 20_050, at: "2025-10-08", note: "", created: T0 + 1, ...(V >= 2 ? { settle: true } : {}) });
  call(y, "add", { id: "d3", person: "Osoba B", kind: "borrowed", amount: 1, at: "2025-10-05", note: "", created: T0 + 2 });
  if (V >= 3) {
    call(y, "addPlan", { id: "rp1", entryId: "d1", count: 4, day: 31, first: "2025-10-31", created: T0 });
    call(y, "setProof", "d1", H("d"), T0);
  }
}

async function exercises(doc: Y.Doc) {
  const y = createYTraining(doc) as unknown as Api;
  call(y, "addCustom", { id: "wlasne-1", name: "Uginanie z podparciem", group: "biceps", equipment: ["hantle"], hint: "Łokcie przy ciele." });
  call(y, "addEntry", { id: "t1", day: "2025-10-06", time: "18:30", exerciseId: "biceps-uginanie", sets: [{ reps: 10, kg: 8, ...(V >= 3 ? { rir: 2 } : {}) }, { reps: 8, kg: 8.5 }], note: "lekko", created: T0 });
  call(y, "addEntry", { id: "t2", day: "2025-10-07", exerciseId: "wlasne-1", sets: [{ reps: 12 }], note: "", created: T0 + 1 });
  call(y, "addPlan", { id: "tp1", name: "Góra", exerciseIds: ["biceps-uginanie", "wlasne-1"], targetSets: 4, targetReps: 12, created: T0 });
  call(y, "setReminder", { time: "18:00", noteId: "n1" });
  call(y, "setEquipment", { dumbbellMaxKg: 20 });
  const diet = createYDiet(doc) as unknown as Api;
  call(diet, "add", { id: "m1", day: "2025-10-06", time: "08:00", text: "Owsianka", kcal: 450, protein: 18, created: T0 });
  call(diet, "setGoals", { kcal: 2400, protein: 130 });
  if (V >= 3) call(diet, "pin", { text: "Kefir", kcal: 120 }, T0);
  const sup = createYSupplements(doc) as unknown as Api;
  call(sup, "add", { id: "s1", name: "Kreatyna", dose: "5 g", when: "rano", created: T0 });
  call(sup, "setTaken", "2025-10-06", "s1", true);
  const weight = await later("weight/yWeight", "createYWeight", doc);
  if (weight) call(weight, "set", { day: "2025-10-06", kg: 81.4, created: T0 });
  const measures = await later("weight/yMeasures", "createYMeasures", doc);
  if (measures) call(measures, "set", { day: "2025-10-06", part: "pas", cm: 88.5, created: T0 });
}

async function work(doc: Y.Doc) {
  const y = createYStudy(doc) as unknown as Api;
  call(y, "setColumn", "spadki", "done");
  call(y, "recordRound", "urzadzenie-a", 80, "2025-10-06", [], [{ id: "q1", ok: false }]);
  call(y, "addCustom", { kind: "question", id: "c-1", topic: "spadki", question: "Jaki spadek ma rura 50?", correct: "2%", wrong: ["0%", "10%", "20%"], explanation: "" });
  call(y, "saveSite", {
    id: "budowa-1", name: "Budowa 1", address: "Przykładowa 1", investor: "Osoba A", phone: "000000000", access: "kod 0000",
    geo: { lat: 50, lng: 20, acc: 10 }, created: T0, ...(V >= 2 ? { rate: 60 } : {}),
  });
  call(y, "saveSite", { id: "budowa-2", name: "Budowa 2", address: "", investor: "", created: T0 + 1, archived: T0 + 5 });
  call(y, "setSiteList", "budowa-1", "stage", [{ id: "woda", name: "Rozprowadzenie wody", done: T0 }, { id: "s-1", name: "Próba" }], []);
  call(y, "setSiteList", "budowa-1", "short", [{ id: "b1", text: "Rura PEX 16", qty: "50 m", status: "ordered", at: T0, changed: T0 + 1, ...(V >= 4 ? { place: "Łazienka" } : {}) }], []);
  call(y, "setSiteList", "budowa-1", "hours", [{ id: "2025-10-06", minutes: 480 }], []);
  call(y, "setSiteList", "budowa-1", "order", [{ at: T0, items: [{ name: "Kolano 16", qty: 4 }] }], []);
  const entry = (id: string, over: object) => ({ id, at: T0, kind: "note", topic: null, text: id, site: "Budowa 1", siteId: "budowa-1", checked: [], images: [], ...over });
  call(y, "addEntry", entry("w1", {
    kind: "ok", text: "Podejścia w łazience", checked: ["dok-1"], images: [H("1"), H("2")], captions: { [H("1")]: "przed zakryciem" },
    fittings: [{ name: "Kolano 16", qty: 4 }], stage: "woda", geo: { lat: 50, lng: 20, acc: 5 },
    test: { medium: "water", bar: 6, minutes: 30, drop: 0, ok: true },
    ...(V >= 2 ? { pipes: [{ name: "Rura PEX 16×2", cm: 1250 }], by: "Ola", point: "p1", supply: "site" } : {}),
    ...(V >= 3 ? { wTemp: 7, wRain: 1.5, testSystem: "woda", testSigner: "Osoba A", testSigned: T0 + 9 } : {}),
  }));
  call(y, "addEntry", entry("w2", {
    kind: "problem", at: T0 + 1, text: "Przeciek", topic: "spadki", resolved: T0 + 2, solution: "Wymieniona złączka",
    ...(V >= 2 ? { owner: "Osoba B", due: "2025-10-20", after: [H("3")] } : {}),
  }));
  // Wpis bez karty budowy — budowa tylko z nazwy, jak przed kartami.
  call(y, "addEntry", { id: "w3", at: T0 + 2, kind: "note", topic: null, text: "Bez karty", site: "Dawna budowa", checked: [], images: [] });
  if (V >= 3) call(y, "addEntry", entry("w4", { at: T0 + 3, text: "Dodatkowy punkt", extraWork: true, workAmount: 350, workAccepted: T0 + 4, workAcceptVia: "sms" }));
  if (V >= 4) call(y, "addEntry", entry("w5", { at: T0 + 4, kind: "problem", text: "Rysa", faultStage: "fixing", faultStageAt: T0 + 4 }));
  call(createYEntryCheck(doc) as unknown as Api, "setRecord", { site: "budowa-1", day: "2025-10-06", done: ["ochrona"], at: T0 });

  const points = await later("study/yPoints", "createYPoints", doc);
  if (points) call(points, "addRoom", "budowa-1", { id: "r1", name: "Łazienka", order: 0 }, [{ id: "p1", room: "r1", type: "umywalka", sides: ["z", "c", "k"], height: 55, steps: { podejscie: T0 }, order: 0, ...(V >= 3 ? { rate: 90 } : {}) }]);
  const billing = await later("study/yBilling", "createYBilling", doc);
  if (billing) {
    call(billing, "setModes", "budowa-1", ["hours", "points"]);
    call(billing, "setPointRate", "budowa-1", null, 80);
    call(billing, "setPointRate", "budowa-1", "umywalka", 95.5);
    call(billing, "addPayment", "budowa-1", { id: "wp1", day: "2025-10-08", amount: 500, note: "zaliczka" });
  }
  const jobs = await later("study/yJobs", "createYJobs", doc);
  if (jobs) {
    call(jobs, "setMeta", "budowa-1", { status: "quote", scope: "Łazienka", margin: 10 }, T0);
    call(jobs, "saveItem", "budowa-1", { id: "i1", kind: "labor", name: "Podejście", qty: 3, unit: "szt.", price: 120, order: 0 });
    call(jobs, "setDoc", "budowa-1", { number: "W/A/2025/001", issued: "2025-10-06", vatMode: "net", vatRate: 8, discount: 5 }, T0);
    if (V >= 4) call(jobs, "setMeta", "budowa-1", { status: "done", paidAmount: 100 }, T0 + 7);
  }
  const pricing = await later("study/yPricing", "createYPricing", doc);
  if (pricing) call(pricing, "setMaterial", "kolano 16", 12.5);
  const kits = await later("study/yKits", "createYKits", doc);
  if (kits) call(kits, "save", { id: "z1", name: "Mój zestaw", fittings: [{ name: "Trójnik 16", qty: 2 }], pipes: [{ name: "Rura PEX 16×2", cm: 300 }] });
  const van = await later("study/yVan", "createYVan", doc);
  if (van) {
    call(van, "saveItem", { id: "v1", name: "Kolano 16", unit: "szt.", min: 5, at: T0, order: 0 });
    call(van, "addEvent", { id: "e1", item: "v1", kind: "count", qty: 20, at: T0 });
  }
  const clients = await later("clients/yClients", "createYClients", doc);
  if (clients) {
    call(clients, "add", { id: "k1", name: "Firma Przykładowa", kind: "company", nip: "1234563218", address1: "Przykładowa 1", address2: "", phone: "000000000", email: "", note: "", created: T0 });
    call(clients, "linkSite", "budowa-1", "k1");
  }
  const invoices = await later("ksef/yInvoices", "createYInvoices", doc);
  if (invoices) {
    const invoice = {
      number: "FV/A/2025/001", issueDate: "2025-10-06", saleDate: "2025-10-06", priceMode: "gross",
      seller: { name: "Firma Przykładowa", nip: "1234563218", address1: "Przykładowa 1" }, buyer: { name: "Osoba A", nip: "", address1: "Przykładowa 2" },
      lines: [{ name: "Podejście", unit: "szt.", qtyMilli: 3000, unitPrice: 12_960, rate: 8 }],
    };
    const { buildFa3Xml } = (await LATER["/src/lib/ksef/fa3.ts"]()) as { buildFa3Xml(i: unknown, at: number): string };
    const xml = buildFa3Xml(invoice, T0);
    call(invoices, "add", { id: "fv1", number: invoice.number, issuedAt: T0, siteId: "budowa-1", invoice, xml, hash: createHash("sha256").update(xml, "utf8").digest("hex"), device: "A" });
    const status = await later("ksef/yInvoiceStatus", "createYInvoiceStatus", doc);
    if (status) {
      call(status, "setSent", "fv1", T0 + 1);
      call(status, "addPayment", "fv1", { id: "fp1", day: "2025-10-09", amount: 10_000 });
    }
  }
}

async function plans(doc: Y.Doc) {
  const y = await later("plans/yPlans", "createYPlans", doc);
  if (!y) return;
  const project = { id: "plan-1", name: "Parter", siteId: "budowa-1", image: { ref: H("a"), type: "image/png", size: 1000, w: 2000, h: 1000 }, status: "active", createdAt: T0, updatedAt: T0, ...(V >= 4 ? { wastePct: 10, series: "plan-1", rev: 1 } : {}) };
  // Klucz `x` (źródło PDF) i `a` (znaczniki) doszły w wersji 4.
  if (V >= 4) call(y, "createProject", project, { kind: "pdf", ref: H("b"), size: 5000, page: 2, pages: 3, pageW: 842, pageH: 595 });
  else call(y, "createProject", project);
  call(y, "setCalibration", "plan-1", { a: { x: 0, y: 0 }, b: { x: 100, y: 0 }, meters: 2, at: T0 });
  call(y, "setColors", "plan-1", [{ hex: "#0000ff", system: "cold" }]);
  call(y, "save", "r", "plan-1", { id: "r1", system: "cold", diameterMm: 16, pts: [0, 0, 100, 0, 100, 50.5], source: "manual", verified: true, label: "pion", at: T0 });
  call(y, "save", "t", "plan-1", { id: "t1", raw: "dn16", text: "DN16", box: [10, 10, 40, 12], confidence: 0.9, verified: false, at: T0 });
  call(y, "save", "s", "plan-1", { id: "s1", type: "valve", x: 50, y: 60, system: "cold", manual: true, verified: true, at: T0 });
  call(y, "save", "i", "plan-1", { id: "i1", category: "armatura", description: "Zawór kulowy", quantity: 2, unit: "szt", verified: true, at: T0 });
  if (V < 4) return;
  call(y, "save", "a", "plan-1", { id: "a1", type: "measure", shape: "area", pts: [0, 0, 100, 0, 100, 100], at: T0 });
  call(y, "save", "a", "plan-1", { id: "a2", type: "pin", pts: [30, 40], text: "przeciek", color: "danger", entryId: "w2", at: T0 + 1 });
  call(y, "setPrices", "plan-1", { "rura|cold|16": 7.25 });
  call(y, "setBlocks", "plan-1", { ZAWOR: "valve" });
  // Druga wersja arkusza z DXF: źródło innego rodzaju, ukryte warstwy i wyrównanie do pierwszej.
  call(y, "createProject", { ...project, id: "plan-2", name: "Parter 2", rev: 2 }, { kind: "dxf", ref: H("c"), size: 9000, minX: -10, minY: 0, w: 4000, h: 2000, units: 4 });
  call(y, "setLayers", "plan-2", ["OPISY"]);
  call(y, "setAlign", "plan-2", { to: "plan-1", m: [1, 0, 0, 1, 5, 0] });
}

async function vault(store: ReturnType<typeof createYjsStore>) {
  const pn = createPrivateNotes(store, { iterations: 1000, minIterations: 1000, writeDelayMs: 5, versions: createVersionsStore(`dzialy.${crypto.randomUUID()}.`) });
  await pn.setup(PASSWORD);
  expect(await pn.lockNote("tajna")).toEqual({ ok: true });
  if (V >= 4) {
    expect(await pn.lockNote("tajna-plik")).toEqual({ ok: true });
    const bytes = new TextEncoder().encode("%PDF-1.7 wzorzec");
    const add = (pn as unknown as { addVaultFiles(id: string, f: unknown[]): Promise<unknown> }).addVaultFiles;
    expect(await add("tajna-plik", [{ name: "umowa.pdf", type: "application/pdf", size: bytes.length, bytes }])).toMatchObject({ ok: true, added: 1 });
  }
}

it.skipIf(!process.env.GEN_DOC_FIXTURE)("generuje wzorzec działów dla bieżącej wersji formatu", async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: T0 });
  try {
    const store = createYjsStore(`dzialy-fixture-${crypto.randomUUID()}`);
    store.doc.clientID = 2000 + V;
    store.upsertNote(note("n1", { reminder: T0 + 86_400_000 }) as never);
    store.upsertNote(note("tajna", { title: "Sejf", content: "treść prywatna", labels: ["dom"], checklist: [{ id: "c1", text: "klucz", checked: true }] }) as never);
    if (V >= 4) store.upsertNote(note("tajna-plik", { title: "Z plikiem", content: "umowa w załączniku" }) as never);
    debts(store.doc);
    await exercises(store.doc);
    await work(store.doc);
    await plans(store.doc);
    await vault(store);
    const out = process.env.GEN_DZIALY_FIXTURE_OUT ?? resolve(process.cwd(), `src/test/fixtures/docs/dzialy-${V}.update`);
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, Y.encodeStateAsUpdate(store.doc));
  } finally { vi.useRealTimers(); }
});
