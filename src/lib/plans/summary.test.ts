import { describe, expect, it } from "vitest";
import { costLines } from "./costs";
import { buildSummary, pipeStatusLabel, shortageItems } from "./summary";
import { csvCell, summaryCsv, summaryFileName } from "./csv";
import type { DetectedSymbol, MaterialItem, PipeRoute } from "./model";

const route = (id: string, len: number, over: Partial<PipeRoute> = {}): PipeRoute => ({ id, system: "cold", diameterMm: 16, pts: [0, 0, len, 0], source: "manual", verified: true, at: 1, ...over });
const sym = (id: string, over: Partial<DetectedSymbol> = {}): DetectedSymbol => ({ id, type: "elbow", x: 0, y: 0, system: "cold", manual: false, verified: true, at: 1, ...over });
const cal = { a: { x: 0, y: 0 }, b: { x: 100, y: 0 }, meters: 1, at: 1 }; // 1 m = 100 px
const item: MaterialItem = { id: "i1", category: "armatura", description: "Zawór kulowy 1/2\"", quantity: 3, unit: "szt", verified: true, at: 1 };

describe("zestawienie materiałów (faza 7)", () => {
  it("grupuje rury po instalacji i średnicy, osobno potwierdzone, szacunkowe i do weryfikacji", () => {
    const s = buildSummary({
      routes: [route("a", 500), route("b", 250), route("c", 300, { diameterMm: 20 }), route("d", 1000, { estimate: true }), route("e", 700, { verified: false }), route("f", 200, { system: "hot" })],
      symbols: [], items: [], calibration: cal,
    });
    expect(s.pipes.confirmed.map((r) => [r.system, r.diameterMm, r.meters, r.routeIds])).toEqual([
      ["cold", 16, 7.5, ["a", "b"]], ["cold", 20, 3, ["c"]], ["hot", 16, 2, ["f"]],
    ]);
    expect(s.pipes.estimated.map((r) => r.meters)).toEqual([10]);
    expect(s.pipes.unverified.map((r) => r.routeIds)).toEqual([["e"]]);
    expect(s.pipes.noScale).toEqual([]);
  });

  it("bez skali: tylko piksele, metry null — nigdy wymyślone", () => {
    const s = buildSummary({ routes: [route("a", 500)], symbols: [], items: [], calibration: null });
    expect(s.hasScale).toBe(false);
    expect(s.pipes.noScale).toEqual([expect.objectContaining({ meters: null, pixels: 500 })]);
    expect(s.pipes.confirmed).toEqual([]);
    expect(shortageItems(s)).toEqual([]);
  });

  it("symbole: zatwierdzone w sztukach, niezatwierdzone osobno", () => {
    const s = buildSummary({ routes: [], symbols: [sym("1"), sym("2"), sym("3", { verified: false }), sym("4", { type: "tee" })], items: [], calibration: cal });
    expect(s.symbols.verified.map((r) => [r.type, r.count])).toEqual([["elbow", 2], ["tee", 1]]);
    expect(s.symbols.unverified.map((r) => [r.type, r.count])).toEqual([["elbow", 1]]);
  });

  it("do braków w Pracy idą tylko pozycje pewne: potwierdzone rury, zatwierdzone symbole i pozycje", () => {
    const s = buildSummary({
      routes: [route("a", 1234), route("d", 1000, { estimate: true }), route("e", 700, { verified: false })],
      symbols: [sym("1"), sym("2", { verified: false })], items: [item, { ...item, id: "i2", verified: false }], calibration: cal,
    });
    expect(shortageItems(s)).toEqual([
      { text: "Rura ZW Ø16", qty: "12,34 m" },
      { text: "Kolano ZW", qty: "1 szt." },
      { text: "Zawór kulowy 1/2\"", qty: "3 szt." },
    ]);
  });
});

describe("przewody i symbole elektryczne (E9)", () => {
  const cable = (id: string, len: number, over: Partial<PipeRoute> = {}): PipeRoute => ({ id, system: "power", cable: "Przewód YDYp 3×2,5", pts: [0, 0, len, 0], source: "manual", verified: true, at: 1, ...over });
  const data = {
    routes: [cable("a", 500), cable("b", 250), cable("c", 300, { cable: "Przewód YDYp 3×1,5" }), cable("d", 100, { cable: undefined })],
    symbols: [sym("1", { type: "socketDouble", system: undefined }), sym("2", { type: "socketDouble", system: undefined })], items: [], calibration: cal,
  };

  it("przewody sumują się według rodzaju, a symbole mają nazwę z katalogu", () => {
    expect(shortageItems(buildSummary(data))).toEqual([
      { text: "Przewód EL (bez rodzaju)", qty: "1,00 m" },
      { text: "Przewód YDYp 3×1,5", qty: "3,00 m" },
      { text: "Przewód YDYp 3×2,5", qty: "7,50 m" },
      { text: "Gniazdo podwójne", qty: "2 szt." },
    ]);
  });

  it("ten sam przewód w dwóch instalacjach albo innej pisowni to w brakach jedna pozycja z sumą", () => {
    const s = buildSummary({ ...data, routes: [cable("a", 500), cable("b", 250, { cable: "przewód ydyp 3×2,5" }), cable("c", 100, { system: "data" })], symbols: [], items: [{ ...item, description: "Przewód YDYp 3×2,5", quantity: 2, unit: "m" }] });
    expect(s.pipes.confirmed).toHaveLength(2);
    expect(shortageItems(s)).toEqual([{ text: "Przewód YDYp 3×2,5", qty: "10,50 m" }]);
  });

  it("nagłówek grupy zależy od zawartości, a cena przewodu od rodzaju", () => {
    const s = buildSummary(data);
    expect(pipeStatusLabel("confirmed", s.pipes.confirmed)).toBe("Przewody — pomiar potwierdzony");
    const mixed = buildSummary({ ...data, routes: [...data.routes, route("r", 100)] });
    expect(pipeStatusLabel("confirmed", mixed.pipes.confirmed)).toBe("Rury i przewody — pomiar potwierdzony");
    expect(costLines(s, { "przewod|przewód ydyp 3×2,5": 4 }).lines.find((l) => l.label === "Przewód YDYp 3×2,5")).toMatchObject({ qty: 7.5, cost: 30 });
    expect(summaryCsv(s, "P")).toContain("Symbole zatwierdzone;Gniazdo podwójne;Elektryczna;;2;szt;");
  });
});

describe("CSV zestawienia", () => {
  it("średnik, BOM, CRLF, przecinek dziesiętny", () => {
    const csv = summaryCsv(buildSummary({ routes: [route("a", 1234)], symbols: [], items: [], calibration: cal }), "Parter");
    expect(csv.startsWith("\uFEFFAnaliza;Parter\r\n")).toBe(true);
    expect(csv).toContain("Rury — pomiar potwierdzony;Rura ZW Ø16;Zimna woda;16;12,34;m;1 tras\r\n");
  });

  it("bez skali: jednostka px i uwaga", () => {
    const csv = summaryCsv(buildSummary({ routes: [route("a", 500)], symbols: [], items: [], calibration: null }), "P");
    expect(csv).toContain(";500;px;1 tras, plan bez skali — długość w pikselach");
  });

  it("ochrona przed formułami i cudzysłowy", () => {
    expect(csvCell("=HYPERLINK(\"x\")")).toBe("\"'=HYPERLINK(\"\"x\"\")\"");
    expect(csvCell("+48 600")).toBe("'+48 600");
    expect(csvCell("-5")).toBe("'-5");
    expect(csvCell("a;b")).toBe("\"a;b\"");
    expect(csvCell(2.5)).toBe("2,5");
    expect(summaryFileName("Dom: parter/łazienka")).toBe("Zestawienie - Dom parter łazienka.csv");
  });
});

describe("zamówienie z analizy (P8)", () => {
  it("nazwa i pozycje w liniach", async () => {
    const { planOrderText } = await import("./summary");
    expect(planOrderText("Parter", [{ text: "Rura Ø16 ZW", qty: "12,5 m" }, { text: "Zawór", qty: "3 szt." }])).toBe("Zamówienie — Parter:\n• Rura Ø16 ZW: 12,5 m\n• Zawór: 3 szt.");
  });
});
