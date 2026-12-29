import { Blob as NodeBlob } from "node:buffer";
import { beforeEach, describe, expect, it, vi } from "vitest";

const used = vi.hoisted(() => ({ set: new Set<string>() }));
vi.mock("@/lib/fileCleanup", () => ({ gcInputs: async () => ({ used: used.set, keep: () => false }) }));

import { buildZip } from "@/lib/exportZip";
import { imageStore } from "@/lib/imageStore";
import { listZip } from "@/lib/import/zip";
import { sha256Hex } from "@/lib/sha256";
import { PHOTO_PARTS_VERSION, buildPhotoPart, countMissingFiles, importPhotoPart, planPhotoParts, splitParts } from "./photoParts";

const bytes = (seed: number, size = 100) => Uint8Array.from({ length: size }, (_, i) => (seed * 31 + i) % 256);
const enc = (v: unknown) => new TextEncoder().encode(JSON.stringify(v));
const zipBlob = (entries: { name: string; data: Uint8Array }[]) => new Blob([buildZip(entries) as Uint8Array<ArrayBuffer>]);
const manifest = (over: object = {}) => ({ name: "notki-zdjecia.json", data: enc({ kind: "notki-zdjecia", version: PHOTO_PARTS_VERSION, types: {}, ...over }) });

// jsdom nie ma `Blob.arrayBuffer`.
beforeEach(() => { vi.stubGlobal("Blob", NodeBlob); vi.restoreAllMocks(); used.set = new Set(); });

describe("podział", () => {
  const f = (hash: string, size: number) => ({ hash, type: "image/jpeg", size });
  it("nie przekracza limitu i niczego nie gubi", () => {
    const parts = splitParts([f("a", 40), f("b", 60), f("c", 1), f("d", 250), f("e", 5)], 100);
    expect(parts.map((p) => p.files.map((x) => x.hash).join(""))).toEqual(["ab", "c", "d", "e"]);
  });
  it("bez plików nie ma części", () => expect(splitParts([])).toEqual([]));
});

describe("zapis i wczytanie", () => {
  it("części niosą używane pliki, a braki są policzone", async () => {
    const a = await imageStore.putBytes(bytes(1), "image/jpeg");
    const b = await imageStore.putBytes(bytes(2), "application/pdf");
    const unused = await imageStore.putBytes(bytes(3), "image/png");
    used.set = new Set([a, b, "f".repeat(64)]);
    const plan = await planPhotoParts(100);
    expect(plan).toMatchObject({ count: 2, bytes: 200, missing: 1 });
    expect(plan.parts).toHaveLength(2);
    const names: string[] = [];
    for (let i = 0; i < 2; i++) {
      const { blob, missing } = await buildPhotoPart(plan, i);
      expect(missing).toBe(0);
      names.push(...listZip(new Uint8Array(await blob.arrayBuffer())).entries.map((e) => e.name));
      expect(await importPhotoPart(blob)).toEqual({ added: 0, known: 1, damaged: 0 });
    }
    expect(names).toEqual(expect.arrayContaining([`pliki/${a}.jpg`, `pliki/${b}.pdf`]));
    expect(names.join()).not.toContain(unused);
    expect(await countMissingFiles()).toBe(1);
  });

  it("nowe urządzenie dostaje plik z właściwym typem", async () => {
    const data = bytes(50);
    const hash = await sha256Hex(data);
    used.set = new Set([hash]);
    expect(await countMissingFiles()).toBe(1);
    const res = await importPhotoPart(zipBlob([{ name: `pliki/${hash}.webp`, data }, manifest({ types: { [hash]: "image/webp" } })]));
    expect(res).toEqual({ added: 1, known: 0, damaged: 0 });
    expect((await imageStore.get(hash))?.type).toBe("image/webp");
    expect(await countMissingFiles()).toBe(0);
  });

  it("uszkodzony plik nie trafia do magazynu, reszta tak", async () => {
    const good = bytes(60);
    const hash = await sha256Hex(good);
    const fake = "a".repeat(64);
    const res = await importPhotoPart(zipBlob([{ name: `pliki/${fake}.jpg`, data: bytes(61) }, { name: `pliki/${hash}.jpg`, data: good }, manifest()]));
    expect(res).toMatchObject({ added: 1, damaged: 1 });
    expect(imageStore.has(fake)).toBe(false);
  });

  it("odrzuca obcy ZIP, nowszą wersję i urwany plik", async () => {
    await expect(importPhotoPart(zipBlob([{ name: "a.txt", data: bytes(1) }]))).rejects.toThrow("nie jest kopia zdjęć");
    await expect(importPhotoPart(zipBlob([manifest({ version: 2 })]))).rejects.toThrow("nowszej wersji");
    await expect(importPhotoPart(zipBlob([manifest()]).slice(0, 60))).rejects.toThrow("ZIP");
  });

  it("milcząca baza daje błąd, nie niepełną kopię", async () => {
    used.set = new Set(["b".repeat(64)]);
    let n = 0;
    vi.spyOn(imageStore, "silentReads").mockImplementation(() => n++);
    await expect(planPhotoParts()).rejects.toThrow("nie odpowiada");
  });

  it("brak miejsca przerywa wczytywanie", async () => {
    const data = bytes(70);
    vi.spyOn(imageStore, "putBytes").mockRejectedValue(new DOMException("pełno", "QuotaExceededError"));
    await expect(importPhotoPart(zipBlob([{ name: `pliki/${await sha256Hex(data)}.jpg`, data }, manifest()]))).rejects.toThrow("pełno");
  });
});
