import { describe, it, expect } from "vitest";
import * as Y from "yjs";
import { tradePack } from "./trades/registry";
import { applyKit, cleanKit, DEFAULT_KITS, estimateFromPoints, kitSummary, type Kit } from "./kits";
import { createYKits } from "./yKits";
import { catalogFittings, catalogPipes, SYSTEMS } from "./catalog";
import { fittingKey } from "./fittings";

const kit = (over: Partial<Kit> = {}): Kit => ({
  id: "k1", name: "Umywalka", fittings: [{ name: "Kolano 16", qty: 2 }], pipes: [{ name: "Rura PEX 16×2", cm: 150 }], ...over,
});

describe("zestawy materiału (H1.2)", () => {
  it("cleanKit: bez nazwy albo bez pozycji → null; pozycje czyszczone", () => {
    expect(cleanKit(kit({ name: "  " }))).toBeNull();
    expect(cleanKit(kit({ fittings: [], pipes: [] }))).toBeNull();
    expect(cleanKit({ ...kit(), fittings: [{ name: "Kolano 16", qty: 0 }] })).toEqual({ ...kit(), fittings: [] });
    expect(cleanKit("x")).toBeNull();
  });

  it("applyKit: ta sama nazwa dokłada sztuki i centymetry, nowe pozycje na koniec", () => {
    const out = applyKit([{ name: "kolano 16", qty: 1 }, { name: "", qty: 1 }], [{ name: "Rura PEX 16×2", cm: 100 }], kit({ fittings: [{ name: "Kolano 16", qty: 2 }, { name: "Trójnik 16", qty: 1 }] }));
    expect(out.fittings).toEqual([{ name: "kolano 16", qty: 3 }, { name: "", qty: 1 }, { name: "Trójnik 16", qty: 1 }]);
    expect(out.pipes).toEqual([{ name: "Rura PEX 16×2", cm: 250 }]);
  });

  it("kitSummary: sztuki i metry", () => {
    expect(kitSummary(kit())).toBe("2 szt. · 1,5 m rur");
    expect(kitSummary(kit({ pipes: [] }))).toBe("2 szt.");
  });

  it("przykładowe zestawy używają nazw z katalogu (sumy i ceny pasują)", () => {
    const known = new Set(SYSTEMS.flatMap((s) => [...catalogPipes(s.id), ...s.sizes.flatMap((size) => catalogFittings(s.id, size))]).map(fittingKey));
    for (const k of DEFAULT_KITS) {
      expect(cleanKit(k)).toEqual(k);
      for (const n of [...k.fittings, ...k.pipes].map((x) => x.name)) expect(known.has(fittingKey(n)), n).toBe(true);
    }
  });
});

describe("zestawy w Yjs (H1.2)", () => {
  it("na start przykładowe; pierwsza zmiana przyjmuje je jako własne", () => {
    const s = createYKits(new Y.Doc());
    expect(s.get()).toMatchObject({ own: false });
    expect(s.get().kits.map((k) => k.id)).toEqual(DEFAULT_KITS.map((k) => k.id));
    expect(s.save(kit({ id: "k-moj" }))).toBe(true);
    expect(s.get().own).toBe(true);
    expect(s.get().kits.map((k) => k.id)).toEqual([...DEFAULT_KITS.map((k) => k.id), "k-moj"]);
    expect(s.remove("kit-wc")?.id).toBe("kit-wc");
    expect(s.get().kits.map((k) => k.id)).not.toContain("kit-wc");
  });

  it("dwa telefony zmieniające różne zestawy scalają się bez strat", () => {
    const a = new Y.Doc(), b = new Y.Doc();
    const ka = createYKits(a), kb = createYKits(b);
    ka.save(kit({ id: "ka", name: "A" }));
    kb.save(kit({ id: "kb", name: "B" }));
    Y.applyUpdate(b, Y.encodeStateAsUpdate(a));
    Y.applyUpdate(a, Y.encodeStateAsUpdate(b));
    const ids = (s: ReturnType<typeof createYKits>) => s.get().kits.map((k) => k.id).sort();
    expect(ids(ka)).toEqual(ids(kb));
    expect(ids(ka)).toEqual(expect.arrayContaining(["ka", "kb"]));
  });

  it("kopia: zrzut i scalenie bez nadpisywania istniejących", () => {
    const src = createYKits(new Y.Doc());
    src.save(kit({ id: "k-z-kopii", name: "Z kopii" }));
    const dst = createYKits(new Y.Doc());
    dst.save(kit({ id: "k-z-kopii", name: "Tutaj zmieniony" }));
    dst.mergeDump(JSON.parse(JSON.stringify(src.dump())));
    expect(dst.get().kits.find((k) => k.id === "k-z-kopii")?.name).toBe("Tutaj zmieniony");
    const empty = createYKits(new Y.Doc());
    empty.mergeDump(src.dump());
    expect(empty.get().kits.some((k) => k.id === "k-z-kopii")).toBe(true);
    // Przykładowa lista w kopii (own: false) nic nie zmienia.
    const fresh = createYKits(new Y.Doc());
    fresh.mergeDump(createYKits(new Y.Doc()).dump());
    expect(fresh.get().own).toBe(false);
  });
});

describe("szacunek materiału z punktów (H2.5)", () => {
  it("cleanKit zostawia tylko znane typy punktów, w stałej kolejności", () => {
    const k = cleanKit({ id: "k", name: "X", fittings: [{ name: "Kolano 16", qty: 1 }], pipes: [], forPoints: ["wanna", "nieznany", "umywalka"] });
    expect(k?.forPoints).toEqual(["umywalka", "wanna"]);
    expect(cleanKit({ id: "k", name: "X", fittings: [{ name: "Kolano 16", qty: 1 }], pipes: [] })).not.toHaveProperty("forPoints");
  });

  it("łazienka z przykładowych zestawów: umywalka i WC policzone, prysznic i pralka bez zestawu", () => {
    const est = estimateFromPoints([{ type: "umywalka" }, { type: "wc-stelaz" }, { type: "prysznic" }, { type: "pralka" }, { type: "umywalka" }], DEFAULT_KITS);
    expect(est.covered).toBe(3);
    expect(est.uncovered).toEqual([{ type: "prysznic", count: 1 }, { type: "pralka", count: 1 }]);
    expect(est.fittings.find((f) => f.name === "Kolano naścienne 16")?.qty).toBe(5);
    expect(est.pipes.find((p) => p.name === "Rura PEX 16×2")?.cm).toBe(750);
  });

  it("duża budowa: suma przewodu nie urywa się na limicie wpisu, a przewód obwodu zastępuje przewód zestawu", () => {
    const kits = tradePack("elektryk").kits;
    const many = estimateFromPoints(Array.from({ length: 200 }, () => ({ type: "el-gniazdo" })), kits);
    expect(many.pipes).toEqual([{ name: "Przewód YDYp 3×2,5", cm: 160_000 }]);
    const wired = estimateFromPoints([{ type: "el-gniazdo", circuit: "a" }, { type: "el-gniazdo", circuit: "b" }, { type: "el-gniazdo" }], kits, (id) => (id === "a" ? "Przewód YDYp 5×2,5" : undefined));
    expect(wired.pipes).toEqual([{ name: "Przewód YDYp 5×2,5", cm: 800 }, { name: "Przewód YDYp 3×2,5", cm: 1600 }]);
  });

  it("przewód oświetlenia nie zastępuje czterożyłowego przy schodowym ani skrętki, a przy płycie decyduje obwód", () => {
    const names = (type: string, cable: string) => estimateFromPoints([{ type, circuit: "a" }], tradePack("elektryk").kits, () => cable).pipes.map((p) => p.name);
    expect(names("el-swiatlo", "Przewód YDY 3×1,5")).toEqual(["Przewód YDY 3×1,5"]);
    expect(names("el-schodowy", "Przewód YDY 3×1,5")).toEqual(["Przewód YDYp 4×1,5"]);
    expect(names("el-domofon", "Przewód YDY 3×1,5")).toEqual(["Skrętka U/UTP kat. 6"]);
    expect(names("el-plyta", "Przewód YDY 3×2,5")).toEqual(["Przewód YDY 3×2,5"]);
  });

  it("każdy rodzaj punktu elektryka poza ładowarką i „Innym” ma zestaw z nazwami z katalogu", () => {
    const pack = tradePack("elektryk");
    expect(estimateFromPoints(pack.points.types.map((t) => ({ type: t.id })), pack.kits).uncovered.map((u) => u.type)).toEqual(["el-ladowarka", "inny"]);
    const known = new Set([...pack.material.pieceGroups!, ...pack.material.lengthGroups!].flatMap((g) => g.items));
    for (const k of pack.kits) {
      expect(cleanKit(k)).toEqual(k);
      for (const x of [...k.fittings, ...k.pipes]) expect(known.has(x.name), x.name).toBe(true);
    }
  });
});

describe("zestawy branż w dokumencie", () => {
  it("zestawy: każda branża ma swoją listę i swój start, kopia niesie obie", () => {
    const kits = createYKits(new Y.Doc());
    expect(kits.get("hydraulik").own).toBe(false);
    kits.save({ id: "k1", trade: "elektryk", name: "Moje gniazdo", fittings: [{ name: "Gniazdo pojedyncze", qty: 1 }], pipes: [], forPoints: ["el-gniazdo"] });
    expect(kits.get("elektryk").kits.map((k) => k.id)).toContain("k1");
    expect(kits.get("elektryk").own).toBe(true);
    expect(kits.get("hydraulik").own).toBe(false);
    const copy = createYKits(new Y.Doc());
    expect(kits.dump().kits.find((k) => k.id === "k1")).toMatchObject({ kinds: ["el-gniazdo"] });
    copy.mergeDump(JSON.parse(JSON.stringify(kits.dump())));
    expect(copy.get("elektryk")).toEqual(kits.get("elektryk"));
    expect(copy.get("hydraulik").own).toBe(false);
  });
});
