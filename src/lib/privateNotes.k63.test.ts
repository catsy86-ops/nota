/**
 * K6.3 planu Skarbca krypto (§4.2–§4.6, §6 pkt 10, 10a, 10b): dodawanie, odczyt i usuwanie plików skarbca, żeton v3,
 * cecha `vault-files`, bramki formatu, limity, wysyłka refów z samego `vaultBlobs` (przegląd K6.2, L-4).
 */
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { createYjsStore } from "@/lib/yjsStore";
import { createPrivateNotes } from "@/lib/privateNotes";
import { createVersionsStore } from "@/lib/versionsStore";
import { createImageStore } from "@/lib/imageStore";
import { readDocFormat, requireFeature, resetDocFormatForTests, VAULT_FILES_FEATURE } from "@/lib/docFormat";
import { SCHEMA_VERSION, setDeviceSource, setRegistrySource } from "@/lib/formatSchema";
import { buildSyncFile } from "@/lib/yjsFileSync";
import { decryptNoteString, encryptNoteStringV3, looksLikeVaultToken } from "@/lib/vault";
import { MAX_VAULT_FILE_BYTES, MAX_VAULT_FILES_PER_NOTE } from "@/lib/vaultFiles";

const IT = 1000;
const PW = "hasło-do-testów-12345";
const PW2 = "nowe-hasło-98765-abc";
const BASE = { title: "Pliki", content: "z plikami", checklist: [], labels: [] };
const PDF = new TextEncoder().encode("%PDF-1.7\nprzykład");
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);

function fresh() {
  const store = createYjsStore(`vault-k63-${crypto.randomUUID()}`, createImageStore(`vault-k63-img-${crypto.randomUUID()}`));
  const versions = createVersionsStore(`vault.k63.${crypto.randomUUID()}.`);
  const make = () => createPrivateNotes(store, { iterations: IT, minIterations: IT, writeDelayMs: 5, versions });
  return { store, pn: make(), make };
}

async function withNote() {
  const d = fresh();
  await d.pn.setup(PW);
  const id = (await d.pn.createNote(BASE))!;
  return { ...d, id };
}

/** jsdom nie ma `Blob.arrayBuffer()`. */
function bytesOf(b: Blob): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(new Uint8Array(r.result as ArrayBuffer));
    r.onerror = () => reject(r.error);
    r.readAsArrayBuffer(b);
  });
}

const blobsOf = (files: unknown) => (files as { blob: string }[]).map((f) => f.blob);

beforeEach(() => { localStorage.clear(); resetDocFormatForTests(); setDeviceSource(() => []); setRegistrySource(() => []); });
afterEach(() => { setDeviceSource(() => []); setRegistrySource(() => []); });

describe("K6.3 — dodawanie i odczyt", () => {
  it("plik trafia do manifestu w szyfrogramie v3, do vaultBlobs i cechy vault-files; odczyt daje te same bajty", async () => {
    const d = await withNote();
    const res = await d.pn.addVaultFiles(d.id, [{ name: "umowa.pdf", type: "application/pdf", size: PDF.length, bytes: PDF }]);
    expect(res).toEqual({ ok: true, added: 1, rejected: [] });
    const token = d.store.getVault(d.id)!;
    expect(token.startsWith("v3.")).toBe(true);
    expect(looksLikeVaultToken(token)).toBe(true);
    const [blob] = blobsOf(d.pn.vaultFilesOf(d.id));
    expect(d.store.getVaultBlobs(d.id)).toEqual([blob]);
    expect(readDocFormat(d.store.doc as never).get(VAULT_FILES_FEATURE)).toBe(4);
    // Nazwa, typ i klucz tylko w szyfrogramie — w jawnym dokumencie ich nie ma.
    expect(JSON.stringify(d.store.doc.toJSON())).not.toContain("umowa.pdf");
    const out = await d.pn.readVaultFile(d.id, blob);
    expect(out?.type).toBe("application/pdf");
    expect([...(await bytesOf(out!))]).toEqual([...PDF]);
  });

  it("drugie urządzenie po odblokowaniu czyta plik i miniaturę", async () => {
    const d = await withNote();
    await d.pn.addVaultFiles(d.id, [{ name: "zdjęcie.png", type: "image/png", size: PNG.length, bytes: PNG, thumb: PNG }]);
    const other = d.make();
    await other.unlock(PW);
    await other.ensureDecrypted({ id: d.id, vault: d.store.getVault(d.id)! });
    const [blob] = blobsOf(other.vaultFilesOf(d.id));
    expect((await other.readVaultFile(d.id, blob))?.type).toBe("image/png");
    // Miniatura ma zawsze typ WebP — bajty PNG nie pasują do sygnatury, więc tylko do pobrania.
    expect((await other.readVaultFile(d.id, blob, "thumb"))?.type).toBe("application/octet-stream");
  });

  it("typ spoza listy dozwolonej albo niezgodny z bajtami daje application/octet-stream (§4.3)", async () => {
    const d = await withNote();
    await d.pn.addVaultFiles(d.id, [
      { name: "a.html", type: "text/html", size: 18, bytes: new TextEncoder().encode("<script>x</script>") },
      { name: "b.pdf", type: "application/pdf", size: PNG.length, bytes: PNG },
    ]);
    for (const blob of blobsOf(d.pn.vaultFilesOf(d.id))) {
      expect((await d.pn.readVaultFile(d.id, blob))?.type).toBe("application/octet-stream");
    }
  });

  it("zablokowany skarbiec: dodanie odmawia, odczyt zwraca null", async () => {
    const d = await withNote();
    await d.pn.addVaultFiles(d.id, [{ name: "a.pdf", type: "application/pdf", size: PDF.length, bytes: PDF }]);
    const [blob] = blobsOf(d.pn.vaultFilesOf(d.id));
    await d.pn.lock();
    expect(await d.pn.addVaultFiles(d.id, [{ name: "b.pdf", type: "application/pdf", size: PDF.length, bytes: PDF }])).toEqual({ ok: false, reason: "session-locked" });
    expect(await d.pn.readVaultFile(d.id, blob)).toBeNull();
    expect(d.pn.vaultFilesOf(d.id)).toBeUndefined();
  });
});

describe("K6.3 — operacje", () => {
  it("zmiana hasła zachowuje prefiks v3 i nie rusza blobów (§4.6)", async () => {
    const d = await withNote();
    await d.pn.addVaultFiles(d.id, [{ name: "a.pdf", type: "application/pdf", size: PDF.length, bytes: PDF }]);
    const [blob] = blobsOf(d.pn.vaultFilesOf(d.id));
    await d.pn.changePassword(PW, PW2);
    expect(d.store.getVault(d.id)!.startsWith("v3.")).toBe(true);
    expect(d.store.getVaultBlobs(d.id)).toEqual([blob]);
    const out = await d.pn.readVaultFile(d.id, blob);
    expect([...(await bytesOf(out!))]).toEqual([...PDF]);
  });

  it("usunięcie ostatniego pliku: manifest pusty, żeton wraca do v2, blob znika z vaultBlobs", async () => {
    const d = await withNote();
    await d.pn.addVaultFiles(d.id, [{ name: "a.png", type: "image/png", size: PNG.length, bytes: PNG, thumb: PNG }]);
    const [blob] = blobsOf(d.pn.vaultFilesOf(d.id));
    expect(d.store.getVaultBlobs(d.id)).toHaveLength(2);
    expect(await d.pn.removeVaultFile(d.id, blob)).toBe(true);
    expect(d.pn.vaultFilesOf(d.id)).toEqual([]);
    expect(d.store.getVault(d.id)!.startsWith("v2.")).toBe(true);
    expect(d.store.getVaultBlobs(d.id)).toEqual([]);
    expect(await d.pn.removeVaultFile(d.id, blob)).toBe(false);
  });

  it("zdjęcie blokady z plikami odmawia (§4.6)", async () => {
    const d = await withNote();
    await d.pn.addVaultFiles(d.id, [{ name: "a.pdf", type: "application/pdf", size: PDF.length, bytes: PDF }]);
    expect(await d.pn.removeLock(d.id)).toBe(false);
    expect(d.store.isLocked(d.id)).toBe(true);
  });
});

describe("K6.3 — bramki i limity", () => {
  it("urządzenie ze schematem 3 (wersje 18.11–3.12, nie znają żetonu v3): dodanie odmawia (przegląd K6.3, H-1)", async () => {
    const d = await withNote();
    setRegistrySource(() => [{ schema: 3 }]);
    expect(d.pn.canAddVaultFiles()).toBe(false);
    expect(await d.pn.addVaultFiles(d.id, [{ name: "a.pdf", type: "application/pdf", size: PDF.length, bytes: PDF }])).toEqual({ ok: false, reason: "old-devices" });
  });

  it("łączny limit jest wspólny dla wszystkich notatek prywatnych (przegląd K6.3, M-2)", async () => {
    const d = await withNote();
    const id2 = (await d.pn.createNote(BASE))!;
    const big = new Uint8Array(MAX_VAULT_FILE_BYTES);
    // 4 × ~20 MB w pierwszej notatce, piąty w drugiej przekracza 100 MB razem.
    const four = await d.pn.addVaultFiles(d.id, Array.from({ length: 4 }, (_, i) => ({ name: `d${i}.bin`, type: "", size: big.length, bytes: big })));
    expect(four.ok && four.added).toBe(4);
    const fifth = await d.pn.addVaultFiles(id2, [{ name: "e.bin", type: "", size: big.length, bytes: big }, { name: "f.bin", type: "", size: big.length, bytes: big }]);
    expect(fifth.ok && fifth.rejected.map((r) => r.reason)).toEqual(["total-limit"]);
  }, 60_000);

  it("„Cofnij” nie przywraca wpisu ponad limit 20 plików (przegląd K6.3, L-5)", async () => {
    const d = await withNote();
    const many = Array.from({ length: MAX_VAULT_FILES_PER_NOTE }, (_, i) => ({ name: `p${i}.pdf`, type: "application/pdf", size: PDF.length, bytes: PDF }));
    await d.pn.addVaultFiles(d.id, many);
    const raw = d.pn.vaultFilesOf(d.id) as { blob: string }[];
    const first = raw[0];
    await d.pn.removeVaultFile(d.id, first.blob);
    await d.pn.addVaultFiles(d.id, [{ name: "nowy.pdf", type: "application/pdf", size: PDF.length, bytes: PDF }]);
    expect(await d.pn.restoreVaultFile(d.id, first)).toBe(false);
    expect((d.pn.vaultFilesOf(d.id) as unknown[]).length).toBe(MAX_VAULT_FILES_PER_NOTE);
  }, 30_000);

  it("urządzenie ze starszym formatem w grupie: dodanie odmawia (old-devices)", async () => {
    const d = await withNote();
    setDeviceSource(() => [{ schema: 2 }]);
    expect(d.pn.canAddVaultFiles()).toBe(false);
    expect(await d.pn.addVaultFiles(d.id, [{ name: "a.pdf", type: "application/pdf", size: PDF.length, bytes: PDF }])).toEqual({ ok: false, reason: "old-devices" });
  });

  it("dokument wymaga nowszego formatu cechy: dodanie i usunięcie odmawiają (doc-format)", async () => {
    const d = await withNote();
    await d.pn.addVaultFiles(d.id, [{ name: "a.pdf", type: "application/pdf", size: PDF.length, bytes: PDF }]);
    const [blob] = blobsOf(d.pn.vaultFilesOf(d.id));
    requireFeature(d.store.doc as never, VAULT_FILES_FEATURE, SCHEMA_VERSION + 1);
    expect(await d.pn.addVaultFiles(d.id, [{ name: "b.pdf", type: "application/pdf", size: PDF.length, bytes: PDF }])).toEqual({ ok: false, reason: "doc-format" });
    expect(await d.pn.removeVaultFile(d.id, blob)).toBe(false);
  });

  it("limity: pusty plik, za duży i ponad 20 plików są odrzucane z powodem; reszta przechodzi", async () => {
    const d = await withNote();
    const many = Array.from({ length: MAX_VAULT_FILES_PER_NOTE + 1 }, (_, i) => ({ name: `p${i}.pdf`, type: "application/pdf", size: PDF.length, bytes: PDF }));
    const res = await d.pn.addVaultFiles(d.id, [
      { name: "pusty.txt", type: "text/plain", size: 0, bytes: new Uint8Array(0) },
      { name: "duży.bin", type: "application/octet-stream", size: MAX_VAULT_FILE_BYTES + 1, bytes: null },
      ...many,
    ]);
    expect(res.ok && res.added).toBe(MAX_VAULT_FILES_PER_NOTE);
    expect(res.ok && res.rejected.map((r) => r.reason)).toEqual(["empty", "too-big", "too-many"]);
  }, 30_000);

  it("manifest w nieznanym kształcie (nowsza wersja) nie jest nadpisywany", async () => {
    const d = await withNote();
    d.pn.adoptCopy(d.id, d.store.getVault(d.id)!, { ...BASE, files: { v: 9 } });
    expect(await d.pn.addVaultFiles(d.id, [{ name: "a.pdf", type: "application/pdf", size: PDF.length, bytes: PDF }])).toEqual({ ok: false, reason: "unknown-manifest" });
  });
});

describe("K6.3 — format v3", () => {
  it("żeton v3 z podmienionym prefiksem na v2 się nie odszyfrowuje (wersja w AAD)", async () => {
    const key = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
    const token = await encryptNoteStringV3(key, "{}", "n1", 1);
    expect(await decryptNoteString(key, token, "n1", 1)).toBe("{}");
    await expect(decryptNoteString(key, token.replace(/^v3\./, "v2."), "n1", 1)).rejects.toThrow();
  });
});

describe("K6.3 — wysyłka refów z samego vaultBlobs (przegląd K6.2, L-4)", () => {
  it("plik synchronizacji nie wysyła jawnego pliku wskazanego tylko przez vaultBlobs; prawdziwy blob skarbca tak", async () => {
    const d = await withNote();
    await d.pn.addVaultFiles(d.id, [{ name: "a.pdf", type: "application/pdf", size: PDF.length, bytes: PDF }]);
    const [vaultBlob] = blobsOf(d.pn.vaultFilesOf(d.id));
    // Lokalny, jawny plik, którego żadna notatka nie wskazuje — ktoś z kodem synchronizacji dopisuje jego hash.
    const secret = await d.store.images.putBytes(new TextEncoder().encode("lokalny sekret"), "text/plain");
    const y = d.store.doc.getMap<import("yjs").Map<unknown>>("notes").get(d.id)!;
    d.store.doc.transact(() => y.set("vaultBlobs", [vaultBlob, secret]));
    expect(d.store.vaultOnlyRefs().has(secret)).toBe(true);
    const file = await buildSyncFile(d.store);
    expect(Object.keys(file.blobs)).toContain(vaultBlob);
    expect(Object.keys(file.blobs)).not.toContain(secret);
  });
});

// 2.4a: plik dodany na jednym urządzeniu, gdy drugie blokowało notatkę, zostawał jawny i niewidoczny.
describe("jawne pliki po równoległej blokadzie", () => {
  const NAME = "wyniki-badan.pdf";
  const names = (d: ReturnType<typeof fresh>, id: string) => (d.pn.vaultFilesOf(id) as { name: string }[]).map((f) => f.name);
  /** Szyfrowanie idzie w tle po odblokowaniu — chwila na dokończenie. */
  const again = async (d: ReturnType<typeof fresh>) => { await d.pn.lock(); await d.pn.unlock(PW); await new Promise((r) => setTimeout(r, 120)); };
  const doc = (d: ReturnType<typeof fresh>) => JSON.stringify(d.store.doc.toJSON());

  async function leftover(bytes = true) {
    const d = await withNote();
    const hash = bytes ? await d.store.images.putBytes(PDF, "application/pdf") : "c".repeat(64);
    const y = d.store.notesMap.get(d.id)!;
    y.set("attachments", [{ hash, name: NAME, size: PDF.length, type: "application/pdf" }]);
    y.set(`att:${hash}`, { name: NAME, size: PDF.length, type: "application/pdf", at: 1 });
    return { ...d, hash };
  }

  it("trafia do plików skarbca, a jawny wpis znika przy następnym odblokowaniu", async () => {
    const d = await leftover();
    await again(d);
    expect(names(d, d.id)).toEqual([NAME]);
    expect(doc(d)).toContain(NAME);
    await again(d);
    expect(names(d, d.id)).toEqual([NAME]);
    expect(doc(d)).not.toContain(NAME);
    expect(d.store.leftoverFiles(d.id)).toBeNull();
    const [blob] = blobsOf(d.pn.vaultFilesOf(d.id));
    expect([...(await bytesOf((await d.pn.readVaultFile(d.id, blob))!))]).toEqual([...PDF]);
  });

  it("jawny wpis zostaje, dopóki inne urządzenie nie zgłosiło się po zaszyfrowaniu", async () => {
    const d = await leftover();
    let at = Date.now();
    setRegistrySource(() => [{ schema: SCHEMA_VERSION, at }]);
    for (let i = 0; i < 3; i++) await again(d);
    expect(names(d, d.id)).toEqual([NAME]);
    expect(d.store.leftoverFiles(d.id)).not.toBeNull();
    at = Date.now() + 2 * 3_600_000;
    await again(d);
    expect(d.store.leftoverFiles(d.id)).toBeNull();
  });

  it("bez bajtów na tym urządzeniu nic nie ginie", async () => {
    const d = await leftover(false);
    await again(d); await again(d);
    expect(names(d, d.id)).toEqual([]);
    expect(d.store.leftoverFiles(d.id)?.attachments.map((a) => a.name)).toEqual([NAME]);
  });

  it("jawny wpis zostaje, dopóki zaszyfrowany plik nie dotarł na to urządzenie", async () => {
    const d = await leftover();
    await again(d);
    const [blob] = blobsOf(d.pn.vaultFilesOf(d.id));
    const get = d.store.images.get;
    const spy = vi.spyOn(d.store.images, "get").mockImplementation(async (h) => (h === blob ? undefined : get(h)));
    await again(d);
    expect(d.store.leftoverFiles(d.id)).not.toBeNull();
    spy.mockRestore();
    await again(d);
    expect(d.store.leftoverFiles(d.id)).toBeNull();
  });

  it("szyfrowanie nie zmienia daty notatki i nie liczy pliku dwa razy do limitu", async () => {
    const d = await leftover();
    const y = d.store.notesMap.get(d.id)!;
    const big = { name: NAME, size: 60 * 1024 * 1024, type: "application/pdf" };
    y.set("attachments", [{ hash: d.hash, ...big }]);
    y.set("updatedAt", 1234);
    await again(d);
    expect(names(d, d.id)).toEqual([NAME]);
    expect(y.get("updatedAt")).toBe(1234);
  });

  it("usunięty ze skarbca nie wraca z jawnego wpisu", async () => {
    const d = await leftover();
    const compact = vi.spyOn(d.store, "compactPersistence");
    setRegistrySource(() => [{ schema: SCHEMA_VERSION, at: Date.now() }]);
    await again(d);
    await d.pn.removeVaultFile(d.id, blobsOf(d.pn.vaultFilesOf(d.id))[0]);
    expect(d.store.leftoverFiles(d.id)).toBeNull();
    await vi.waitFor(() => expect(compact).toHaveBeenCalled(), 3000);
    await again(d);
    expect(names(d, d.id)).toEqual([]);
    expect(doc(d)).not.toContain(NAME);
  });

  it("zdjęcie też trafia do skarbca", async () => {
    const d = await withNote();
    const hash = await d.store.images.putBytes(PNG, "image/png");
    d.store.notesMap.get(d.id)!.set(`img:${hash}`, 1);
    await again(d); await again(d);
    expect(names(d, d.id)).toEqual(["Zdjęcie 1"]);
    expect(d.store.leftoverFiles(d.id)).toBeNull();
  });
});
