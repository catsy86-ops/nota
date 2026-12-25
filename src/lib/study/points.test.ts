import { describe, it, expect } from "vitest";
import * as Y from "yjs";
import { cleanPoint, newPoint, pendingAt, pointPhotoPairs, pointStage, pointsProgress, sidesLabel, sidesName, toggleStep, type WaterPoint } from "./points";
import { createYPoints } from "./yPoints";
import { HEIGHTS } from "./content";
import { tradePack } from "./trades/registry";

const pt = (over: Partial<WaterPoint> = {}): WaterPoint => ({ id: "p1", room: "r1", type: "umywalka", sides: ["z", "c", "k"], height: 58, steps: {}, order: 1, ...over });

describe("punkty w pomieszczeniach (H2.1)", () => {
  it("wysokości typów są tylko z tabeli G-HEAT", () => {
    const g = new Set(HEIGHTS.map((h) => h.water));
    for (const t of tradePack().points.types) if (t.height !== null) expect(g.has(t.height), t.label).toBe(true);
    expect(newPoint("a", "r", "zlew", 0)).toMatchObject({ sides: ["z", "c", "k"], height: 48 });
    expect(newPoint("a", "r", "zmywarka", 0).height).toBeUndefined();
  });

  it("toggleStep: zaznacza do kratki włącznie, cofnięcie zdejmuje ją i późniejsze; daty zostają", () => {
    let p = toggleStep(pt(), 1, 100);
    expect(p.steps).toEqual({ podejscie: 100, proba: 100 });
    p = toggleStep(p, 2, 200);
    expect(p.steps).toEqual({ podejscie: 100, proba: 100, montaz: 200 });
    expect(pointStage(p)).toBe(3);
    p = toggleStep(p, 1, 300);
    expect(p.steps).toEqual({ podejscie: 100 });
    p = toggleStep(p, 0, 400);
    expect(p.steps).toEqual({});
  });

  it("cleanPoint: kroki bez dziur, strony w kolejności, zły typ → „Inny”, wysokość w zakresie", () => {
    expect(cleanPoint({ ...pt(), steps: { proba: 5 } })!.steps).toEqual({});
    expect(cleanPoint({ ...pt(), sides: ["k", "x", "z"] })!.sides).toEqual(["z", "k"]);
    expect(cleanPoint({ ...pt(), type: "?" })!.type).toBe("inny");
    expect(cleanPoint({ ...pt(), height: 999 })!.height).toBe(300);
    expect(cleanPoint({ ...pt(), room: "" })).toBeNull();
  });

  it("postęp: gotowe = po białym montażu; do podejścia = bez kroków", () => {
    const list = [pt({ id: "a", steps: { podejscie: 1, proba: 1, montaz: 1 } }), pt({ id: "b", steps: { podejscie: 1 } }), pt({ id: "c" }), pt({ id: "d" })];
    expect(pointsProgress(list)).toEqual({ done: 1, total: 4 });
    expect(pendingAt(list, "podejscie")).toBe(2);
    expect(pendingAt(list, "proba")).toBe(1);
  });
});

describe("punkty w Yjs (H2.1)", () => {
  const room = { id: "r1", name: "Łazienka", order: 1 };

  it("pomieszczenie z punktami, odhaczenie, usunięcie pomieszczenia zabiera punkty", () => {
    const s = createYPoints(new Y.Doc());
    expect(s.addRoom("site", room, [pt()])).toBe(true);
    expect(s.get("site").points).toHaveLength(1);
    s.savePoint("site", toggleStep(s.get("site").points[0], 0, 5));
    expect(pointStage(s.get("site").points[0])).toBe(1);
    expect(s.get("inna").rooms).toEqual([]);
    expect(s.removeRoom("site", "r1")?.points).toHaveLength(1);
    expect(s.get("site")).toEqual({ rooms: [], points: [] });
  });

  it("dwa telefony odhaczające różne punkty scalają się bez strat", () => {
    const a = new Y.Doc(), b = new Y.Doc();
    const sa = createYPoints(a), sb = createYPoints(b);
    sa.addRoom("site", room, [pt({ id: "p1" }), pt({ id: "p2" })]);
    Y.applyUpdate(b, Y.encodeStateAsUpdate(a));
    sa.savePoint("site", toggleStep(sa.get("site").points[0], 0, 1));
    sb.savePoint("site", toggleStep(sb.get("site").points[1], 1, 2));
    Y.applyUpdate(b, Y.encodeStateAsUpdate(a));
    Y.applyUpdate(a, Y.encodeStateAsUpdate(b));
    expect(sa.get("site").points.map(pointStage)).toEqual([1, 2]);
    expect(sb.get("site").points.map(pointStage)).toEqual([1, 2]);
  });

  it("punkt bez pomieszczenia nie jest pokazywany; kopia scala bez nadpisywania", () => {
    const s = createYPoints(new Y.Doc());
    expect(s.savePoint("site", pt())).toBe(false);
    s.addRoom("site", room, [pt()]);
    const dump = JSON.parse(JSON.stringify(s.dump()));
    const t = createYPoints(new Y.Doc());
    t.addRoom("site", room, [pt({ steps: { podejscie: 9 } })]);
    t.mergeDump(dump);
    expect(pointStage(t.get("site").points[0])).toBe(1);
    const empty = createYPoints(new Y.Doc());
    empty.mergeDump(dump);
    expect(empty.get("site").points).toHaveLength(1);
  });
});

describe("zdjęcie punktu (H2.3)", () => {
  it("podpis: pomieszczenie, typ, wysokość; bez wysokości bez cm", async () => {
    const { pointCaption } = await import("./points");
    expect(pointCaption("Łazienka parter", pt())).toBe("Łazienka parter · Umywalka · 58 cm");
    expect(pointCaption("Kuchnia", pt({ type: "zmywarka", height: undefined }))).toBe("Kuchnia · Zmywarka");
  });

  it("najnowsze zdjęcie punktu z wpisów", async () => {
    const { latestPointPhotos } = await import("./points");
    const m = latestPointPhotos([
      { at: 1, point: "p1", images: ["a"] },
      { at: 3, point: "p1", images: ["b", "c"] },
      { at: 2, point: "p1", images: ["d"] },
      { at: 4, images: ["e"] },
    ]);
    expect([...m]).toEqual([["p1", "c"]]);
  });
});

describe("co zostało na punktach (H2.2)", () => {
  it("liczy punkty na każdym kroku, pomija zera; wszystko gotowe → null", async () => {
    const { pointsTodo } = await import("./points");
    const list = [pt({ id: "a" }), pt({ id: "b" }), pt({ id: "c", steps: { podejscie: 1 } }), pt({ id: "d", steps: { podejscie: 1, proba: 1, montaz: 1 } })];
    expect(pointsTodo(list)).toBe("2 do podejścia · 1 do próby");
    expect(pointsTodo([list[3]])).toBeNull();
    expect(pointsTodo([])).toBeNull();
  });
});

describe("pary „przed i po” punktu (P2.5)", () => {
  const shot = (point: string, at: number, ...images: string[]) => ({ point, at, images });
  it("przed = ostatnie zdjęcie sprzed montażu, po = ostatnie od montażu; bez montażu albo bez jednej strony — brak pary", () => {
    const points = [
      { id: "u", type: "umywalka", steps: { podejscie: 10, proba: 20, montaz: 100 } },
      { id: "w", type: "umywalka", steps: { podejscie: 10 } },
      { id: "z", type: "umywalka", steps: { podejscie: 10, proba: 20, montaz: 100 } },
    ];
    const pairs = pointPhotoPairs([
      shot("u", 5, "u1"), shot("u", 50, "u2a", "u2b"), shot("u", 100, "u3"), shot("u", 150, "u4"),
      shot("w", 5, "w1"), shot("w", 500, "w2"),
      shot("z", 5, "z1"),
      { at: 120, images: ["bez-punktu"] },
    ], points);
    expect([...pairs.keys()]).toEqual(["u"]);
    expect(pairs.get("u")).toEqual({ before: { ref: "u2b", at: 50 }, after: { ref: "u4", at: 150 } });
  });

  it("elektryk: dzieli osprzęt, nie pomiar; „Inny” idzie za branżą budowy", () => {
    const steps = { podejscie: 10, proba: 100 };
    const journal = [shot("g", 50, "g1"), shot("g", 120, "g2"), shot("i", 50, "i1"), shot("i", 120, "i2")];
    const points = [{ id: "g", type: "el-gniazdo", steps }, { id: "i", type: "inny", steps }];
    expect([...pointPhotoPairs(journal, points, "elektryk").keys()]).toEqual(["g", "i"]);
    expect([...pointPhotoPairs(journal, points).keys()]).toEqual(["g"]);
  });
});

describe("podłączenia punktu", () => {
  it("skrót „Z C K” i pełne nazwy dla czytnika", () => {
    expect(sidesLabel(["z", "c", "k"])).toBe("Z C K");
    expect(sidesName(["z", "k"])).toBe("zimna woda, kanalizacja");
  });
});

describe("punkty innej branży w dokumencie", () => {
  it("odhaczenie punktu na drugim telefonie nie gubi rodzaju", () => {
    const doc = new Y.Doc();
    const a = createYPoints(doc);
    a.addRoom("s1", { id: "r1", name: "Salon", order: 1 }, [newPoint("p1", "r1", "el-swiatlo", 0)]);
    const raw = doc.toJSON();
    expect(JSON.stringify(raw)).toContain("el-swiatlo");
    const back = createYPoints(new Y.Doc());
    // Kopia też niesie rodzaj w `kind`: starsza wersja przywróci „Inny”, ale nie zgubi, co to było.
    expect(a.dump().sites.s1.points[0]).toMatchObject({ type: "inny", kind: "el-swiatlo" });
    back.mergeDump(JSON.parse(JSON.stringify(a.dump())));
    expect(back.get("s1").points[0].type).toBe("el-swiatlo");
  });
});
