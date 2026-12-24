import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { CIRCUITS_MAX, type CircuitTest } from "./measure";
import { createYMeasure } from "./yMeasure";

const SEP = "\u0001";
const c = (id: string, over: Partial<CircuitTest> = {}): CircuitTest => ({ id, order: 1, name: `Obwód ${id}`, ...over });
const open = () => { const doc = new Y.Doc(); return { doc, map: doc.getMap<unknown>("studyMeasure"), m: createYMeasure(doc) }; };
const sync = (a: Y.Doc, b: Y.Doc) => { Y.applyUpdate(b, Y.encodeStateAsUpdate(a)); Y.applyUpdate(a, Y.encodeStateAsUpdate(b)); };

describe("yMeasure", () => {
  it("obwód pod własnym kluczem, lista w kolejności, budowy osobno", () => {
    const { m, map } = open();
    expect(m.saveCircuits("s1", [c("b", { order: 2 }), c("a")])).toBe(2);
    m.saveCircuits("s2", [c("z")]);
    expect(m.get("s1").circuits.map((x) => x.id)).toEqual(["a", "b"]);
    expect([...map.keys()].sort()).toEqual([`c${SEP}s1${SEP}a`, `c${SEP}s1${SEP}b`, `c${SEP}s2${SEP}z`]);
    expect(m.get("brak")).toBe(m.get("inna"));
  });

  it("zmiana pola na bieżącej wartości; `undefined` usuwa pole", () => {
    const { m } = open();
    m.saveCircuits("s1", [c("a", { pe: 0.3, loop: 1 })]);
    expect(m.patchCircuit("s1", "a", { iso: 500, isoOver: true, pe: undefined })).toBe(true);
    expect(m.get("s1").circuits[0]).toEqual(c("a", { iso: 500, isoOver: true, loop: 1 }));
    expect(m.patchCircuit("s1", "a", { name: "  " })).toBe(false);
    expect(m.patchCircuit("s1", "nie-ma", { pe: 1 })).toBe(false);
    expect(m.get("s1").circuits).toHaveLength(1);
  });

  it("nieznane pole nowszej wersji przeżywa edycję, usunięcie z „Cofnij”, nagłówek i kopię", () => {
    const { m, map } = open();
    const key = `c${SEP}s1${SEP}a`, head = `h${SEP}s1`;
    map.set(key, { ...c("a"), xFuture: 1 });
    map.set(head, { person: "Jan", xFuture: "h" });
    m.patchCircuit("s1", "a", { pe: 0.4 });
    m.patchHead("s1", { person: undefined, meter: "MPI" });
    expect(map.get(key)).toEqual({ ...c("a", { pe: 0.4 }), xFuture: 1 });
    expect(map.get(head)).toEqual({ meter: "MPI", xFuture: "h" });
    const removed = m.removeCircuit("s1", "a")!;
    expect(map.has(key)).toBe(false);
    expect(m.restoreCircuit("s1", removed)).toBe(true);
    expect(map.get(key)).toMatchObject({ pe: 0.4, xFuture: 1 });

    const other = open();
    other.m.mergeDump(JSON.parse(JSON.stringify(m.dump())));
    expect(other.map.get(key)).toEqual(map.get(key));
    expect(other.map.get(head)).toEqual(map.get(head));
  });

  it("pusty nagłówek znika z mapy", () => {
    const { m, map } = open();
    m.patchHead("s1", { person: "Jan" });
    m.patchHead("s1", { person: undefined });
    expect(map.size).toBe(0);
  });

  it("dwa telefony: różne obwody i nagłówek scalają się bez strat, ten sam obwód daje jeden wynik", () => {
    const a = open(), b = open();
    a.m.saveCircuits("s1", [c("wspolny")]);
    sync(a.doc, b.doc);
    a.m.saveCircuits("s1", [c("a", { pe: 0.1 })]);
    a.m.patchCircuit("s1", "wspolny", { pe: 0.5 });
    b.m.saveCircuits("s1", [c("b", { pe: 0.2 })]);
    b.m.patchCircuit("s1", "wspolny", { pe: 0.7 });
    b.m.patchHead("s1", { person: "Jan" });
    sync(a.doc, b.doc);
    expect(a.m.get("s1")).toEqual(b.m.get("s1"));
    expect(a.m.get("s1").circuits.map((x) => x.id)).toEqual(["a", "b", "wspolny"]);
    expect([0.5, 0.7]).toContain(a.m.get("s1").circuits[2].pe);
    expect(a.m.get("s1").head).toEqual({ person: "Jan" });
  });

  it("limit obwodów: zapis, kopia i „Cofnij”", () => {
    const { m } = open();
    expect(m.saveCircuits("s1", Array.from({ length: CIRCUITS_MAX + 5 }, (_, i) => c(`x${i}`, { order: i })))).toBe(CIRCUITS_MAX);
    const removed = m.removeCircuit("s1", "x0")!;
    m.mergeDump({ sites: { s1: { circuits: [c("k1"), c("k2")] } } });
    expect(m.get("s1").circuits).toHaveLength(CIRCUITS_MAX);
    expect(m.restoreCircuit("s1", removed)).toBe(false);
    expect(m.patchCircuit("s1", "x1", { pe: 1 })).toBe(true);
  });

  it("kopia nie nadpisuje obwodów ani nagłówka z urządzenia", () => {
    const { m } = open();
    m.saveCircuits("s1", [c("a", { pe: 0.1 })]);
    m.patchHead("s1", { person: "Jan" });
    m.mergeDump({ sites: { s1: { circuits: [c("a", { pe: 9 }), c("b")], head: { person: "Obcy", meter: "X" } }, s2: { circuits: [], head: { meter: "Y" } } } });
    expect(m.get("s1").circuits.map((x) => [x.id, x.pe])).toEqual([["a", 0.1], ["b", undefined]]);
    expect(m.get("s1").head).toEqual({ person: "Jan" });
    expect(m.get("s2").head).toEqual({ meter: "Y" });
  });

  it("śmieci w mapie i w kopii nie wywracają odczytu", () => {
    const { m, map } = open();
    map.set(`c${SEP}s1${SEP}a`, "tekst");
    map.set(`c${SEP}s1${SEP}b`, { ...c("inne-id") });
    map.set(`c${SEP}s1`, c("a"));
    map.set(`h${SEP}s1`, 5);
    map.set("cokolwiek", {});
    expect(m.get("s1").circuits).toEqual([]);
    for (const bad of [null, 5, "x", [], { sites: 5 }, { sites: { s1: null, s2: { circuits: "x", head: [] }, ["z".repeat(99)]: { circuits: [c("a")] }, [`a${SEP}b`]: { circuits: [c("a")] } } }]) expect(() => m.mergeDump(bad)).not.toThrow();
    expect(map.size).toBe(5);
  });

  it("migawka ta sama do następnej zmiany (useSyncExternalStore)", () => {
    const { m } = open();
    m.saveCircuits("s1", [c("a")]);
    const before = m.get("s1");
    expect(m.get("s1")).toBe(before);
    let calls = 0;
    const off = m.subscribe(() => calls++);
    m.patchCircuit("s1", "a", { pe: 1 });
    off();
    m.patchCircuit("s1", "a", { pe: 2 });
    expect(calls).toBe(1);
    expect(m.get("s1")).not.toBe(before);
  });
});
