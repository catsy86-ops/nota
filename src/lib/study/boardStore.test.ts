import { beforeEach, describe, expect, it } from "vitest";
import { yjsStore } from "@/lib/yjsStore";
import { buildCircuitsFromPoints, setPointCircuit, setRcdGroup, setRcdType, undoBuiltCircuits } from "./boardStore";
import { addCircuit, copyCircuit, getSiteMeasure, moveCircuit, patchCircuit } from "./measureStore";
import { addPoint, addRoom, getSitePoints, togglePointStep } from "./pointsStore";

const circuits = () => getSiteMeasure("s1").circuits;
const points = () => getSitePoints("s1").points;
beforeEach(async () => { localStorage.clear(); await yjsStore.resetForTests(); });

describe("boardStore", () => {
  it("obwody z punktów stają po istniejących, punkty są wpięte; „Cofnij” oddaje stan i zostawia odhaczone kroki", () => {
    addCircuit("s1", "Dzwonek");
    const room = addRoom("s1", "Kuchnia")!;
    for (const t of ["el-gniazdo", "el-gniazdo", "el-plyta"]) addPoint("s1", room.id, t);
    const built = buildCircuitsFromPoints("s1")!;
    expect(circuits().map((c) => c.name)).toEqual(["Dzwonek", "Gniazda Kuchnia", "Płyta Kuchnia"]);
    expect(points().every((p) => circuits().some((c) => c.id === p.circuit))).toBe(true);
    expect(buildCircuitsFromPoints("s1")).toBeNull();
    togglePointStep("s1", points()[0], 0);
    undoBuiltCircuits("s1", built);
    expect(circuits().map((c) => c.name)).toEqual(["Dzwonek"]);
    expect(points().some((p) => p.circuit)).toBe(false);
    expect(points().filter((p) => p.steps.podejscie)).toHaveLength(1);
  });

  it("odhaczenie kroku nie odpina punktu, a wybór „bez obwodu” odpina", () => {
    const room = addRoom("s1", "Kuchnia")!;
    const p = addPoint("s1", room.id, "el-gniazdo")!;
    const c = addCircuit("s1", "Gniazda")!;
    setPointCircuit("s1", p.id, c.id);
    togglePointStep("s1", points()[0], 0);
    expect(points()[0].circuit).toBe(c.id);
    setPointCircuit("s1", p.id, undefined);
    expect(points()[0]).not.toHaveProperty("circuit");
  });

  it("typ RCD wspólny dla grupy: zmiana na wszystkich, nowy w grupie go przejmuje, wyjście z grupy zostawia innych", () => {
    const [a, b, d] = ["A", "B", "D"].map((n) => addCircuit("s1", n)!);
    setRcdGroup("s1", a.id, "RCD 1"); setRcdGroup("s1", b.id, " RCD 1 ");
    setRcdType("s1", a.id, "A");
    expect(circuits().map((c) => c.rcdType)).toEqual(["A", "A", undefined]);
    setRcdGroup("s1", d.id, "RCD 1");
    expect(circuits()[2]).toMatchObject({ rcdGroup: "RCD 1", rcdType: "A" });
    setRcdGroup("s1", a.id, "");
    setRcdType("s1", a.id, undefined);
    expect(circuits().map((c) => [c.rcdGroup, c.rcdType])).toEqual([[undefined, undefined], ["RCD 1", "A"], ["RCD 1", "A"]]);
  });

  it("przestawianie zapisuje kolejność, kopia bierze opis obwodu bez wyników", () => {
    const [a, , d] = ["A", "B", "D"].map((n) => addCircuit("s1", n)!);
    patchCircuit("s1", d.id, { cable: "YDYp 3×2,5", protection: "B16", rcdGroup: "RCD 1", rcdType: "A", pe: 0.2 });
    expect(moveCircuit("s1", d.id, 0)).toBe(true);
    expect(circuits().map((c) => c.name)).toEqual(["D", "A", "B"]);
    expect(moveCircuit("s1", a.id, 1)).toBe(false);
    const copy = copyCircuit("s1", d.id)!;
    expect(circuits()[1]).toEqual({ id: copy.id, order: copy.order, name: "D 2", cable: "YDYp 3×2,5", protection: "B16", rcdGroup: "RCD 1", rcdType: "A" });
  });
  it("wspólny typ grupy: bez typu zostaje bez typu po przejściu z innego RCD, a typ obwodu bez grupy dostaje cała", () => {
    const [a, b, d] = ["A", "B", "D"].map((n) => addCircuit("s1", n)!);
    setRcdGroup("s1", a.id, "RCD 2");
    setRcdGroup("s1", b.id, "RCD 1");
    setRcdType("s1", b.id, "A");
    setRcdGroup("s1", b.id, "RCD 2");
    expect(circuits().map((c) => c.rcdType)).toEqual([undefined, undefined, undefined]);
    setRcdType("s1", d.id, "F");
    setRcdGroup("s1", d.id, "RCD 2");
    expect(circuits().map((c) => [c.rcdGroup, c.rcdType])).toEqual([["RCD 2", "F"], ["RCD 2", "F"], ["RCD 2", "F"]]);
  });
  it("przejście do nowego RCD zostawia typ poprzedniego, a zmiana nazwy RCD z jednym obwodem go zachowuje", () => {
    const [a, b] = ["A", "B"].map((n) => addCircuit("s1", n)!);
    for (const x of [a, b]) setRcdGroup("s1", x.id, "RCD 1");
    setRcdType("s1", a.id, "A");
    setRcdGroup("s1", b.id, "RCD 2");
    expect(circuits().map((c) => [c.rcdGroup, c.rcdType])).toEqual([["RCD 1", "A"], ["RCD 2", undefined]]);
    setRcdGroup("s1", a.id, "RCD 3");
    expect(circuits()[0]).toMatchObject({ rcdGroup: "RCD 3", rcdType: "A" });
  });
});
