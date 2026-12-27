import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { mergeStored } from "@/lib/extraFields";
import { createYPlans } from "./yPlans";
import { planRefsIn } from "./planRefs";
import { PLAN_PROJECTS_MAX, PLAN_PROJECTS_READ_MAX, type AnalysisProject, type PipeRoute } from "./model";

const H = (c: string) => c.repeat(64);
const project = (id: string, over: Partial<AnalysisProject> = {}): AnalysisProject => ({
  id, name: `Plan ${id}`, image: { ref: H("a"), type: "image/png", size: 1000, w: 2000, h: 1000 }, status: "draft", createdAt: 1, updatedAt: 1, ...over,
});
const route = (id: string, at = 1, over: Partial<PipeRoute> = {}): PipeRoute => ({ id, system: "cold", pts: [0, 0, 100, 0], source: "manual", verified: true, at, ...over });

function pair() {
  const docA = new Y.Doc(), docB = new Y.Doc();
  const sync = () => {
    Y.applyUpdate(docB, Y.encodeStateAsUpdate(docA, Y.encodeStateVector(docB)));
    Y.applyUpdate(docA, Y.encodeStateAsUpdate(docB, Y.encodeStateVector(docA)));
  };
  return { a: createYPlans(docA), b: createYPlans(docB), docA, docB, sync };
}

describe("elektryka w zapisie (E9)", () => {
  const cable = route("r1", 1, { system: "power", cable: "Przewód YDYp 3×2,5" });
  const socket = { id: "s1", type: "socket" as const, x: 5, y: 5, manual: true, verified: true, at: 1 };
  const raw = (doc: Y.Doc, kind: string) => [...doc.getMap<Record<string, unknown>>("plans").entries()].find(([k]) => k.startsWith(`${kind}\u0001`))![1];

  it("starsza wersja widzi „Inna” i „Inny”, a po jej edycji rodzaj zostaje", () => {
    const { a, docA } = pair();
    a.createProject(project("p1"));
    a.save("r", "p1", cable);
    a.save("s", "p1", socket);
    expect(raw(docA, "r")).toMatchObject({ system: "other", sys: "power", cable: "Przewód YDYp 3×2,5" });
    expect(raw(docA, "s")).toMatchObject({ type: "other", el: "socket" });
    // Zapis starszej wersji: zna `label`, a `sys` i `cable` przenosi jako nieznane.
    const known = ["id", "system", "diameterMm", "pts", "source", "confidence", "verified", "estimate", "label", "at"];
    docA.getMap("plans").set("r\u0001p1\u0001r1", mergeStored({ ...route("r1"), system: "other", label: "kuchnia" }, raw(docA, "r"), known));
    expect(a.get("p1")?.routes[0]).toMatchObject({ system: "power", cable: "Przewód YDYp 3×2,5", label: "kuchnia" });
    expect(a.get("p1")?.symbols[0]).toMatchObject({ type: "socket" });
    // Starsza wersja zmieniła instalację na wodę: zostawione `sys` już się nie liczy.
    docA.getMap("plans").set("r\u0001p1\u0001r1", mergeStored(route("r1"), raw(docA, "r"), known));
    expect(a.get("p1")?.routes[0].system).toBe("cold");
    expect(a.get("p1")?.routes[0].cable).toBeUndefined();
  });

  it("zmiana na rurę zdejmuje przewód, kopia i kolory warstw zachowują elektrykę", () => {
    const { a, b, docA } = pair();
    a.createProject(project("p1"));
    a.save("r", "p1", cable);
    a.save("s", "p1", socket);
    a.setColors("p1", [{ hex: "#00ff00", system: "data" }]);
    b.mergeDump(a.dump());
    expect(b.get("p1")).toMatchObject({ colors: [{ hex: "#00ff00", system: "data" }], routes: [{ system: "power", cable: "Przewód YDYp 3×2,5" }], symbols: [{ type: "socket" }] });
    a.save("r", "p1", { ...cable, system: "cold", diameterMm: 16 });
    expect(raw(docA, "r")).toMatchObject({ system: "cold", diameterMm: 16 });
    expect(raw(docA, "r")).not.toHaveProperty("sys");
    expect(raw(docA, "r")).not.toHaveProperty("cable");
  });
});

describe("analizy planów w Yjs", () => {
  it("P1: ceny i zapas synchronizują się, przechodzą przez kopię i znikają razem z analizą", () => {
    const { a, b, sync } = pair();
    a.createProject(project("p1"));
    a.setPrices("p1", { "rura|cold|16": 7.4, zle: -1 });
    a.updateProject("p1", { wastePct: 10 }, 5);
    sync();
    expect(b.get("p1")?.prices).toEqual({ "rura|cold|16": 7.4 });
    expect(b.get("p1")?.project.wastePct).toBe(10);
    // Zmiana nazwy na drugim urządzeniu nie gubi zapasu (pole projektu przez `mergeStored`).
    b.updateProject("p1", { name: "Parter" }, 6);
    sync();
    expect(a.get("p1")?.project.wastePct).toBe(10);

    const dump = a.dump();
    const removed = a.removeProject("p1");
    expect(Object.keys(removed ?? {}).some((k) => k.startsWith("m\u0001"))).toBe(true);
    expect(a.get("p1")).toBeNull();
    a.mergeDump(dump);
    expect(a.get("p1")?.prices).toEqual({ "rura|cold|16": 7.4 });

    a.setPrices("p1", {});
    expect(a.get("p1")?.prices).toEqual({});
    a.updateProject("p1", { wastePct: 0 }, 7);
    expect(a.get("p1")?.project).not.toHaveProperty("wastePct");
  });

  it("P3: źródło PDF (`x␁pid`) powstaje razem z analizą, synchronizuje się, przechodzi przez kopię i znika z analizą", () => {
    const { a, b, sync } = pair();
    const source = { kind: "pdf" as const, ref: H("d"), size: 3_000_000, page: 2, pages: 3, pageW: 2384, pageH: 1684 };
    expect(a.createProject(project("p1"), source)).toBe(true);
    // Złe źródło — analiza powstaje z samego rastra (import nie traci pracy przez źródło poza limitami).
    expect(a.createProject(project("p2"), { ...source, page: 9 })).toBe(true);
    expect(a.get("p2")?.source).toBeNull();
    sync();
    expect(b.get("p1")?.source).toEqual(source);
    // Starsza wersja zapisuje projekt bez wiedzy o źródle — klucz `x` jest osobny, więc nic nie ginie.
    b.updateProject("p1", { name: "Parter" }, 5);
    sync();
    expect(a.get("p1")?.source).toEqual(source);

    const dump = a.dump();
    const removed = a.removeProject("p1");
    expect(Object.keys(removed ?? {}).some((k) => k.startsWith("x"))).toBe(true);
    a.mergeDump(dump);
    expect(a.get("p1")?.source).toEqual(source);
    a.removeProject("p1");
    a.restore(removed ?? {});
    expect(a.get("p1")?.source).toMatchObject({ page: 2 });
  });

  it("P3: PDF w kluczach plików — sprzątanie i kopia zawsze, do innych urządzeń tylko do 2 MB", () => {
    const { a, docA } = pair();
    a.createProject(project("p1"), { kind: "pdf", ref: H("d"), size: 3_000_000, page: 1, pages: 1, pageW: 842, pageH: 595 });
    a.createProject(project("p2", { image: { ref: H("e"), type: "image/png", size: 1000, w: 2000, h: 1000 } }), { kind: "pdf", ref: H("f"), size: 500_000, page: 1, pages: 1, pageW: 842, pageH: 595 });
    expect(planRefsIn(docA)).toEqual(new Set([H("a"), H("d"), H("e"), H("f")]));
    expect(planRefsIn(docA, true)).toEqual(new Set([H("a"), H("e"), H("f")]));
    // Źródło bez analizy (osierocone po starszej wersji) albo z obcym kształtem nie trzyma pliku.
    docA.getMap("plans").set("x\u0001ghost", { kind: "pdf", ref: H("9"), size: 1, page: 1, pages: 1, pageW: 842, pageH: 595 });
    docA.getMap("plans").set("x\u0001p2", { kind: "pdf", ref: H("8"), size: 1, page: 5, pages: 1, pageW: 842, pageH: 595 });
    expect(planRefsIn(docA)).toEqual(new Set([H("a"), H("d"), H("e")]));
    // Pusta wartość od innego urządzenia nie wywraca liczenia plików (sprzątanie, kopia, synchronizacja).
    docA.getMap("plans").set("x\u0001p1", null);
    expect(planRefsIn(docA, true)).toEqual(new Set([H("a"), H("e")]));
  });

  it("trasy dodane na dwóch urządzeniach scalają się; kalibracja i nazwa nie nadpisują się nawzajem", () => {
    const { a, b, sync } = pair();
    a.createProject(project("p1"));
    sync();
    a.save("r", "p1", route("r-a", 2));
    b.save("r", "p1", route("r-b", 3));
    b.updateProject("p1", { name: "Parter" }, 5);
    a.setCalibration("p1", { a: { x: 0, y: 0 }, b: { x: 100, y: 0 }, meters: 2, at: 4 });
    sync();
    for (const side of [a, b]) {
      const d = side.get("p1")!;
      expect(d.routes.map((r) => r.id)).toEqual(["r-a", "r-b"]);
      expect(d.project.name).toBe("Parter");
      expect(d.calibration?.meters).toBe(2);
    }
  });

  it("encje usuniętej analizy (sieroty z drugiego urządzenia) nie są pokazywane", () => {
    const { a, b, sync } = pair();
    a.createProject(project("p1"));
    sync();
    a.removeProject("p1");
    b.save("r", "p1", route("r-late"));
    sync();
    expect(a.get("p1")).toBeNull();
    expect(a.list()).toEqual([]);
  });

  it("usunięcie i „Cofnij” przywraca analizę ze wszystkim", () => {
    const { a } = pair();
    a.createProject(project("p1"));
    a.save("r", "p1", route("r1"));
    a.save("s", "p1", { id: "s1", type: "valve", x: 5, y: 5, manual: true, verified: true, at: 2 });
    a.setCalibration("p1", { a: { x: 0, y: 0 }, b: { x: 50, y: 0 }, meters: 1, at: 3 });
    const removed = a.removeProject("p1")!;
    expect(a.get("p1")).toBeNull();
    a.restore(removed);
    const d = a.get("p1")!;
    expect([d.routes.length, d.symbols.length, d.calibration?.meters]).toEqual([1, 1, 1]);
  });

  it("odrzuca śmieci i trzyma limity", () => {
    const { a } = pair();
    expect(a.createProject({ ...project("p1"), image: { ref: "https://zly.example/x.png" } } as unknown as AnalysisProject)).toBe(false);
    a.createProject(project("p1"));
    expect(a.save("r", "p1", { ...route("r1"), pts: [0, 0] })).toBe(false);
    expect(a.save("r", "p1", { ...route("r1"), pts: [0, 0, Number.NaN, 1] })).toBe(false);
    expect(a.save("r", "nie-ma", route("r1"))).toBe(false);
    for (let i = 2; i <= PLAN_PROJECTS_MAX; i++) a.createProject(project(`p${i}`));
    expect(a.createProject(project("p-za-duzo"))).toBe(false);
  });

  it("kopia: dump i scalanie bez nadpisywania istniejących", () => {
    const { a, b } = pair();
    a.createProject(project("p1"));
    a.save("r", "p1", route("r1"));
    b.createProject(project("p1", { name: "Moja nazwa" }));
    b.mergeDump(a.dump());
    const d = b.get("p1")!;
    expect(d.project.name).toBe("Moja nazwa");
    expect(d.routes.map((r) => r.id)).toEqual(["r1"]);
    b.mergeDump({ entries: { "p\u0001zly id!": project("x") } });
    expect(b.list()).toHaveLength(1);
  });

  it("klucze obrazów: oryginał i kopia robocza dla sprzątania; do synchronizacji duży oryginał zostaje", () => {
    const { a, docA } = pair();
    a.createProject(project("maly"));
    a.createProject(project("duzy", { image: { ref: H("b"), type: "image/png", size: 9_000_000, w: 8000, h: 4000 }, work: { ref: H("c"), type: "image/png", size: 1_500_000, w: 4096, h: 2048 } }));
    expect(planRefsIn(docA)).toEqual(new Set([H("a"), H("b"), H("c")]));
    expect(planRefsIn(docA, true)).toEqual(new Set([H("a"), H("c")]));
  });

  it("„Cofnij” i „Ponów” cofają zapis trasy i kalibracji, a scalanie kopii nie trafia na stos", () => {
    const { a } = pair();
    a.createProject(project("p1"));
    a.history.clear();
    a.save("r", "p1", route("r1"));
    a.history.stop();
    a.setCalibration("p1", { a: { x: 0, y: 0 }, b: { x: 100, y: 0 }, meters: 1, at: 2 });
    a.history.undo();
    expect(a.get("p1")!.calibration).toBeNull();
    expect(a.get("p1")!.routes).toHaveLength(1);
    a.history.undo();
    expect(a.get("p1")!.routes).toHaveLength(0);
    a.history.redo();
    expect(a.get("p1")!.routes).toHaveLength(1);
    a.history.clear();
    a.mergeDump({ entries: { "r\u0001p1\u0001r9": route("r9") } });
    expect(a.get("p1")!.routes).toHaveLength(2);
    expect(a.history.canUndo()).toBe(false);
  });

  it("D2/D3: klucz z dodatkowym segmentem nie jest encją; nadmiar obcych analiz nie wchodzi (odczyt i scalanie)", () => {
    const { a, b, docA } = pair();
    a.createProject(project("p1"));
    docA.getMap("plans").set("r\u0001p1\u0001r1\u0001x", route("r1"));
    expect(a.get("p1")!.routes).toEqual([]);
    // Po scaleniu urządzeń bywa ich ponad 50: widać wszystkie (audyt B7), a obce dane tnie dopiero limit odczytu.
    docA.transact(() => { for (let i = 0; i < PLAN_PROJECTS_READ_MAX + 10; i++) docA.getMap("plans").set(`p\u0001x${i}`, project(`x${i}`, { updatedAt: i + 10 })); });
    expect(a.list()).toHaveLength(PLAN_PROJECTS_READ_MAX);
    expect(a.get("x0")).toBeNull();
    expect(a.get(`x${PLAN_PROJECTS_READ_MAX + 9}`)).not.toBeNull();
    // Kopia z 60 analizami wraca cała, ale nowej ponad 50 nie da się dodać.
    const entries: Record<string, unknown> = {};
    for (let i = 0; i < 60; i++) entries[`p\u0001y${i}`] = project(`y${i}`);
    b.mergeDump({ entries });
    expect(b.list().length).toBeGreaterThanOrEqual(60);
    expect(Object.keys(b.dump().entries).filter((k) => k.startsWith("p\u0001y"))).toHaveLength(60);
    expect(b.createProject(project("nowa"))).toBe(false);
  });
});

describe("P6: warstwy DXF (`l␁pid`)", () => {
  it("ukryte warstwy synchronizują się, przechodzą przez kopię i znikają z analizą; null wraca do domyślnych", () => {
    const { a, b, sync } = pair();
    a.createProject(project("p1"), { kind: "dxf", ref: H("d"), size: 1, minX: 0, minY: 0, w: 100, h: 50, units: 4 });
    expect(a.get("p1")?.layers).toBeNull();
    a.setLayers("p1", ["ARCH", "KAN"]);
    sync();
    expect(b.get("p1")?.layers).toEqual(["ARCH", "KAN"]);
    expect(b.get("p1")?.source).toMatchObject({ kind: "dxf", units: 4 });
    const dump = a.dump();
    const removed = a.removeProject("p1");
    expect(Object.keys(removed ?? {}).some((k) => k.startsWith("l"))).toBe(true);
    a.mergeDump(dump);
    expect(a.get("p1")?.layers).toEqual(["ARCH", "KAN"]);
    a.setLayers("p1", null);
    expect(a.get("p1")?.layers).toBeNull();
  });
});

describe("P8: analizy budowy i mapowanie bloków", () => {
  it("plansForSite czyta mapę wprost; mapowanie bloków przechodzi przez clean i synchronizację", async () => {
    const { plansForSite } = await import("./pinIndex");
    const { a, b, docA, sync } = pair();
    a.createProject(project("p1", { siteId: "s1", rev: 2, series: "p0", updatedAt: 5 }));
    a.createProject(project("p2", { siteId: "s2" }));
    expect(plansForSite("s1", docA)).toEqual([{ pid: "p1", name: "Plan p1", rev: 2 }]);
    a.setBlocks("p1", { ZAWOR: "valve", ZLY: "rakieta" as never, __proto__: "valve" as never });
    sync();
    expect(b.get("p1")?.blocks).toEqual({ ZAWOR: "valve" });
    expect(b.get("p1")?.project).toMatchObject({ series: "p0", rev: 2 });
  });
});
