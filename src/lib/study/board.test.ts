import { describe, expect, it } from "vitest";
import { circuitCable, boardLabels, buildBoardSheet, circuitsFromPoints, draftSize, modulesOf, orderPatches, pointsByCircuit, rcdGroups } from "./board";
import { byCircuitOrder, CIRCUITS_MAX, cleanCircuit, measurePrint, type CircuitTest } from "./measure";
import { cleanPoint, newPoint, type Room, type WaterPoint } from "./points";

const c = (id: string, order: number, over: Partial<CircuitTest> = {}): CircuitTest => ({ id, order, name: `Obwód ${id}`, ...over });
const room = (id: string, name: string): Room => ({ id, name, order: 0 });
const pt = (id: string, roomId: string, type: string, circuit?: string): WaterPoint => ({ ...newPoint(id, roomId, type, 0), ...(circuit ? { circuit } : {}) });
const moved = (list: CircuitTest[], id: string, to: number) => {
  const patch = new Map(orderPatches(list, id, to).map((p) => [p.id, p.order]));
  return list.map((x) => ({ ...x, order: patch.get(x.id) ?? x.order })).sort(byCircuitOrder);
};

describe("orderPatches", () => {
  const list = [c("a", 1), c("b", 2), c("c", 3), c("d", 4)];
  it.each([["a", 3, "bcda"], ["d", 0, "dabc"], ["a", 1, "bacd"], ["c", 1, "acbd"], ["b", 99, "acdb"]] as const)("%s na miejsce %i: %s, zmienia się tylko on", (id, to, want) => {
    expect(moved(list, id, to).map((x) => x.id).join("")).toBe(want);
    expect(orderPatches(list, id, to)).toHaveLength(1);
  });
  it("to samo miejsce i nieznany obwód: nic", () => {
    expect(orderPatches(list, "b", 1)).toEqual([]);
    expect(orderPatches(list, "x", 0)).toEqual([]);
  });
  it("te same `order` i brak liczby między sąsiadami: numerowanie całości", () => {
    expect(moved([c("a", 5), c("b", 5), c("c", 5)], "c", 1).map((x) => x.id)).toEqual(["a", "c", "b"]);
    let l = [c("a", 1.7e12), c("b", 1.7e12 + 1), c("c", 1.7e12 + 2)];
    // Wielokrotne wciskanie ostatniego między dwa pierwsze zużywa precyzję liczby — kolejność i tak ma się zgadzać.
    for (let i = 0; i < 60; i++) { const last = l[2].id; l = moved(l, last, 1); expect(l[1].id).toBe(last); }
  });
});

describe("circuitsFromPoints", () => {
  const rooms = [room("k", "Kuchnia"), room("p", "Pokój")];
  const points = [
    pt("1", "k", "el-gniazdo"), pt("2", "k", "el-gniazdo-2"), pt("3", "k", "el-plyta"), pt("4", "k", "el-swiatlo"), pt("5", "p", "el-wlacznik"),
    pt("6", "p", "el-gniazdo"), pt("7", "p", "el-internet"), pt("8", "p", "umywalka"), pt("9", "k", "el-ladowarka"),
  ];
  it("gniazda pomieszczenia razem, światło budowy razem, płyta i ładowarka osobno; internet i woda bez obwodu", () => {
    expect(circuitsFromPoints(rooms, points, []).create).toEqual([
      { name: "Gniazda Kuchnia", points: ["1", "2"] }, { name: "Płyta Kuchnia", points: ["3"] }, { name: "Oświetlenie", points: ["4", "5"] },
      { name: "Ładowarka auta Kuchnia", points: ["9"] }, { name: "Gniazda Pokój", points: ["6"] },
    ]);
  });
  it("drugi raz nic nie zakłada; nowe gniazdo idzie do istniejącego obwodu, druga płyta dostaje swój", () => {
    const have = [c("g", 1, { name: "Gniazda Kuchnia" }), c("s", 2, { name: "Płyta Kuchnia" })];
    const wired = [pt("1", "k", "el-gniazdo", "g"), pt("3", "k", "el-plyta", "s")];
    expect(draftSize(circuitsFromPoints(rooms, wired, have))).toBe(0);
    const d = circuitsFromPoints(rooms, [...wired, pt("10", "k", "el-gniazdo"), pt("11", "k", "el-plyta")], have);
    expect(d).toEqual({ create: [{ name: "Płyta Kuchnia (2)", points: ["11"] }], attach: [{ circuit: "g", points: ["10"] }] });
  });
  it("punkt z usuniętym obwodem jest bez obwodu; pełna rozdzielnica nie dostaje kolejnych", () => {
    const lost = [pt("1", "k", "el-gniazdo", "nie-ma")];
    expect(circuitsFromPoints(rooms, lost, []).create).toHaveLength(1);
    expect(pointsByCircuit(lost, [c("a", 1)]).get("a")).toEqual([]);
    const full = Array.from({ length: CIRCUITS_MAX }, (_, i) => c(`x${i}`, i));
    expect(draftSize(circuitsFromPoints(rooms, points, full))).toBe(0);
  });
  it("numer pokoju zostaje: drugi obwód pokoju 1 nie udaje pokoju 2", () => {
    const d = circuitsFromPoints([room("a", "Pokój 1"), room("b", "Pokój 2")], [pt("1", "a", "el-plyta"), pt("2", "a", "el-plyta"), pt("3", "b", "el-plyta")], []);
    expect(d.create.map((x) => x.name)).toEqual(["Płyta Pokój 1", "Płyta Pokój 1 (2)", "Płyta Pokój 2"]);
  });
  it("dwa pokoje o tej samej nazwie mają osobne obwody, także przy dopisywaniu", () => {
    const twins = [room("a", "Pokój"), room("b", "Pokój")];
    const first = circuitsFromPoints(twins, [pt("1", "a", "el-gniazdo"), pt("2", "b", "el-gniazdo")], []);
    expect(first.create).toEqual([{ name: "Gniazda Pokój", points: ["1"] }, { name: "Gniazda Pokój (2)", points: ["2"] }]);
    const have = [c("x", 1, { name: "Gniazda Pokój" }), c("y", 2, { name: "Gniazda Pokój 2" })];
    const again = circuitsFromPoints(twins, [pt("1", "a", "el-gniazdo", "x"), pt("2", "b", "el-gniazdo", "y"), pt("3", "b", "el-gniazdo-2"), pt("4", "a", "el-gniazdo-2")], have);
    expect(again).toEqual({ create: [], attach: [{ circuit: "x", points: ["4"] }, { circuit: "y", points: ["3"] }] });
    const now = [have[0], c("y", 2, { name: "Gniazda Pokój (2)" })];
    expect(circuitsFromPoints(twins, [pt("1", "a", "el-gniazdo", "x"), pt("2", "b", "el-gniazdo", "y"), pt("3", "b", "el-gniazdo-2")], now).attach).toEqual([{ circuit: "y", points: ["3"] }]);
  });
});

describe("przewód obwodu", () => {
  it.each([["ydyp 3x2.5", "Przewód YDYp 3×2,5"], ["przewód YDYp 3x2,5", "Przewód YDYp 3×2,5"], ["YKY 5 x 6", "Kabel YKY 5×6"], ["Przewód YDY 5×4", "Przewód YDY 5×4"], ["OWY 3×1", "OWY 3×1"], [undefined, undefined]])("„%s” → %s", (cable, name) =>
    expect(circuitCable([c("a", 1, { cable })])("a")).toBe(name));
  it("obwód, którego nie ma", () => expect(circuitCable([])("a")).toBeUndefined());
});

describe("opis rozdzielnicy", () => {
  it.each([["B16", 1], ["B16 3P", 3], ["C20 3P+N", 4], ["B10 1P+N", 1], ["40 A 4P", 4], ["2P", 2], ["B16 3Pro", 1], [undefined, 1]] as const)("%s: %i modułów", (p, n) => expect(modulesOf(p)).toBe(n));
  it("etykieta RCD raz, przed pierwszym obwodem grupy; wiersze z kreskami", () => {
    const list = [c("a", 1, { rcdGroup: "RCD 1", rcdType: "A" }), c("b", 2, { rcdGroup: "RCD 1", rcdType: "A", protection: "B16 3P" }), c("d", 3)];
    expect(boardLabels(list).map((l) => [l.head, l.modules])).toEqual([["RCD 1", 4], ["1", 1], ["2", 3], ["3", 1]]);
    expect(boardLabels([c("a", 1, { rcdGroup: "RCD 1", protection: "B16 2P" }), c("b", 2, { protection: "B16 3P" })]).map((l) => l.modules)).toEqual([2, 2, 3]);
    expect(rcdGroups(list)).toEqual(["RCD 1"]);
    expect(buildBoardSheet({ name: "Lipowa" }, list, "27.12.2026").rows).toEqual([["1", "Obwód a", "—", "—", "RCD 1 · typ A"], ["2", "Obwód b", "B16 3P", "—", "RCD 1 · typ A"], ["3", "Obwód d", "—", "—", "—"]]);
  });
});

describe("nowe pola", () => {
  it("czyszczenie: długości, nieznany typ RCD i zły obwód punktu odpadają", () => {
    const got = cleanCircuit({ ...c("a", 1), cable: "x".repeat(99), rcdGroup: " RCD 1 ", rcdType: "Z" });
    expect(got).toMatchObject({ rcdGroup: "RCD 1" });
    expect(got?.cable).toHaveLength(40);
    expect(got).not.toHaveProperty("rcdType");
    expect(cleanPoint({ ...pt("1", "k", "el-gniazdo"), circuit: 5 })).not.toHaveProperty("circuit");
    expect(cleanPoint(pt("1", "k", "el-gniazdo", "obw"))?.circuit).toBe("obw");
  });
  it("przewód i grupa RCD nie zmieniają odcisku podpisanego protokołu, a drukowany typ RCD tak", () => {
    const print = (x: CircuitTest) => measurePrint({ circuits: [x], head: {} });
    expect(print(c("a", 1, { cable: "YDYp 3×2,5", rcdGroup: "RCD 1" }))).toBe(print(c("a", 1)));
    expect(print(c("a", 1, { rcdType: "A" }))).not.toBe(print(c("a", 1)));
  });
});
