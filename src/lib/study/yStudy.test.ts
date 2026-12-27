import { describe, it, expect } from "vitest";
import * as Y from "yjs";
import { cleanDump, createYStudy, dumpFromLegacy, journalRefsIn, type JournalEntry } from "./yStudy";
import { EXAM_KEEP } from "./exam";
import { signatureRefsIn } from "./journalRefs";
import { ENTRY_VERSIONS_MAX, versionKey } from "./entryVersions";
import { cutSite, restoreCut } from "./siteRemoval";
import type { SiteCard } from "./sites";
import { createYMeasure } from "./yMeasure";
import { createYPoints } from "./yPoints";

/** Dwa „telefony” i wymiana stanu w obie strony — jak po spotkaniu w sieci. */
function pair() {
  const docA = new Y.Doc();
  const docB = new Y.Doc();
  const sync = () => {
    Y.applyUpdate(docB, Y.encodeStateAsUpdate(docA, Y.encodeStateVector(docB)));
    Y.applyUpdate(docA, Y.encodeStateAsUpdate(docB, Y.encodeStateVector(docA)));
  };
  return { a: createYStudy(docA), b: createYStudy(docB), docA, docB, sync };
}

const entry = (id: string, at: number, over: Partial<JournalEntry> = {}): JournalEntry =>
  ({ id, at, kind: "note", topic: null, text: id, site: "", checked: [], images: [], ...over });

describe("Nauka w Yjs", () => {
  it("wpisy z dwóch telefonów scalają się bez strat, po kolei w czasie", () => {
    const { a, b, sync } = pair();
    a.addEntry(entry("z-a", 2000));
    b.addEntry(entry("z-b", 1000));
    sync();
    expect(a.get().journal.map((e) => e.id)).toEqual(["z-b", "z-a"]);
    expect(b.get().journal.map((e) => e.id)).toEqual(["z-b", "z-a"]);
  });

  it("rozwiązanie problemu przechodzi na drugi telefon; cleanEntry trzyma je tylko przy problemie", () => {
    const { a, b, sync } = pair();
    a.addEntry(entry("p", 1, { kind: "problem" }));
    sync();
    b.setResolved("p", 500);
    sync();
    expect(a.get().journal[0].resolved).toBe(500);
    a.setResolved("p", null);
    sync();
    expect(b.get().journal[0].resolved).toBeUndefined();
    expect(cleanDump({ journal: [entry("n", 1, { resolved: 3 })] }).journal[0].resolved).toBeUndefined();
  });

  it("opis rozwiązania jedzie na drugi telefon i przez kopię; nie-problem go nie ma", () => {
    const { a, b, sync } = pair();
    a.addEntry(entry("p", 1, { kind: "problem" }));
    sync();
    b.setSolution("p", "  Nowa złączka  ");
    sync();
    expect(a.get().journal[0].solution).toBe("Nowa złączka");
    a.setSolution("p", "");
    sync();
    expect(b.get().journal[0].solution).toBeUndefined();
    expect(cleanDump({ journal: [entry("p", 1, { kind: "problem", solution: " Dokręcone " })] }).journal[0].solution).toBe("Dokręcone");
    expect(cleanDump({ journal: [entry("n", 1, { solution: "x" })] }).journal[0].solution).toBeUndefined();
  });

  it("usunięcie na jednym telefonie i Cofnij nie gubią wpisów z drugiego", () => {
    const { a, b, sync } = pair();
    a.addEntry(entry("x", 1));
    sync();
    const removed = b.removeEntry("x")!;
    a.addEntry(entry("y", 2));
    sync();
    expect(a.get().journal.map((e) => e.id)).toEqual(["y"]);
    b.restoreEntry(removed);
    sync();
    expect(a.get().journal.map((e) => e.id)).toEqual(["x", "y"]);
  });

  it("rundy sumują się między urządzeniami, najlepszy wynik to maksimum", () => {
    const { a, b, sync } = pair();
    a.recordRound("dev-a", 60, "2026-10-13", [], []);
    b.recordRound("dev-b", 90, "2026-10-14", [], []);
    b.recordRound("dev-b", 70, "2026-10-14", [], []);
    sync();
    expect(a.get()).toMatchObject({ rounds: 3, bestPercent: 90, lastDay: "2026-10-14", streak: 2 });
  });

  it("problem z tematu z „Umiem” cofa go do „W trakcie”; tablica i listy per klucz", () => {
    const { a, b, sync } = pair();
    a.setColumn("spadki", "done");
    a.setColumn("otulina", "done");
    sync();
    b.addEntry(entry("p", 1, { kind: "problem", topic: "spadki" }));
    a.setChecked("dok-1", true);
    b.setChecked("dok-2", true);
    b.recordRound("dev-b", 50, "2026-10-14", ["otulina"], [{ id: "q1", ok: false }]);
    sync();
    expect(a.get().board).toEqual({ spadki: "doing", otulina: "doing" });
    expect(a.get().checked).toEqual({ "dok-1": true, "dok-2": true });
    expect(a.get().missed).toEqual({ q1: true });
    a.setColumn("spadki", "todo");
    a.clearChecked();
    expect(a.get().board).toEqual({ otulina: "doing" });
    expect(a.get().checked).toEqual({});
  });

  it("seria liczy się z dni: przerwa ją przerywa", () => {
    const { a } = pair();
    for (const d of ["2026-10-01", "2026-10-03", "2026-10-04", "2026-10-05"]) a.recordRound("dev", 100, d, [], []);
    expect(a.get()).toMatchObject({ lastDay: "2026-10-05", streak: 3 });
  });

  it("migracja dawnego zapisu: seria → dni, rundy → urządzenie; drugi raz nic nie zmienia", () => {
    const { a, b, sync } = pair();
    b.addEntry(entry("z-drugiego", 3));
    b.setSite("Inna budowa");
    sync();
    const legacy = { journal: [entry("stary", 1), "śmieć"], rounds: 4, bestPercent: 85, streak: 3, lastDay: "2026-10-12", site: "Leśna 4", board: { spadki: "done" } };
    const dump = dumpFromLegacy(legacy, "dev-a");
    expect(dump.days.sort()).toEqual(["2026-10-10", "2026-10-11", "2026-10-12"]);
    a.mergeIn(dump, "dev-a");
    expect(a.isMerged("dev-a")).toBe(true);
    const once = a.get();
    expect(once).toMatchObject({ rounds: 4, bestPercent: 85, streak: 3, lastDay: "2026-10-12", site: "Inna budowa", board: { spadki: "done" } });
    expect(once.journal.map((e) => e.id)).toEqual(["stary", "z-drugiego"]);
    a.mergeIn(dump, "dev-a");
    expect(a.get()).toBe(once);
  });

  it("migracja dawnego zapisu zachowuje zdjęcia wpisów — są widoczne dla odśmiecania (T4)", () => {
    const { a, docA } = pair();
    const photo = "c".repeat(64);
    const legacy = { journal: [entry("ze-zdjeciem", 1, { images: [photo] })], streak: 0 };
    a.mergeIn(dumpFromLegacy(legacy, "dev-a"), "dev-a");
    expect(a.get().journal[0].images).toEqual([photo]);
    expect(journalRefsIn(docA)).toContain(photo);
  });

  it("replaceAll zastępuje wszystko, a zdjęcia wpisów są widoczne dla odśmiecania", () => {
    const { a, docA } = pair();
    a.addEntry(entry("stary", 1, { images: ["a".repeat(64)] }));
    a.replaceAll(cleanDump({ journal: [entry("nowy", 2, { images: ["b".repeat(64)] })], days: ["2026-10-14"], rounds: { d: { rounds: 2, best: 50 } } }));
    expect(a.get()).toMatchObject({ rounds: 2, bestPercent: 50, streak: 1 });
    expect(a.get().journal.map((e) => e.id)).toEqual(["nowy"]);
    expect([...journalRefsIn(docA)]).toEqual(["b".repeat(64)]);
  });

  it("cleanDump odrzuca śmieci zamiast wywracać widok", () => {
    expect(cleanDump("śmieci")).toEqual({ version: 2, board: {}, checked: {}, missed: {}, journal: [], days: [], rounds: {}, exams: {}, site: "", sites: {}, review: {}, boss: null, group: null, custom: {} });
    const d = cleanDump({ board: { a: "done", b: "todo", c: "x" }, checked: { k: true, l: 1 }, days: ["2026-10-01", "wczoraj"], rounds: { x: { rounds: -1 }, y: { rounds: 2.7, best: 140 } }, journal: [entry("ok", 1), entry("pusty", 2, { text: " " })] });
    expect(d).toMatchObject({ board: { a: "done" }, checked: { k: true }, days: ["2026-10-01"], rounds: { y: { rounds: 2, best: null } } });
    expect(d.journal.map((e) => e.id)).toEqual(["ok"]);
  });
});

describe("karty budów w Yjs", () => {
  it("ta sama nowa budowa z dwóch telefonów to jedna karta; zmiana nazwy przechodzi na drugi", () => {
    const { a, b, sync } = pair();
    const card = (name: string, created: number) => ({ id: "n-1", name, address: "", investor: "", created });
    a.addEntry(entry("z-a", 1, { site: "Lipowa 5", siteId: "n-1" }), card("Lipowa 5", 1));
    b.addEntry(entry("z-b", 2, { site: "Lipowa 5", siteId: "n-1" }), card("Lipowa 5", 2));
    sync();
    expect(Object.keys(a.get().sites)).toEqual(["n-1"]);
    b.saveSite({ ...b.get().sites["n-1"], name: "Dom Nowaków", address: "ul. Lipowa 5" });
    sync();
    expect(a.get().sites["n-1"]).toMatchObject({ name: "Dom Nowaków", address: "ul. Lipowa 5" });
    expect(a.get().journal.map((e) => e.siteId)).toEqual(["n-1", "n-1"]);
  });

  it("dwa telefony zmieniają różne pola tej samej karty: obie zmiany zostają (krok 2 planu Etap 6)", () => {
    const { a, b, sync } = pair();
    a.saveSite({ id: "n-3", name: "Dom", address: "", investor: "", created: 1 });
    sync();
    a.saveSite({ ...a.get().sites["n-3"], investor: "Kowalski" });
    b.saveSite({ ...b.get().sites["n-3"], address: "ul. Polna 2" });
    sync();
    expect(a.get().sites["n-3"]).toMatchObject({ investor: "Kowalski", address: "ul. Polna 2" });
    expect(b.get().sites["n-3"]).toMatchObject({ investor: "Kowalski", address: "ul. Polna 2" });
  });

  it("dwa telefony odhaczają różne punkty tego samego wpisu: oba odhaczenia zostają (krok 3 planu Etap 6)", () => {
    const { a, b, sync } = pair();
    a.addEntry(entry("odh-1", 1, { checked: ["p-1"] }));
    sync();
    a.updateEntry({ ...a.get().journal.find((e) => e.id === "odh-1")!, checked: ["p-1", "p-2"] });
    b.updateEntry({ ...b.get().journal.find((e) => e.id === "odh-1")!, checked: ["p-1", "p-3"] });
    sync();
    expect([...a.get().journal.find((e) => e.id === "odh-1")!.checked].sort()).toEqual(["p-1", "p-2", "p-3"]);
    expect([...b.get().journal.find((e) => e.id === "odh-1")!.checked].sort()).toEqual(["p-1", "p-2", "p-3"]);
  });

  it("odhaczenia zapisane jako tablica (stary zapis) czytają się i zamieniają na mapę przy zmianie", () => {
    const { a, docA } = pair();
    docA.transact(() => {
      const m = new Y.Map<unknown>();
      docA.getMap<unknown>("studyJournal").set("stary-1", m);
      m.set("id", "stary-1"); m.set("at", 1); m.set("kind", "ok"); m.set("topic", null); m.set("text", "x");
      m.set("site", ""); m.set("checked", ["p-9"]); m.set("images", []);
    });
    expect(a.get().journal.find((e) => e.id === "stary-1")!.checked).toEqual(["p-9"]);
    a.updateEntry({ ...a.get().journal.find((e) => e.id === "stary-1")!, checked: ["p-9", "p-10"] });
    expect(docA.getMap<unknown>("studyJournal").get("stary-1")).toBeInstanceOf(Y.Map);
    expect([...a.get().journal.find((e) => e.id === "stary-1")!.checked].sort()).toEqual(["p-10", "p-9"]);
  });

  it("zdjęcia dodane na dwóch telefonach we wpisie zostają obie, w zachowanej kolejności (wersja 2)", () => {
    const { a, b, sync } = pair();
    const r = (c: string) => c.repeat(64);
    a.addEntry(entry("zd-1", 1, { images: [r("a")] }));
    sync();
    const base = a.get().journal.find((e) => e.id === "zd-1")!;
    a.updateEntry({ ...base, images: [r("a"), r("b")] });
    b.updateEntry({ ...base, images: [r("c"), r("a")] });
    sync();
    const imgs = a.get().journal.find((e) => e.id === "zd-1")!.images;
    expect(imgs).toEqual(expect.arrayContaining([r("a"), r("b"), r("c")]));
    expect(imgs).toHaveLength(3);
    expect(b.get().journal.find((e) => e.id === "zd-1")!.images).toEqual(imgs);
  });

  it("zdjęcia zapisane starą tablicą czytają się i zamieniają na Y.Array przy zmianie (migracja leniwa)", () => {
    const { a, docA } = pair();
    const r = (c: string) => c.repeat(64);
    docA.transact(() => {
      const m = new Y.Map<unknown>();
      docA.getMap<unknown>("studyJournal").set("zd-old", m);
      m.set("id", "zd-old"); m.set("at", 1); m.set("kind", "ok"); m.set("topic", null); m.set("text", "x");
      m.set("site", ""); m.set("checked", []); m.set("images", [r("a")]);
    });
    expect(a.get().journal.find((e) => e.id === "zd-old")!.images).toEqual([r("a")]);
    a.updateEntry({ ...a.get().journal.find((e) => e.id === "zd-old")!, images: [r("a"), r("b")] });
    expect(docA.getMap<unknown>("studyJournal").get("zd-old")).toBeInstanceOf(Y.Map);
    expect(a.get().journal.find((e) => e.id === "zd-old")!.images).toEqual([r("a"), r("b")]);
  });

  it("usunięcie i zmiana kolejności zdjęć wpisu trzymają się nowej listy", () => {
    const { a, docA } = pair();
    const r = (c: string) => c.repeat(64);
    a.addEntry(entry("zd-2", 1, { images: [r("a"), r("b"), r("c")] }));
    a.updateEntry({ ...a.get().journal.find((e) => e.id === "zd-2")!, images: [r("c"), r("a")] });
    expect(a.get().journal.find((e) => e.id === "zd-2")!.images).toEqual([r("c"), r("a")]);
    expect(docA.getMap<unknown>("studyJournal").get("zd-2")).toBeInstanceOf(Y.Map);
  });

  it("karta zapisana starym sposobem (zwykły obiekt w mapie) nadal się czyta i przechodzi na mapę przy zapisie", () => {
    const { a, docA, sync } = pair();
    docA.getMap<unknown>("studySites").set("n-4", { id: "n-4", name: "Stara", address: "", investor: "", created: 1 });
    expect(a.get().sites["n-4"]).toMatchObject({ name: "Stara" });
    a.saveSite({ ...a.get().sites["n-4"], name: "Nowa" });
    expect(docA.getMap("studySites").get("n-4")).toBeInstanceOf(Y.Map);
    sync();
    expect(a.get().sites["n-4"]).toMatchObject({ name: "Nowa" });
  });

  it("kopia: karty w zrzucie, śmieci odpadają, replaceAll i mergeIn je przenoszą", () => {
    const d = cleanDump({ sites: { ok: { id: "ok", name: " Polna ", created: 3 }, zly: { id: "inny", name: "x" }, pusty: { id: "pusty", name: "  " } } });
    expect(d.sites).toEqual({ ok: { id: "ok", name: "Polna", address: "", investor: "", created: 3 } });
    const { a, b } = pair();
    a.replaceAll(d);
    expect(a.dump().sites.ok.name).toBe("Polna");
    b.saveSite({ id: "ok", name: "Moja", address: "", investor: "", created: 1 });
    b.mergeIn(d);
    expect(b.get().sites.ok.name).toBe("Moja");
  });

  it("runda ustawia terminy powtórek; dwa telefony scalają różne pytania, kopia je przenosi", () => {
    const { a, b, sync } = pair();
    a.recordRound("tel-a", 50, "2026-10-15", [], [{ id: "q1", ok: true }, { id: "q2", ok: false }]);
    b.recordRound("tel-b", 100, "2026-10-15", [], [{ id: "q3", ok: true }]);
    sync();
    const r = b.get().review;
    expect(Object.keys(r).sort()).toEqual(["q1", "q2", "q3"]);
    expect(r.q1).toMatchObject({ reps: 1, due: "2026-10-18" });
    expect(r.q2).toMatchObject({ reps: 0, lapses: 1, due: "2026-10-16" });
    const dump = a.dump();
    const { a: c } = pair();
    c.replaceAll(dump);
    expect(c.get().review.q2.lapses).toBe(1);
    // Scalanie starszej karty nie cofa nowszej.
    a.recordRound("tel-a", 100, "2026-10-16", [], [{ id: "q2", ok: true }]);
    a.mergeIn({ ...dump, review: { q2: { ...dump.review.q2 } } });
    expect(a.get().review.q2.last).toBe("2026-10-16");
  });

  it("szef: zapis przechodzi na drugi telefon i do kopii, zły numer odpada", () => {
    const { a, b, sync } = pair();
    a.setBoss({ name: "Jan", phone: "48600100200" });
    sync();
    expect(b.get().boss).toEqual({ name: "Jan", phone: "48600100200" });
    const { a: c } = pair();
    c.replaceAll(a.dump());
    expect(c.get().boss?.name).toBe("Jan");
    expect(cleanDump({ boss: { name: "X", phone: "12" } }).boss).toBeNull();
    a.setGroup({ name: "Brygada", link: "https://chat.whatsapp.com/AbCdEf1234567890xyZ" });
    a.setBoss(null);
    sync();
    expect(b.get().boss).toBeNull();
    expect(b.get().group?.name).toBe("Brygada");
  });
});

describe("własne wpisy Nauki w Yjs (N5)", () => {
  const item = (id: string, text = "t") => ({ kind: "item" as const, id, topic: "system", text });

  it("własny punkt synchronizuje się na drugi telefon i wraca w kopii", () => {
    const { a, b, sync } = pair();
    a.addCustom(item("c-1", "z A"));
    sync();
    expect(b.get().custom).toEqual([item("c-1", "z A")]);
    expect(b.dump().custom).toEqual({ "c-1": item("c-1", "z A") });
  });

  it("usunięcie z jednego telefonu znika na drugim, bez ponownego pojawienia się", () => {
    const { a, b, sync } = pair();
    a.addCustom(item("c-2"));
    sync();
    a.removeCustom("c-2");
    sync();
    expect(b.get().custom).toEqual([]);
  });

  it("usunięcie zabiera powtórkę, błąd i odhaczenie wpisu", () => {
    const { a } = pair();
    a.addCustom({ kind: "question", id: "c-q", topic: "system", question: "?", correct: "a", wrong: ["b", "c", "d"], explanation: "" });
    a.recordRound("telefon", 0, "2026-10-16", [], [{ id: "c-q", ok: false }]);
    a.setChecked("c-q", true);
    a.removeCustom("c-q");
    expect(a.get().review["c-q"]).toBeUndefined();
    expect(a.get().missed["c-q"]).toBeUndefined();
    expect(a.get().checked["c-q"]).toBeUndefined();
  });

  it("przywrócenie kopii zastępuje, a scalanie nie nadpisuje własnego wpisu o tym samym id", () => {
    const { a } = pair();
    a.addCustom(item("c-3", "moje"));
    a.mergeIn(cleanDump({ custom: { "c-3": item("c-3", "obcy") , "c-4": item("c-4") } }));
    expect(a.get().custom.map((e) => e.id).sort()).toEqual(["c-3", "c-4"]);
    expect(a.get().custom.find((e) => e.id === "c-3")).toEqual(item("c-3", "moje"));
    a.replaceAll(cleanDump({ custom: { "c-5": item("c-5") } }));
    expect(a.get().custom.map((e) => e.id)).toEqual(["c-5"]);
  });
});

describe("listy karty budowy — osobne pozycje w dokumencie", () => {
  const card = (over: Partial<import("./sites").SiteCard> = {}): import("./sites").SiteCard =>
    ({ id: "k1", name: "Lipowa 5", address: "", investor: "", created: 1, ...over });
  const stages = [{ id: "woda", name: "Rozprowadzenie wody" }, { id: "proba", name: "Próba szczelności" }, { id: "odbior", name: "Odbiór" }];

  it("dwa telefony: odhaczenie etapu na jednym i usunięcie innego na drugim — oba zostają", () => {
    const { a, b, sync } = pair();
    a.saveSite(card());
    a.setSiteList("k1", "stage", stages, []);
    sync();
    const base = b.get().sites.k1.stages!;
    a.setSiteList("k1", "stage", base.map((s) => (s.id === "proba" ? { ...s, done: 500 } : s)), base);
    b.setSiteList("k1", "stage", base.filter((s) => s.id !== "odbior"), base);
    sync();
    for (const side of [a, b]) {
      expect(side.get().sites.k1.stages).toEqual([{ id: "woda", name: "Rozprowadzenie wody" }, { id: "proba", name: "Próba szczelności", done: 500 }]);
    }
  });

  it("braki: dopisanie na jednym i zmiana statusu innego na drugim — oba zostają, kolejność po dopisaniu", () => {
    const { a, b, sync } = pair();
    a.saveSite(card());
    const klej = { id: "s1", text: "Klej", qty: "", status: "missing" as const, at: 1 };
    a.setSiteList("k1", "short", [klej], []);
    sync();
    const base = b.get().sites.k1.shortages!;
    a.setSiteList("k1", "short", [...base, { id: "s2", text: "Rura", qty: "50 m", status: "missing" as const, at: 2 }], base);
    b.setSiteList("k1", "short", [{ ...klej, status: "ordered" as const, changed: 3 }], base);
    sync();
    expect(a.get().sites.k1.shortages!.map((s) => `${s.text}:${s.status}`)).toEqual(["Klej:ordered", "Rura:missing"]);
    expect(b.get().sites.k1.shortages).toEqual(a.get().sites.k1.shortages);
  });

  it("zapis bez zmian w bazie nie wskrzesza pozycji usuniętej na drugim telefonie", () => {
    const { a, b, sync } = pair();
    a.saveSite(card());
    a.setSiteList("k1", "stage", stages, []);
    sync();
    const base = a.get().sites.k1.stages!;
    b.setSiteList("k1", "stage", base.filter((s) => s.id !== "woda"), base);
    sync();
    // A nie widział jeszcze usunięcia w swojej bazie — odhacza „Odbiór” na starej liście.
    a.setSiteList("k1", "stage", base.map((s) => (s.id === "odbior" ? { ...s, done: 9 } : s)), base);
    sync();
    expect(a.get().sites.k1.stages!.map((s) => s.id)).toEqual(["proba", "odbior"]);
  });

  it("dawne pola karty: czytane bez zmian, przy pierwszym zapisie przechodzą do mapy, a karta je traci", () => {
    const { a, docA } = pair();
    a.saveSite(card());
    // Karta zapisana przez starszą wersję aplikacji — listy w polach karty.
    docA.getMap("studySites").set("k1", card({ stages: [{ id: "woda", name: "Woda", done: 4 }], shortages: [{ id: "s1", text: "Klej", qty: "", status: "missing", at: 1 }] }));
    expect(a.get().sites.k1.stages).toEqual([{ id: "woda", name: "Woda", done: 4 }]);
    a.setSiteList("k1", "short", [], a.get().sites.k1.shortages!);
    expect(a.get().sites.k1.shortages).toEqual([]);
    expect(a.get().sites.k1.stages).toEqual([{ id: "woda", name: "Woda", done: 4 }]);
    expect(docA.getMap("studySites").get("k1")).not.toHaveProperty("stages");
    expect(docA.getMap("studySites").get("k1")).not.toHaveProperty("shortages");
  });

  it("zapis karty (nazwa, adres) nie rusza list; kopia zapasowa: listy w kartach i z powrotem do mapy", () => {
    const { a } = pair();
    a.saveSite(card());
    a.setSiteList("k1", "stage", stages, []);
    a.setSiteList("k1", "order", [{ at: 5, items: [{ name: "Kolano 16", qty: 2 }] }], []);
    const projected = a.get().sites.k1;
    a.saveSite({ ...projected, address: "ul. Lipowa 5" });
    expect(a.get().sites.k1.stages).toHaveLength(3);
    const dump = a.dump();
    expect(dump.sites.k1.orders).toEqual([{ at: 5, items: [{ name: "Kolano 16", qty: 2 }] }]);
    const { b } = pair();
    b.replaceAll(dump);
    expect(b.get().sites.k1.stages!.map((s) => s.id)).toEqual(["woda", "proba", "odbior"]);
    expect(b.get().sites.k1.address).toBe("ul. Lipowa 5");
    expect(b.get().sites.k1.orders).toHaveLength(1);
  });

  it("usunięte wszystkie etapy zostają pustą listą, nie wracają domyślne", () => {
    const { a } = pair();
    a.saveSite(card());
    a.setSiteList("k1", "stage", stages, []);
    a.setSiteList("k1", "stage", [], a.get().sites.k1.stages!);
    expect(a.get().sites.k1.stages).toEqual([]);
  });
});

describe("dokumenty budowy w dokumencie", () => {
  const H = (c: string) => c.repeat(64);
  it("odniesienia: dokumenty chronione przed sprzątaniem; duży PDF nie jedzie do innego urządzenia", () => {
    const doc = new Y.Doc();
    const s = createYStudy(doc);
    s.saveSite({ id: "a", name: "Lipowa", address: "", investor: "", created: 1 });
    s.setSiteList("a", "docs", [
      { id: H("1"), name: "rzut.jpg", size: 5 * 1024 * 1024, type: "image/jpeg", at: 1 },
      { id: H("2"), name: "maly.pdf", size: 1000, type: "application/pdf", at: 2 },
      { id: H("3"), name: "duzy.pdf", size: 5 * 1024 * 1024, type: "application/pdf", at: 3 },
    ], []);
    expect([...journalRefsIn(doc)].sort()).toEqual([H("1"), H("2"), H("3")]);
    expect([...journalRefsIn(doc, true)].sort()).toEqual([H("1"), H("2")]);
    expect(s.get().sites.a.docs?.map((d) => d.name)).toEqual(["rzut.jpg", "maly.pdf", "duzy.pdf"]);
  });
});

describe("Nauka — wpis jako mapa pól (D5)", () => {
  it("edycja różnych pól tego samego wpisu na dwóch telefonach scala się bez strat", () => {
    const { a, b, sync } = pair();
    a.addEntry(entry("w", 1, { kind: "problem", topic: "t1", text: "stary tekst" }));
    sync();
    // Telefon A zmienia tekst, telefon B rozwiązuje problem — równocześnie, bez synchronizacji.
    a.updateEntry({ ...a.get().journal.find((e) => e.id === "w")!, text: "nowy tekst" });
    b.setResolved("w", 555);
    sync();
    for (const s of [a, b]) {
      const w = s.get().journal.find((e) => e.id === "w")!;
      expect(w.text).toBe("nowy tekst");
      expect(w.resolved).toBe(555);
    }
  });

  it("usunięte pole znika z wpisu (np. cofnięte rozwiązanie)", () => {
    const { a, b, sync } = pair();
    a.addEntry(entry("p", 1, { kind: "problem", resolved: 7 }));
    sync();
    a.setResolved("p", null);
    sync();
    expect(b.get().journal.find((e) => e.id === "p")!.resolved).toBeUndefined();
  });

  it("starszy zapis (zwykły obiekt w dokumencie) czyta się i przy edycji zamienia na mapę pól", () => {
    const doc = new Y.Doc();
    doc.getMap("studyJournal").set("old", entry("old", 1, { text: "sprzed D5" }));
    const s = createYStudy(doc);
    expect(s.get().journal.find((e) => e.id === "old")?.text).toBe("sprzed D5");
    s.updateEntry({ ...s.get().journal.find((e) => e.id === "old")!, text: "po edycji" });
    expect(doc.getMap("studyJournal").get("old")).toBeInstanceOf(Y.Map);
    expect(s.get().journal.find((e) => e.id === "old")?.text).toBe("po edycji");
  });

  it("kopia zapasowa nadal zawiera wpis jako zwykły obiekt (format bez zmian)", () => {
    const { a } = pair();
    a.addEntry(entry("k", 1, { checked: ["c1"] }));
    const d = a.dump();
    expect(d.journal.find((e) => e.id === "k")).toMatchObject({ id: "k", checked: ["c1"] });
  });
});

describe("zapis wpisu a pola z nowszej wersji", () => {
  it("pole nieznane tej wersji zostaje przy zapisie wpisu bez niego", () => {
    const doc = new Y.Doc();
    const study = createYStudy(doc);
    const entry = { id: "w1", at: 1_700_000_000_000, kind: "ok", topic: null, text: "Montaż", site: "Lipowa 9", checked: [], images: [] } as unknown as JournalEntry;
    study.addEntry(entry);
    (doc.getMap("studyJournal").get("w1") as Y.Map<unknown>).set("przyszlePole", 42);
    study.updateEntry({ ...entry, text: "Montaż poprawiony" });
    const map = doc.getMap("studyJournal").get("w1") as Y.Map<unknown>;
    expect(map.get("przyszlePole")).toBe(42);
    expect(map.get("text")).toBe("Montaż poprawiony");
  });

  it("znane pole usunięte z wpisu nadal znika", () => {
    const doc = new Y.Doc();
    const study = createYStudy(doc);
    const entry = { id: "w2", at: 1_700_000_000_000, kind: "ok", topic: null, text: "A", site: "X", checked: [], images: [], solution: "naprawione" } as unknown as JournalEntry;
    study.addEntry(entry);
    const { solution: _s, ...without } = entry as JournalEntry & { solution?: string };
    study.updateEntry(without as JournalEntry);
    expect((doc.getMap("studyJournal").get("w2") as Y.Map<unknown>).has("solution")).toBe(false);
  });
});
const examAt = (id: string, at: number) => ({ id, at, correct: 10, total: 20, seconds: 900, byTopic: { pion: [10, 20] as [number, number] } });

// Egzamin próbny (P-3) w Yjs: osobne wyniki, bez wpływu na powtórki i tablicę.
describe("egzamin w Yjs", () => {
  it("zapis wyniku nie rusza powtórek ani tablicy, a w dokumencie zostają ostatnie wyniki", () => {
    const doc = new Y.Doc();
    const study = createYStudy(doc);
    for (let i = 0; i < EXAM_KEEP + 3; i++) study.recordExam(examAt(`dev-${i}`, i));
    const dump = study.dump();
    expect(Object.keys(dump.exams ?? {})).toHaveLength(EXAM_KEEP);
    expect(study.get().exams?.[0].at).toBe(3);
    expect(study.get().rounds).toBe(0);
    expect(Object.keys(study.get().board)).toHaveLength(0);
  });
});

describe("transakcje zapisu (siatka przed podziałem H0.2)", () => {
  /** Liczy transakcje dokumentu i zapamiętuje ich originy w trakcie `run`. */
  function transactions(doc: Y.Doc, run: () => void) {
    const origins: unknown[] = [];
    const on = (tr: Y.Transaction) => { if (tr.changed.size > 0) origins.push(tr.origin); };
    doc.on("afterTransaction", on);
    run();
    doc.off("afterTransaction", on);
    return origins;
  }
  const entry = (id: string, over: Partial<JournalEntry> = {}): JournalEntry => ({
    id, at: 1000, kind: "problem", topic: null, text: "przeciek", site: "Lipowa 5", siteId: "s1", checked: [], images: [], ...over,
  });
  const card = { id: "s1", name: "Lipowa 5", address: "", investor: "", created: 1000 };

  it("wpis z nową budową, edycja, usunięcie własnego pytania, zastąpienie i scalenie: po jednej transakcji", () => {
    const doc = new Y.Doc();
    const s = createYStudy(doc);
    expect(transactions(doc, () => s.addEntry(entry("e1"), card))).toEqual(["study"]);
    expect(transactions(doc, () => s.updateEntry(entry("e1", { text: "przeciek pod zlewem" })))).toEqual(["study"]);
    s.addCustom({ kind: "item", id: "c-1", topic: "spadki", text: "Spadek 2%" });
    expect(transactions(doc, () => s.removeCustom("c-1"))).toEqual(["study"]);
    const dump = s.dump();
    expect(transactions(doc, () => s.replaceAll(dump))).toHaveLength(1);
    const other = new Y.Doc();
    const t = createYStudy(other);
    expect(transactions(other, () => t.mergeIn(dump, "m1"))).toEqual(["study-migration"]);
  });
});

describe("podpis klienta w karcie budowy (P2.4)", () => {
  const IMG = "a".repeat(64);
  const sig = { image: IMG, name: "Jan Kowalski", at: new Date(2026, 10, 1, 15).getTime() };
  it("podpis przechodzi na drugi telefon i jest w kluczach do sprzątania, kopii i synchronizacji", () => {
    const docA = new Y.Doc(), docB = new Y.Doc();
    const a = createYStudy(docA), b = createYStudy(docB);
    a.saveSite({ id: "b-1", name: "Lipowa 5", address: "", investor: "Jan Kowalski", created: 1, signature: sig });
    Y.applyUpdate(docB, Y.encodeStateAsUpdate(docA));
    expect(b.get().sites["b-1"].signature).toEqual(sig);
    expect(signatureRefsIn(docB)).toEqual(new Set([IMG]));
    expect(journalRefsIn(docB)).toContain(IMG);
    expect(journalRefsIn(docB, true)).toContain(IMG);
    // Usunięcie podpisu zwalnia klucz — bajty zbierze `collectGarbage`.
    const { signature: _s, ...without } = a.get().sites["b-1"];
    a.saveSite(without);
    expect(signatureRefsIn(docA).size).toBe(0);
  });

  it("D4, D5: zdjęcia dodane na dwóch telefonach zostają wszystkie, także ponad limit wpisu i po następnym zapisie", () => {
    const ref = (c: string) => c.repeat(64);
    const docA = new Y.Doc(), docB = new Y.Doc();
    const a = createYStudy(docA), b = createYStudy(docB);
    const base = { id: "p", at: 1, kind: "problem" as const, topic: null, text: "cieknie", site: "S", checked: [], images: [ref("1"), ref("2"), ref("3")] };
    a.addEntry(base);
    Y.applyUpdate(docB, Y.encodeStateAsUpdate(docA));
    a.updateEntry({ ...base, images: [...base.images, ref("4"), ref("5")] });
    a.setFault("p", { after: [ref("a")] });
    b.updateEntry({ ...base, images: [...base.images, ref("6"), ref("7")] });
    b.setFault("p", { after: [ref("b")] });
    Y.applyUpdate(docB, Y.encodeStateAsUpdate(docA));
    Y.applyUpdate(docA, Y.encodeStateAsUpdate(docB));
    a.setFault("p", { owner: "Marek" });
    const out = a.get().journal[0];
    expect([...out.images].sort()).toEqual(["1", "2", "3", "4", "5", "6", "7"].map(ref));
    expect([...(out.after ?? [])].sort()).toEqual([ref("a"), ref("b")]);
  });

  it("D6: podpis robót dodatkowych i protokołu próby też jest na liście podpisów", () => {
    const doc = new Y.Doc();
    const OTHER = "b".repeat(64);
    doc.getMap("studyJournal").set("w", { id: "w", workSignature: IMG, testSignature: OTHER });
    expect(signatureRefsIn(doc)).toEqual(new Set([IMG, OTHER]));
    expect(journalRefsIn(doc)).toEqual(new Set([IMG, OTHER]));
  });

});

describe("autor wpisu (H5.1)", () => {
  it("autor jedzie z wpisem na drugi telefon i zostaje po poprawce treści", () => {
    const { a, b, sync } = pair();
    a.addEntry(entry("m", 1, { by: "Marek" }));
    sync();
    expect(b.get().journal.find((e) => e.id === "m")?.by).toBe("Marek");
    a.updateEntry({ ...entry("m", 1, { text: "poprawione" }), by: "Marek" });
    sync();
    expect(b.get().journal.find((e) => e.id === "m")).toMatchObject({ text: "poprawione", by: "Marek" });
  });
});

describe("wpis dziennika: listy i słowniki przy równoległych zmianach (W11)", () => {
  const r = (c: string) => c.repeat(64);
  const rec = (c: string) => ({ hash: r(c), name: `nagranie-${c}.m4a`, size: 100, type: "audio/mp4" });
  const dim = (text: string) => [{ from: [0.1, 0.1] as [number, number], to: [0.5, 0.5] as [number, number], text }];

  it("nagrania i rury dodane na dwóch telefonach zostają obie", () => {
    const { a, b, sync } = pair();
    a.addEntry(entry("w11-1", 1, { images: [r("a")] }));
    sync();
    const base = a.get().journal.find((e) => e.id === "w11-1")!;
    a.updateEntry({ ...base, recordings: [rec("1")], pipes: [{ name: "Rura PEX 16×2", cm: 250 }] });
    b.updateEntry({ ...b.get().journal.find((e) => e.id === "w11-1")!, recordings: [rec("2")], pipes: [{ name: "Rura PP 32", cm: 100 }] });
    sync();
    for (const side of [a, b]) {
      const e = side.get().journal.find((x) => x.id === "w11-1")!;
      expect((e.recordings ?? []).map((x) => x.hash).sort()).toEqual([r("1"), r("2")]);
      expect((e.pipes ?? []).map((x) => x.name).sort()).toEqual(["Rura PEX 16×2", "Rura PP 32"]);
    }
  });

  it("podpisy i wymiary różnych zdjęć tego samego wpisu z dwóch telefonów zostają oba", () => {
    const { a, b, sync } = pair();
    a.addEntry(entry("w11-2", 1, { images: [r("a"), r("b")] }));
    sync();
    a.updateEntry({ ...a.get().journal.find((e) => e.id === "w11-2")!, captions: { [r("a")]: "pion" }, dimensions: { [r("a")]: dim("35 cm") } });
    b.updateEntry({ ...b.get().journal.find((e) => e.id === "w11-2")!, captions: { [r("b")]: "kratka" }, dimensions: { [r("b")]: dim("120 cm") } });
    sync();
    for (const side of [a, b]) {
      const e = side.get().journal.find((x) => x.id === "w11-2")!;
      expect(e.captions).toEqual({ [r("a")]: "pion", [r("b")]: "kratka" });
      expect(Object.keys(e.dimensions ?? {}).sort()).toEqual([r("a"), r("b")]);
    }
  });

  it("usunięcie podpisu zdejmuje go ze słownika, a stary zapis (zwykły obiekt) czyta się i migruje", () => {
    const { a, docA } = pair();
    docA.transact(() => {
      const m = new Y.Map<unknown>();
      docA.getMap<unknown>("studyJournal").set("stary-2", m);
      m.set("id", "stary-2"); m.set("at", 1); m.set("kind", "ok"); m.set("topic", null); m.set("text", "x");
      m.set("site", ""); m.set("checked", []); m.set("images", [r("a")]); m.set("captions", { [r("a")]: "stary podpis" });
    });
    const old = a.get().journal.find((e) => e.id === "stary-2")!;
    expect(old.captions).toEqual({ [r("a")]: "stary podpis" });
    const { captions: _drop, ...rest } = old;
    a.updateEntry({ ...rest } as JournalEntry);
    expect(a.get().journal.find((e) => e.id === "stary-2")!.captions).toBeUndefined();
    a.updateEntry({ ...rest, captions: { [r("a")]: "nowy" } } as JournalEntry);
    expect(docA.getMap<Y.Map<unknown>>("studyJournal").get("stary-2")!.get("captions")).toBeInstanceOf(Y.Map);
    expect(a.get().journal.find((e) => e.id === "stary-2")!.captions).toEqual({ [r("a")]: "nowy" });
  });
});

const ver = (text: string) => ({ text, kind: "note", at: 1_700_000_000_000 });

describe("kopia Nauki: wersje wpisów", () => {
  it("dump niesie wersje, replaceAll je przywraca, a historia wpisu jest ta sama", () => {
    const a = createYStudy(new Y.Doc());
    const versions = { [versionKey("w1", 1_700_000_100_000)]: ver("stara"), [versionKey("w1", 1_700_000_200_000)]: ver("starsza") };
    a.replaceAll(cleanDump({ journal: [{ id: "w1", at: 1_700_000_000_000, kind: "note", topic: null, text: "nowa", site: "", checked: [], images: [] }], versions }));
    const dump = a.dump();
    expect(Object.keys(dump.versions ?? {})).toHaveLength(2);

    const b = createYStudy(new Y.Doc());
    b.replaceAll(JSON.parse(JSON.stringify(dump)));
    expect(b.entryVersions().get("w1")?.map((v) => v.text)).toEqual(["starsza", "stara"]);
  });

  it("czyszczenie: śmieci odpadają, na wpis zostaje najwyżej 5 najnowszych", () => {
    const raw: Record<string, unknown> = { "bez-separatora": ver("x"), [versionKey("w2", 5)]: { text: 1 } };
    for (let i = 1; i <= 7; i++) raw[versionKey("w1", 1000 + i)] = ver(`v${i}`);
    const out = cleanDump({ versions: raw }).versions!;
    expect(Object.keys(out)).toHaveLength(ENTRY_VERSIONS_MAX);
    expect(out[versionKey("w1", 1001)]).toBeUndefined();
    expect(out[versionKey("w1", 1007)]?.text).toBe("v7");
  });

  it("kopia sprzed zmiany (bez pola) daje pustą historię", () => {
    expect(cleanDump({}).versions).toBeUndefined();
  });
});

describe("recordAnswers — odpowiedzi z trwającej rundy (Fala 1, 1.9)", () => {
  it("zapisuje błędy i karty powtórek, ale nie rundę ani serię", () => {
    const a = createYStudy(new Y.Doc());
    a.recordAnswers("2026-12-18", [{ id: "q1", ok: false }, { id: "q2", ok: true }]);
    const d = a.dump();
    expect(Object.keys(d.missed)).toEqual(["q1"]);
    expect(Object.keys(d.review).sort()).toEqual(["q1", "q2"]);
    expect(d.rounds).toEqual({});
    expect(d.days).toEqual([]);
  });

  it("pytanie zapisane wcześniej i pominięte w recordRound nie liczy się podwójnie", () => {
    const a = createYStudy(new Y.Doc());
    a.recordAnswers("2026-12-18", [{ id: "q1", ok: true }]);
    const once = JSON.stringify(a.dump().review.q1);
    a.recordRound("d", 50, "2026-12-18", [], [{ id: "q2", ok: false }]);
    expect(JSON.stringify(a.dump().review.q1)).toBe(once);
    expect(a.dump().rounds.d.rounds).toBe(1);
  });
});

it("usunięcie budowy i „Cofnij” obejmują wpisy w starym formacie i nieczytelne dla tej wersji (audyt D15)", () => {
  const doc = new Y.Doc();
  const study = createYStudy(doc);
  const journal = doc.getMap<unknown>("studyJournal");
  const base = { kind: "ok", topic: null, checked: [], images: [], site: "Leśna 2", siteId: "lesna-2" };
  study.addEntry({ ...base, id: "nowy", at: 3000, text: "nowy" } as never);
  doc.transact(() => {
    journal.set("stary", { ...base, id: "stary", at: 1000, text: "stary format" });
    journal.set("przyszly", new Y.Map<unknown>(Object.entries({ ...base, id: "przyszly", at: 2000, text: "z nowszej wersji", kind: "rodzaj-z-2028" })));
    journal.set("inna", { ...base, id: "inna", at: 1000, text: "inna budowa", site: "Polna", siteId: "polna" });
  });

  const cut = cutSite(doc, study, "lesna-2");
  expect([...journal.keys()]).toEqual(["inna"]);

  restoreCut(doc, study, cut);
  expect([...journal.keys()].sort()).toEqual(["inna", "nowy", "przyszly", "stary"]);
  expect(study.get().journal.find((e) => e.id === "stary")).toMatchObject({ at: 1000, text: "stary format", siteId: "lesna-2" });
  expect((journal.get("przyszly") as Y.Map<unknown>).get("kind")).toBe("rodzaj-z-2028");
});

describe("pamięć oczyszczonych wpisów (audyt D10)", () => {
  const entry = (id: string, over: Partial<JournalEntry> = {}): JournalEntry =>
    ({ id, at: 1000, kind: "ok", topic: null, text: `tekst ${id}`, site: "Leśna", siteId: "lesna", checked: [], images: [], ...over });

  it("po każdej zmianie stan jest taki jak liczony od zera, także po scaleniu z drugiego telefonu", () => {
    const { docA, docB, sync } = pair();
    const a = createYStudy(docA);
    const b = createYStudy(docB);
    const check = () => {
      expect(a.get().journal).toEqual(createYStudy(docA).get().journal);
      expect(a.dump().journal).toEqual(createYStudy(docA).dump().journal);
    };
    const steps: (() => void)[] = [
      () => a.addEntry(entry("1")),
      () => a.addEntry(entry("2", { kind: "problem", images: ["a".repeat(64)] })),
      () => a.updateEntry(entry("1", { text: "poprawiony", images: ["b".repeat(64)] })),
      () => a.setResolved("2", 5000),
      () => a.setSolution("2", "uszczelka"),
      () => { sync(); b.updateEntry(entry("1", { text: "z drugiego", checked: ["x"] })); b.setFault("2", { owner: "Marek" }); sync(); },
      () => { const fields = docA.getMap("studyJournal").get("1") as Y.Map<unknown>; (fields.get("images") as Y.Array<string>).push(["c".repeat(64)]); },
      () => docA.getMap("studyJournal").set("stary", entry("stary", { at: 1 })),
      () => docA.getMap("studyJournal").set("stary", entry("stary", { at: 1, text: "podmieniony obiekt" })),
      () => a.removeEntry("1"),
      () => a.restoreEntry(entry("1", { text: "wrócił" })),
      () => { const cut = cutSite(docA, a, "lesna"); expect(a.get().journal).toEqual([]); restoreCut(docA, a, cut); },
    ];
    for (const step of steps) { a.get(); step(); check(); }
    expect(a.get().journal.map((e) => e.text)).toEqual(["podmieniony obiekt", "wrócił", "tekst 2"]);
  });

  it("zmiana jednego wpisu nie tworzy nowych obiektów dla pozostałych", () => {
    const y = createYStudy(new Y.Doc());
    y.addEntry(entry("1"));
    y.addEntry(entry("2"));
    const before = y.get().journal;
    y.setSolution("2", "x");
    y.updateEntry(entry("2", { text: "nowy" }));
    const after = y.get().journal;
    expect(after.find((e) => e.id === "1")).toBe(before.find((e) => e.id === "1"));
    expect(after.find((e) => e.id === "2")!.text).toBe("nowy");
  });
});

// 2.8: karty, punkty i pomiary liczone na budowę. Po każdej zmianie wynik ma być taki jak z nowego sklepu na tym samym
// dokumencie (pełne przeliczenie), a budowa, której zmiana nie dotyczy, ma zostać tym samym obiektem.

const SEP = "\u0001";
const card = (id: string, over: Partial<SiteCard> = {}): SiteCard => ({ id, name: `Budowa ${id}`, address: "", investor: "", created: 1, ...over });
const siteEntry = (id: string, over: Partial<JournalEntry> = {}): JournalEntry =>
  ({ id, at: 1000, kind: "ok", topic: null, text: `tekst ${id}`, site: "Budowa a", siteId: "a", checked: [], images: [], ...over });
const short = (id: string) => ({ id, text: `Brak ${id}`, qty: "2", status: "missing" as const, at: 1 });

describe("karty budów w yStudy", () => {
  it("po każdej zmianie budowy „a” stan jak liczony od zera, a budowa „b” to ten sam obiekt", () => {
    const { a, b: other, docA, sync } = pair();
    a.saveSite(card("a", { stages: [{ id: "s1", name: "Etap" }] }));
    a.saveSite(card("b", { shortages: [short("x")] }));
    const kept = a.get().sites.b;
    const map = docA.getMap<unknown>("studySites"), items = docA.getMap<unknown>("studySiteItems");
    const steps: Record<string, () => void> = {
      "nowy wpis": () => a.addEntry(siteEntry("1")),
      "wpis bez siteId": () => a.addEntry(siteEntry("2", { site: "Dom bez karty", siteId: undefined })),
      "zmiana wpisu": () => a.updateEntry(siteEntry("1", { text: "poprawiony" })),
      "nazwa budowy": () => a.saveSite(card("a", { name: "Nowa nazwa" }), "Budowa a"),
      "brak": () => a.setSiteList("a", "short", [short("k")], []),
      "etap": () => a.setSiteList("a", "stage", [{ id: "s1", name: "Etap", done: 5 }], [{ id: "s1", name: "Etap" }]),
      "drugi telefon: karta i brak": () => { sync(); other.saveSite(card("a", { name: "Z drugiego", address: "Polna" })); other.setSiteList("a", "short", [short("z")], []); sync(); },
      "karta jako zwykły obiekt z dawną listą": () => map.set("a", { ...card("a"), hours: [{ id: "2026-12-01", minutes: 60 }] }),
      "zepsuta karta": () => map.set("a", { id: "inne", name: "x" }),
      "karta wraca": () => map.set("a", card("a")),
      "znacznik i pozycja wprost w mapie": () => docA.transact(() => { items.set(["a", "hours", "2026-12-02"].join(SEP), { minutes: 90 }); items.delete(["a", "short", "k"].join(SEP)); }),
      "usunięcie i „Cofnij”": () => { const cut = cutSite(docA, a, "a"); expect(a.get().sites.a).toBeUndefined(); restoreCut(docA, a, cut); },
      "kopia dokłada budowę": () => a.mergeIn({ ...a.dump(), sites: { ...a.dump().sites, c: card("c", { shortages: [short("c1")] }) } }),
      "tablica Nauki": () => a.setColumn("x", "doing"),
    };
    for (const [name, step] of Object.entries(steps)) {
      a.get();
      step();
      const fresh = createYStudy(docA);
      expect(a.get(), name).toEqual(fresh.get());
      expect(JSON.stringify(a.dump()), name).toBe(JSON.stringify(fresh.dump()));
      expect(a.get().sites.b, name).toBe(kept);
    }
  });

  it("przywrócenie całej kopii podmienia wszystkie budowy", () => {
    const doc = new Y.Doc();
    const y = createYStudy(doc);
    y.saveSite(card("a", { shortages: [short("x")] }));
    const backup = y.dump();
    y.saveSite(card("a", { name: "Później" }));
    y.saveSite(card("b"));
    y.setSiteList("a", "short", [], [short("x")]);
    y.get();
    y.replaceAll(backup);
    expect(y.get()).toEqual(createYStudy(doc).get());
    expect(Object.keys(y.get().sites)).toEqual(["a"]);
    expect(y.get().sites.a).toMatchObject({ name: "Budowa a", shortages: [{ id: "x" }] });
  });
});

describe("punkty i pomiary na budowę", () => {
  const room = { id: "r1", name: "Łazienka", order: 1 };
  const point = (id: string, order: number) => ({ id, room: "r1", type: "wc", sides: [], steps: {}, order });

  it("zmiana jednej budowy zostawia drugą i zgadza się z pełnym przeliczeniem", () => {
    const { a: study, docA, docB, sync } = pair();
    const p = createYPoints(docA), m = createYMeasure(docA);
    const p2 = createYPoints(docB), m2 = createYMeasure(docB);
    for (const s of ["a", "b"]) {
      p.addRoom(s, room, [point("p1", 2), point("p2", 1)]);
      m.saveCircuits(s, [{ id: "o1", order: 1, name: "Gniazda" }]);
      m.patchHead(s, { person: "Jan" });
    }
    const kept = [p.get("b"), m.get("b")];
    const points = docA.getMap<unknown>("studyPoints");
    const steps: Record<string, () => void> = {
      "odhaczenie": () => { p.savePoint("a", { ...point("p1", 2), steps: { podejscie: 5 } }); },
      "pomiar": () => { m.patchCircuit("a", "o1", { pe: 0.4 }); },
      "drugi telefon": () => { sync(); p2.savePoint("a", point("p3", 3)); p2.removePoint("a", "p2"); m2.saveCircuits("a", [{ id: "o2", order: 2, name: "Światło" }]); m2.patchHead("a", { person: undefined }); sync(); },
      "punkt dodany i usunięty naraz, z odczytem w środku": () => docA.transact(() => {
        points.set(["p", "a", "tmp"].join(SEP), point("tmp", 9));
        p.get("a");
        points.delete(["p", "a", "tmp"].join(SEP));
      }),
      "usunięcie pomieszczenia i „Cofnij”": () => { const cut = p.removeRoom("a", "r1")!; expect(p.get("a").points).toEqual([]); p.addRoom("a", cut.room, cut.points); },
      "nowy protokół i „Cofnij”": () => { const cut = m.resetProtocol("a")!; expect(m.get("a").circuits[0].pe).toBeUndefined(); m.restoreProtocol(cut); },
      "usunięcie budowy i „Cofnij”": () => {
        const cut = cutSite(docA, study, "a");
        expect([p.get("a").rooms, m.get("a").circuits]).toEqual([[], []]);
        expect(m.all().has("a")).toBe(false);
        restoreCut(docA, study, cut);
      },
      "kopia": () => { p.mergeDump({ sites: { c: { rooms: [room], points: [point("c1", 1)] } } }); m.mergeDump({ sites: { c: { circuits: [{ id: "o9", order: 1, name: "Płyta" }] } } }); },
      "uszkodzona pozycja": () => { points.set(["p", "a", "zly"].join(SEP), 7); },
    };
    for (const [name, step] of Object.entries(steps)) {
      p.get("a"); m.get("a");
      step();
      const freshP = createYPoints(docA), freshM = createYMeasure(docA);
      for (const s of ["a", "b", "c"]) expect([p.get(s), m.get(s)], `${name}, ${s}`).toEqual([freshP.get(s), freshM.get(s)]);
      expect(JSON.stringify([p.dump(), m.dump()]), name).toBe(JSON.stringify([freshP.dump(), freshM.dump()]));
      expect(p.get("b"), name).toBe(kept[0]);
      expect(m.get("b"), name).toBe(kept[1]);
    }
    expect(p.get("a").points.map((x) => x.id)).toEqual(["p1", "p3"]);
  });
});
