import { describe, expect, it } from "vitest";
import { cleanCanvas, cleanUrl, fromJsonCanvas, toJsonCanvas, type CanvasData } from "./model";

let seq = 0;
const newId = () => `id${++seq}`;
const notes = [{ id: "n-1", title: "Rury PEX" }, { id: "n-2", title: "Zakupy" }];

describe("model kanwy (JSON Canvas 1.0)", () => {
  it("odrzuca węzły o złym kształcie, powtórzone id i krawędzie do nieistniejących węzłów", () => {
    const c = cleanCanvas({
      nodes: [
        { id: "a", type: "text", text: "Start", x: 1.6, y: -2, width: 10, height: 99999999 },
        { id: "a", type: "text", text: "duplikat" },
        { id: "b", type: "link", url: "javascript:alert(1)" },
        { id: "c", type: "note", noteId: "n-1" },
        { id: "d", type: "wideo" },
        { id: "bad id!", type: "text", text: "x" },
      ],
      edges: [{ id: "e1", fromNode: "a", toNode: "c", toEnd: "arrow", fromSide: "bok" }, { id: "e2", fromNode: "a", toNode: "zz" }, { id: "e3", fromNode: "a", toNode: "a" }],
    });
    expect(c.nodes).toEqual([
      { id: "a", type: "text", text: "Start", x: 2, y: -2, width: 40, height: 20_000 },
      { id: "c", type: "note", noteId: "n-1", x: 0, y: 0, width: 260, height: 140 },
    ]);
    expect(c.edges).toEqual([{ id: "e1", fromNode: "a", toNode: "c", toEnd: "arrow" }]);
  });

  it("link tylko http(s)", () => {
    expect(cleanUrl("https://kan-therm.com/pl")).toBe("https://kan-therm.com/pl");
    expect(cleanUrl("data:text/html,x")).toBeNull();
    expect(cleanUrl("nie adres")).toBeNull();
  });

  it("eksport: węzeł notatki staje się plikiem Tytuł.md, usunięta notatka tekstem; import wraca do notatki", () => {
    const data: CanvasData = {
      nodes: [
        { id: "a", type: "note", noteId: "n-1", x: 0, y: 0, width: 260, height: 140, color: "4" },
        { id: "b", type: "note", noteId: "znikła", x: 300, y: 0, width: 260, height: 140 },
        { id: "g", type: "group", label: "Budowa", x: -20, y: -40, width: 640, height: 220 },
      ],
      edges: [{ id: "e", fromNode: "a", toNode: "b", toEnd: "arrow", label: "potem" }],
    };
    const json = toJsonCanvas(data, notes);
    const parsed = JSON.parse(json);
    expect(parsed.nodes[0]).toEqual({ id: "a", type: "file", file: "Rury PEX.md", x: 0, y: 0, width: 260, height: 140, color: "4" });
    expect(parsed.nodes[1]).toMatchObject({ type: "text", text: "(notatka usunięta)" });

    const back = fromJsonCanvas(json, notes, newId);
    expect(back.nodes[0]).toMatchObject({ type: "note", noteId: "n-1", color: "4" });
    expect(back.nodes[2]).toMatchObject({ type: "group", label: "Budowa" });
    expect(back.edges).toHaveLength(1);
    expect(back.edges[0]).toMatchObject({ fromNode: back.nodes[0].id, toNode: back.nodes[1].id, label: "potem" });
  });

  it("import z Obsidiana: plik z podkatalogu po tytule, obraz jako tekst, nowe id", () => {
    const obsidian = JSON.stringify({ nodes: [
      { id: "x1", type: "file", file: "Projekty/zakupy.md", x: 10, y: 20, width: 400, height: 300 },
      { id: "x2", type: "file", file: "zdjecia/kotlownia.png", x: 0, y: 0, width: 200, height: 200 },
      { id: "x3", type: "text", text: "**Uwaga**", x: 0, y: 400, width: 250, height: 60 },
    ], edges: [{ id: "y1", fromNode: "x1", fromSide: "right", toNode: "x3", toSide: "left" }] });
    const c = fromJsonCanvas(obsidian, notes, newId);
    expect(c.nodes.map((n) => n.type)).toEqual(["note", "text", "text"]);
    expect(c.nodes[0]).toMatchObject({ noteId: "n-2" });
    expect(c.nodes[1]).toMatchObject({ text: "zdjecia/kotlownia.png" });
    expect(c.nodes.every((n) => !n.id.startsWith("x"))).toBe(true);
    expect(c.edges[0]).toMatchObject({ fromSide: "right", toSide: "left" });
  });

  it("zepsuty plik daje pustą kanwę", () => {
    expect(fromJsonCanvas("{nie json", notes, newId)).toEqual({ nodes: [], edges: [] });
  });
});
