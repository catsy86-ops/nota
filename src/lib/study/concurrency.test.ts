import { siteStages } from "./stages";
import { siteOrder } from "./order";
import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { createYStudy, type JournalEntry } from "./yStudy";
import { createYJobs } from "./yJobs";
import { quotePrint, signatureValidFor } from "./jobs";
import { buildFa3Xml } from "@/lib/ksef/fa3";
import { createYInvoices, type InvoiceRecord } from "@/lib/ksef/yInvoices";
import { sha256Hex } from "@/lib/sha256";
import type { Invoice } from "@/lib/ksef/invoice";

/**
 * Z-11 (`docs-zrobione/zlecenia-fable-2026-11-15.md`): Praca na dwóch telefonach bez łączności, potem wymiana w obie strony.
 * Punkt 5 (dowolna kolejność i powtórzenia dostarczania dają ten sam `dump()`) sprawdza zestaw zbieżności
 * (`convergence.prop.test.ts`); tu przypadki nazwane w zleceniu.
 */

const entry = (over: Partial<JournalEntry> = {}): JournalEntry => ({ id: "w1", at: 1000, kind: "problem", topic: null, text: "cieknie", site: "Lipowa 5", checked: [], images: [], ...over });

/** Dwa telefony z tym samym stanem startowym; `sync` wymienia różnice w obie strony. */
function twoPhones(seed?: (y: ReturnType<typeof createYStudy>) => void) {
  const a = new Y.Doc(); a.clientID = 1;
  const b = new Y.Doc(); b.clientID = 2;
  const ya = createYStudy(a);
  const yb = createYStudy(b);
  if (seed) { seed(ya); Y.applyUpdate(b, Y.encodeStateAsUpdate(a)); }
  const sync = () => {
    const ab = Y.encodeStateAsUpdate(a, Y.encodeStateVector(b));
    const ba = Y.encodeStateAsUpdate(b, Y.encodeStateVector(a));
    Y.applyUpdate(b, ab);
    Y.applyUpdate(a, ba);
  };
  return { ya, yb, sync };
}

/** Odwołanie do zdjęcia ma kształt skrótu SHA-256 (`isImageRef`) — inne `cleanEntry` odrzuca. */
const ref = (c: string) => c.repeat(64);
const IMG_0 = ref("0"), IMG_A = ref("a"), IMG_B = ref("b");

const find = (y: ReturnType<typeof createYStudy>, id: string) => y.dump().journal.find((e) => e.id === id);

describe("Praca na dwóch telefonach (Z-11)", () => {
  it("1. oba telefony dodają zdjęcie do tego samego wpisu — po scaleniu są oba", () => {
    const { ya, yb, sync } = twoPhones((y) => y.addEntry(entry()));
    ya.updateEntry({ ...find(ya, "w1")!, images: [IMG_A] });
    yb.updateEntry({ ...find(yb, "w1")!, images: [IMG_B] });
    sync();
    expect([...find(ya, "w1")!.images].sort()).toEqual([IMG_A, IMG_B]);
    expect(find(yb, "w1")!.images).toEqual(find(ya, "w1")!.images);
  });

  it("B3: zamówienie na A i poprawka tego wpisu na B — zostaje i oznaczenie, i poprawka; „Cofnij” nie rusza cudzego", () => {
    const { ya, yb, sync } = twoPhones((y) => y.addEntry(entry()));
    ya.setOrderMarks([{ id: "w1", ordered: 5000 }]);
    yb.updateEntry({ ...find(yb, "w1")!, text: "cieknie złączka 16" });
    sync();
    for (const y of [ya, yb]) expect(find(y, "w1")).toMatchObject({ ordered: 5000, text: "cieknie złączka 16" });
    yb.setOrderMarks([{ id: "w1" }], 4000);
    expect(find(yb, "w1")!.ordered).toBe(5000);
    yb.setOrderMarks([{ id: "w1" }], 5000);
    expect(find(yb, "w1")!.ordered).toBeUndefined();
  });

  it("zamówienie na A, a na B dopisany w tym czasie materiał — na liście zostaje tylko dopisany", () => {
    const kolano = (qty: number) => [{ name: "Kolano 16", qty }];
    const { ya, yb, sync } = twoPhones((y) => y.addEntry({ ...entry(), siteId: "s1", fittings: kolano(4) }));
    ya.setOrderMarks([{ id: "w1", ordered: 5000, orderedMat: { at: 5000, fittings: kolano(4), pipes: [] } }]);
    yb.updateEntry({ ...find(yb, "w1")!, fittings: kolano(6) });
    sync();
    for (const y of [ya, yb]) expect(siteOrder(y.dump().journal, "s1").items).toEqual(kolano(2));
  });

  it("2a. równoległe odhaczenie dwóch różnych punktów listy — oba odhaczone", () => {
    const { ya, yb, sync } = twoPhones((y) => y.addEntry(entry()));
    ya.updateEntry({ ...find(ya, "w1")!, checked: ["p1"] });
    yb.updateEntry({ ...find(yb, "w1")!, checked: ["p2"] });
    sync();
    expect([...find(ya, "w1")!.checked].sort()).toEqual(["p1", "p2"]);
    expect([...find(yb, "w1")!.checked].sort()).toEqual(["p1", "p2"]);
  });

  it("2b. odhaczenie punktu na A i zmiana tekstu tego wpisu na B — zostają obie zmiany", () => {
    const { ya, yb, sync } = twoPhones((y) => y.addEntry(entry()));
    ya.updateEntry({ ...find(ya, "w1")!, checked: ["p1"] });
    yb.updateEntry({ ...find(yb, "w1")!, text: "cieknie złączka 16" });
    sync();
    for (const y of [ya, yb]) expect(find(y, "w1")).toMatchObject({ checked: ["p1"], text: "cieknie złączka 16" });
  });

  it("3. usunięcie wpisu na A i dodanie do niego zdjęcia na B — wpisu nie ma, nie wraca w połowie", () => {
    const { ya, yb, sync } = twoPhones((y) => y.addEntry(entry({ images: [IMG_0] })));
    ya.removeEntry("w1");
    yb.updateEntry({ ...find(yb, "w1")!, images: [IMG_0, IMG_B] });
    sync();
    // Zmiana wewnątrz usuniętej mapy wpisu ginie razem z nią (§2 specyfikacji zbieżności). Odwołanie `IMG_B`
    // zostaje tylko w `imageStore` urządzenia B — sprząta je odśmiecanie obrazów po karencji (Z-6).
    expect(find(ya, "w1")).toBeUndefined();
    expect(find(yb, "w1")).toBeUndefined();
    expect(ya.dump().journal).toEqual(yb.dump().journal);
  });
});

describe("Praca na dwóch telefonach — zlecenie i faktura (Z-11 pkt 4)", () => {
  const invoice = (): Invoice => ({
    number: "FV/A/2026/001", issueDate: "2026-11-11", saleDate: "2026-11-10",
    seller: { name: "Jan Kowalski", nip: "5260250274", address1: "ul. Lipowa 5" },
    buyer: { name: "Anna Nowak", nip: "", address1: "ul. Polna 2" },
    priceMode: "gross",
    lines: [{ name: "Wymiana baterii", unit: "szt.", qtyMilli: 1000, unitPrice: 12300, rate: 8 }],
  });

  it("zmiana statusu zlecenia na A i wystawienie faktury na B — zostaje jedno i drugie, na obu telefonach to samo", async () => {
    const a = new Y.Doc(); a.clientID = 1;
    const b = new Y.Doc(); b.clientID = 2;
    const ja = createYJobs(a), jb = createYJobs(b);
    const ia = createYInvoices(a), ib = createYInvoices(b);
    ja.setMeta("lipowa-5", { status: "quote", scope: "bateria" }, 1000);
    Y.applyUpdate(b, Y.encodeStateAsUpdate(a));

    // A: zlecenie zrobione; B (bez łączności): faktura do tego zlecenia.
    ja.setMeta("lipowa-5", { status: "done" }, 2000);
    const inv = invoice();
    const xml = buildFa3Xml(inv, 2000);
    const rec: InvoiceRecord = { id: "f1", number: inv.number, issuedAt: 2000, siteId: "lipowa-5", invoice: inv, xml, hash: await sha256Hex(xml), device: "A" };
    expect(ib.add(rec)).toBe(true);

    Y.applyUpdate(b, Y.encodeStateAsUpdate(a, Y.encodeStateVector(b)));
    Y.applyUpdate(a, Y.encodeStateAsUpdate(b, Y.encodeStateVector(a)));

    for (const [jobs, invoices] of [[ja, ia], [jb, ib]] as const) {
      expect(jobs.get("lipowa-5")?.status).toBe("done");
      expect(invoices.all().map((r) => r.number)).toEqual(["FV/A/2026/001"]);
    }
    expect(ja.dump()).toEqual(jb.dump());
    expect(ia.all()).toEqual(ib.all());
  });
});

// Przegląd 29.12, P4: „Cofnij” w wycenie oddaje ważność podpisu klienta.
const item = { id: "a", kind: "labor" as const, name: "Bruzda", qty: 1, unit: "", price: 100, order: 0 };
function signedJob() {
  const y = createYJobs(new Y.Doc());
  y.setMeta("s", { status: "quote" }, 1);
  y.saveItem("s", item);
  return { y, sig: { at: Date.now() } };
}
const valid = (y: ReturnType<typeof createYJobs>, sig: { at: number }) => signatureValidFor(y.get("s")!, sig);

it("cofnięte usunięcie pozycji zostawia podpis ważny", async () => {
  const { y, sig } = signedJob();
  await new Promise((r) => setTimeout(r, 5));
  const { result, undo } = y.undoable("s", () => y.removeItem("s", "a"));
  expect(valid(y, sig)).toBe(false);
  undo(() => y.saveItem("s", result!));
  expect(y.get("s")!.items).toHaveLength(1);
  expect(valid(y, sig)).toBe(true);
});

it("P2: cena zmieniona bez zasięgu przed podpisem na drugim telefonie unieważnia podpis po scaleniu", () => {
  const a = new Y.Doc(), b = new Y.Doc();
  const ya = createYJobs(a), yb = createYJobs(b);
  ya.setMeta("s", { status: "quote" }, 1);
  ya.saveItem("s", item);
  Y.applyUpdate(b, Y.encodeStateAsUpdate(a));
  yb.saveItem("s", { ...item, price: 900 });
  const sig = { at: Date.now() + 1000, quote: quotePrint(ya.get("s")!) };
  expect(signatureValidFor(ya.get("s")!, sig)).toBe(true);
  ya.setDoc("s", { number: "W/A/2026/001", sentAt: 5 });
  expect(signatureValidFor(ya.get("s")!, sig)).toBe(true);
  Y.applyUpdate(a, Y.encodeStateAsUpdate(b));
  expect(ya.get("s")!.items[0].price).toBe(900);
  expect(signatureValidFor(ya.get("s")!, sig)).toBe(false);
  expect(signatureValidFor(ya.get("s")!, { at: sig.at })).toBe(true); // podpis sprzed odcisku: po dacie, jak dotąd
});

it("późniejsza zmiana wyceny dalej unieważnia podpis", async () => {
  const { y, sig } = signedJob();
  await new Promise((r) => setTimeout(r, 5));
  const { result, undo } = y.undoable("s", () => y.removeItem("s", "a"));
  await new Promise((r) => setTimeout(r, 5));
  y.saveItem("s", { ...item, id: "b", price: 500 });
  undo(() => y.saveItem("s", result!));
  expect(valid(y, sig)).toBe(false);
});

describe("pierwsze odhaczenie domyślnych etapów na dwóch telefonach (B2)", () => {
  const defaults = siteStages(null);
  const card = (id: string) => ({ id, name: "Lipowa 5", address: "", investor: "", created: 1 });
  const tick = (y: ReturnType<typeof createYStudy>, i: number, done: number) => {
    expect(y.seedStages("s1", defaults)).toBe(true);
    y.setSiteList("s1", "stage", defaults.map((s, k) => (k === i ? { ...s, done } : s)), defaults);
  };

  it("zostają oba odhaczenia, w obu kolejnościach scalenia", () => {
    const base = new Y.Doc();
    createYStudy(base).saveSite(card("s1"));
    const docs = [new Y.Doc(), new Y.Doc()];
    for (const d of docs) Y.applyUpdate(d, Y.encodeStateAsUpdate(base));
    const [a, b] = docs.map((d) => createYStudy(d));
    tick(a, 0, 5000);
    tick(b, 1, 6000);
    const [ua, ub] = docs.map((d) => Y.encodeStateAsUpdate(d));
    Y.applyUpdate(docs[0], ub);
    Y.applyUpdate(docs[1], ua);
    for (const y of [a, b]) {
      expect(siteStages(y.dump().sites.s1).map((s) => s.done)).toEqual(defaults.map((_s, i) => (i === 0 ? 5000 : i === 1 ? 6000 : undefined)));
    }
    expect(a.dump()).toEqual(b.dump());
  });

  it("lista usunięta wcześniej nie udaje zapisanej: `false`, gdy pozycji nie da się dodać drugi raz", () => {
    const y = createYStudy(new Y.Doc());
    y.saveSite(card("s1"));
    tick(y, 0, 5000);
    y.setSiteList("s1", "stage", [], defaults);
    expect(y.seedStages("s1", defaults)).toBe(false);
  });
});
