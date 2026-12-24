import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { MODEL_FILES } from "./model";
import type { Note } from "@/lib/types/note";
import { centroid, confidentHits, meanPoolNormalize, rrf, topNotes } from "./vectors";
import { chunkText, embeddable, notePassages, CHUNK_CHARS, MAX_CHUNKS } from "./passages";
import { plainText } from "@/lib/plainText";
import { fnv1a } from "@/lib/fnv1a";
import { appendWikiLink, linkedTitles, voteFromNeighbours } from "./suggestions";

const note = (id: string, extra: Partial<Note> = {}): Note => ({
  id, title: id, content: "", color: "default", pinned: false, archived: false, trashed: false, trashedAt: null,
  labels: [], reminder: null, priority: "none", images: [], checklist: [], folderId: null, order: 0, createdAt: 0, updatedAt: 0,
  ...extra,
});

const unit = (...xs: number[]) => {
  const n = Math.hypot(...xs);
  return Float32Array.from(xs.map((x) => x / n));
};

describe("vectors", () => {
  it("meanPoolNormalize: średnia tylko po tokenach z maską, wynik długości 1", () => {
    // batch 2, tokens 2, dims 2; drugi wiersz ma padding na drugim tokenie (inna wartość, która nie może się liczyć)
    const hidden = [1, 0, 3, 0, 0, 2, 99, 99];
    const [a, b] = meanPoolNormalize(hidden, [1, 1, 1, 0], 2, 2, 2);
    expect([...a]).toEqual([1, 0]);
    expect([...b]).toEqual([0, 1]);
  });

  it("topNotes: wynik notatki to najlepszy fragment, pomija `skip`", () => {
    const q = unit(1, 0);
    const notes: [string, Float32Array][] = [
      ["a", Float32Array.from([...unit(0, 1), ...unit(1, 0.1)])],
      ["b", unit(1, 1)],
      ["self", unit(1, 0)],
    ];
    const res = topNotes(q, notes, 5, (id) => id === "self");
    expect(res.map((r) => r.id)).toEqual(["a", "b"]);
    expect(res[0].score).toBeGreaterThan(0.99);
  });

  it("topNotes: k najlepszych jak przy pełnym sortowaniu, remis po id; k = 0 → pusto", () => {
    const q = unit(1, 0);
    // Wyniki z małego zbioru wartości, żeby były remisy; kolejność wejścia pomieszana.
    const notes: [string, Float32Array][] = Array.from({ length: 60 }, (_, i) => [`n${(i * 37) % 60}`, Float32Array.from([(i * 7) % 5, 0])]);
    const full = notes.map(([id, v]) => ({ id, score: v[0] })).sort((a, b) => b.score - a.score || (a.id < b.id ? -1 : 1));
    for (const k of [1, 3, 10, 60, 100]) expect(topNotes(q, notes, k)).toEqual(full.slice(0, k));
    expect(topNotes(q, notes, 0)).toEqual([]);
    expect(topNotes(q, notes, Number.NaN)).toEqual([]);
    expect(topNotes(q, notes, -1)).toEqual([]);
  });

  it("topNotes: wektor z NaN nie blokuje lepszych trafień", () => {
    const notes: [string, Float32Array][] = [["zly", Float32Array.from([Number.NaN, 0])], ["slaby", unit(1, 3)], ["mocny", unit(1, 0)]];
    expect(topNotes(unit(1, 0), notes, 2).map((r) => r.id)).toEqual(["mocny", "slaby"]);
  });

  it("centroid: średnia fragmentów, znormalizowana; pusta notatka → null", () => {
    const c = centroid(Float32Array.from([...unit(1, 0), ...unit(0, 1)]), 2)!;
    expect(c[0]).toBeCloseTo(Math.SQRT1_2);
    expect(centroid(new Float32Array(0), 2)).toBeNull();
  });

  it("rrf: wspólne trafienia wyżej, remis wygrywa pierwsza lista", () => {
    expect(rrf([["a", "b"], ["c", "b"]])).toEqual(["b", "a", "c"]);
    expect(rrf([["x"], ["y"]])).toEqual(["x", "y"]);
  });

  it("confidentHits: próg i odległość od najlepszego", () => {
    const hits = [{ id: "a", score: 0.9 }, { id: "b", score: 0.87 }, { id: "c", score: 0.85 }, { id: "d", score: 0.79 }];
    expect(confidentHits(hits).map((h) => h.id)).toEqual(["a", "b"]);
    expect(confidentHits([{ id: "x", score: 0.7 }])).toEqual([]);
    expect(confidentHits([])).toEqual([]);
  });
});

describe("passages", () => {
  it("notatki prywatne i z kosza nie dają fragmentów", () => {
    expect(embeddable(note("a"))).toBe(true);
    expect(notePassages(note("p", { locked: true, title: "", content: "" }), "t")).toBeNull();
    expect(notePassages(note("v", { vault: "v1.x.y", content: "tajne" }), "t")).toBeNull();
    expect(notePassages(note("k", { trashed: true, content: "w koszu" }), "t")).toBeNull();
  });

  it("fragment ma tytuł i treść bez znaczników Markdown (prefiks e5 dokłada Worker)", () => {
    const p = notePassages(note("a", { title: "Grzejnik", content: "## Odpowietrzanie\n\n**Odkręć** [[Zawór|zawór]] ![x](y.png)", labels: ["dom"] }), "t")!;
    expect(p.passages).toHaveLength(1);
    expect(p.passages[0]).toBe("Grzejnik\nOdpowietrzanie\n\nOdkręć zawór\n\n#dom");
  });

  it("odcisk zależy od treści i znacznika modelu", () => {
    const a = notePassages(note("a", { content: "x" }), "m1")!;
    expect(notePassages(note("a", { content: "x", updatedAt: 5 }), "m1")!.fp).toBe(a.fp);
    expect(notePassages(note("a", { content: "y" }), "m1")!.fp).not.toBe(a.fp);
    expect(notePassages(note("a", { content: "x" }), "m2")!.fp).not.toBe(a.fp);
  });

  it("pusta notatka bez tytułu → brak; sam tytuł → jeden fragment", () => {
    expect(notePassages(note("a", { title: "" }), "t")).toBeNull();
    expect(notePassages(note("a", { title: "Tylko tytuł" }), "t")!.passages).toEqual(["Tylko tytuł"]);
  });

  it("chunkText: akapity sklejane do limitu, długi akapit cięty, najwyżej MAX_CHUNKS", () => {
    const para = "Zdanie numer jeden. ".repeat(10).trim();
    const chunks = chunkText(Array(40).fill(para).join("\n\n"));
    expect(chunks.length).toBe(MAX_CHUNKS);
    for (const c of chunks) expect(c.length).toBeLessThanOrEqual(CHUNK_CHARS);
    const long = chunkText("a".repeat(CHUNK_CHARS * 2 + 5));
    expect(long.every((c) => c.length <= CHUNK_CHARS)).toBe(true);
  });

  it("plainText: niedomknięte nawiasy w 64 KB nie blokują wątku (bez skanowania kwadratowego)", () => {
    for (const bad of ["[".repeat(65_536), "[[".repeat(32_768), "<".repeat(65_536), "![".repeat(32_768), "](".repeat(32_768)]) {
      const t0 = performance.now();
      plainText(bad);
      notePassages(note("x", { content: bad }), "t");
      expect(performance.now() - t0).toBeLessThan(500);
    }
  });

  it("plainText i pomocnicze", () => {
    expect(plainText("- [x] zrobione\n1. pierwszy\n> cytat")).toBe("zrobione\npierwszy\ncytat");
    expect(fnv1a("abc")).toMatch(/^[0-9a-f]{8}$/);
  });
});

describe("model", () => {
  it("silnik WASM w node_modules ma sumę i rozmiar z `MODEL_FILES` (aktualizacja onnxruntime-web = nowe wartości)", () => {
    const wasm = MODEL_FILES.find((f) => f.key === "wasm")!;
    const bytes = readFileSync(resolve(process.cwd(), "node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm"));
    expect(bytes.length).toBe(wasm.bytes);
    expect(createHash("sha256").update(bytes).digest("hex")).toBe(wasm.sha256);
  });
});

describe("suggestions", () => {
  it("linkedTitles i appendWikiLink", () => {
    expect(linkedTitles("zob. [[Plan budowy|plan]]").has("plan budowy")).toBe(true);
    expect(linkedTitles("zob. Plan budowy").size).toBe(0);
    expect(appendWikiLink("treść  \n", " Plan ")).toBe("treść\n\n[[Plan]]");
    expect(appendWikiLink("", "Plan")).toBe("[[Plan]]");
  });

  it("voteFromNeighbours: dwóch zgodnych sąsiadów albo jeden bardzo bliski", () => {
    const byId = new Map([
      ["a", { labels: ["budowa", "hydraulika"], folderId: "f1" }],
      ["b", { labels: ["budowa"], folderId: "f1" }],
      ["c", { labels: ["zakupy"], folderId: "f2" }],
      ["d", { labels: ["daleko"], folderId: "f3" }],
    ]);
    const v = voteFromNeighbours([
      { id: "a", score: 0.88 }, { id: "b", score: 0.86 }, { id: "c", score: 0.85 }, { id: "d", score: 0.7 },
    ], byId);
    expect(v.labels.map((l) => l.value)).toEqual(["budowa"]);
    expect(v.folderId).toBe("f1");
    const strong = voteFromNeighbours([{ id: "c", score: 0.93 }], byId);
    expect(strong.labels.map((l) => l.value)).toEqual(["zakupy"]);
    expect(voteFromNeighbours([{ id: "c", score: 0.85 }], byId)).toEqual({ labels: [], folderId: null });
  });
});
