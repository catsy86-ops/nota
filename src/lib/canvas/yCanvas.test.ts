import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { canvasUndoManager, createCanvas, deleteCanvas, listCanvases, patchNodes, readCanvas, removeNodes, renameCanvas, upsertEdges, upsertNodes } from "./yCanvas";
import type { CanvasNode } from "./model";

const text = (id: string, x = 0, y = 0): CanvasNode => ({ id, type: "text", text: id, x, y, width: 200, height: 100 });
const sync = (a: Y.Doc, b: Y.Doc) => { Y.applyUpdate(b, Y.encodeStateAsUpdate(a)); Y.applyUpdate(a, Y.encodeStateAsUpdate(b)); };

describe("kanwa w Yjs", () => {
  it("tworzy, listuje od najnowszej, zmienia nazwę i usuwa", () => {
    const doc = new Y.Doc();
    const a = createCanvas(doc, "Kotłownia", undefined, "k1", 1);
    createCanvas(doc, "  ", undefined, "k2", 2);
    renameCanvas(doc, a, "Kotłownia Kowalski", 3);
    expect(listCanvases(doc).map((c) => [c.id, c.name])).toEqual([["k1", "Kotłownia Kowalski"], ["k2", "Kanwa bez nazwy"]]);
    deleteCanvas(doc, "k2");
    expect(listCanvases(doc)).toHaveLength(1);
  });

  it("węzły i krawędzie: zapis, odczyt z walidacją, usunięcie węzła zabiera jego krawędzie", () => {
    const doc = new Y.Doc();
    const id = createCanvas(doc, "K", undefined, "k");
    upsertNodes(doc, id, [text("a"), text("b", 300), { id: "g", type: "group", label: "Etap 1", x: -20, y: -20, width: 600, height: 200 }]);
    upsertEdges(doc, id, [{ id: "e", fromNode: "a", toNode: "b", toEnd: "arrow" }]);
    const c = readCanvas(doc, id)!;
    expect(c.nodes.map((n) => n.id)).toEqual(["g", "a", "b"]); // grupa pod spodem
    expect(c.edges).toEqual([{ id: "e", fromNode: "a", toNode: "b", toEnd: "arrow" }]);
    removeNodes(doc, id, ["b"]);
    expect(readCanvas(doc, id)!.edges).toEqual([]);
  });

  it("przesunięcie na jednym urządzeniu i zmiana tekstu na drugim scalają się bez utraty", () => {
    const one = new Y.Doc();
    const two = new Y.Doc();
    const id = createCanvas(one, "K", { nodes: [text("a")], edges: [] }, "k");
    sync(one, two);
    patchNodes(one, id, [{ id: "a", fields: { x: 120, y: 40 } }]);
    patchNodes(two, id, [{ id: "a", fields: { text: "Zawór kulowy" } }]);
    sync(one, two);
    for (const d of [one, two]) expect(readCanvas(d, id)!.nodes[0]).toMatchObject({ x: 120, y: 40, text: "Zawór kulowy" });
  });

  it("nieznane pole nowszej wersji przeżywa zmianę w starszej (zasada 5 z dane-wersje.md)", () => {
    const doc = new Y.Doc();
    const id = createCanvas(doc, "K", { nodes: [text("a")], edges: [] }, "k");
    const node = (doc.getMap("canvases").get(id) as Y.Map<unknown>).get("nodes") as Y.Map<Y.Map<unknown>>;
    node.get("a")!.set("rotation", 15);
    upsertNodes(doc, id, [{ ...text("a"), text: "nowy" } as CanvasNode]);
    expect(node.get("a")!.get("rotation")).toBe(15);
  });

  it("Cofnij cofa własne zmiany, a zmiany z synchronizacji zostają", () => {
    const one = new Y.Doc();
    const two = new Y.Doc();
    const id = createCanvas(one, "K", { nodes: [text("a")], edges: [] }, "k");
    sync(one, two);
    const undo = canvasUndoManager(one, id)!;
    patchNodes(one, id, [{ id: "a", fields: { x: 500 } }]);
    patchNodes(two, id, [{ id: "a", fields: { text: "z drugiego" } }]);
    sync(one, two);
    undo.undo();
    expect(readCanvas(one, id)!.nodes[0]).toMatchObject({ x: 0, text: "z drugiego" });
    undo.redo();
    expect(readCanvas(one, id)!.nodes[0]).toMatchObject({ x: 500 });
  });
});

describe("kanwy w kopii zapasowej", () => {
  it("zrzut i scalenie: nowa kanwa powstaje, w istniejącej dochodzą tylko brakujące węzły, nic nie jest nadpisane", async () => {
    const { canvasesDump, mergeCanvasesDump } = await import("./yCanvas");
    const src = new Y.Doc();
    createCanvas(src, "Kotłownia", { nodes: [text("a"), text("b", 300)], edges: [{ id: "e", fromNode: "a", toNode: "b" }] }, "k1");
    const dump = JSON.parse(JSON.stringify(canvasesDump(src)));

    const dst = new Y.Doc();
    createCanvas(dst, "Kotłownia", { nodes: [{ ...text("a"), text: "moja wersja" } as CanvasNode], edges: [] }, "k1");
    expect(mergeCanvasesDump(dst, dump)).toBe(1);
    const merged = readCanvas(dst, "k1")!;
    expect(merged.nodes.find((n) => n.id === "a")).toMatchObject({ text: "moja wersja" });
    expect(merged.nodes.map((n) => n.id).sort()).toEqual(["a", "b"]);
    expect(merged.edges).toHaveLength(1);

    const fresh = new Y.Doc();
    expect(mergeCanvasesDump(fresh, dump)).toBe(1);
    expect(listCanvases(fresh)[0]).toMatchObject({ id: "k1", name: "Kotłownia", nodes: 2 });
    expect(mergeCanvasesDump(fresh, [{ id: "../zly", nodes: [] }, "śmieć"])).toBe(0);
  });
});

describe("subskrypcje kanw (przegląd: odczyt wszystkiego przy każdym ruchu)", () => {
  it("lista reaguje na dodanie, nazwę i usunięcie, ale nie na ruch karty; kanwa — tylko na swoje zmiany", async () => {
    const { observeCanvas, observeCanvasList } = await import("./yCanvas");
    const doc = new Y.Doc();
    const a = createCanvas(doc, "A", { nodes: [text("x")], edges: [] }, "a");
    let list = 0, one = 0;
    const offList = observeCanvasList(doc, () => list++);
    const offOne = observeCanvas(doc, a, () => one++);
    const b = createCanvas(doc, "B", undefined, "b");
    expect(list).toBe(1);
    patchNodes(doc, a, [{ id: "x", fields: { x: 40 } }]);
    expect(list).toBe(1);
    expect(one).toBe(1);
    renameCanvas(doc, b, "B2");
    expect(list).toBe(2);
    expect(one).toBe(1);
    deleteCanvas(doc, a);
    expect(one).toBe(2);
    offList(); offOne();
  });

  it("kopia przywraca datę założenia kanwy", async () => {
    const { mergeCanvasesDump } = await import("./yCanvas");
    const doc = new Y.Doc();
    mergeCanvasesDump(doc, [{ id: "k", name: "K", createdAt: 100, updatedAt: 500, nodes: [], edges: [] }]);
    expect(listCanvases(doc)[0]).toMatchObject({ createdAt: 100, updatedAt: 500 });
  });
});
