/**
 * K6.2 planu Skarbca krypto (§4.2, §4.6, §6 pkt 10, 10a, 10b): `vaultBlobs` w modelu notatki, odtwarzanie z manifestu,
 * manifest przez każdą ścieżkę zapisu, zdjęcie blokady, stan dla odśmiecania, synchronizacja; poprawki z przeglądu.
 */
import { describe, it, expect, beforeEach } from "vitest";
import { createYjsStore } from "@/lib/yjsStore";
import { createPrivateNotes } from "@/lib/privateNotes";
import { createVersionsStore } from "@/lib/versionsStore";
import { getSecurityEvents } from "@/lib/diagnostics";
import { noteSchema } from "@/lib/noteSchema";
import { createImageStore } from "@/lib/imageStore";
import { mayLeaveDevice, sizeCappedRefsIn } from "@/lib/plans/planRefs";
import { MAX_VAULT_BLOBS, VAULT_BLOB_MIME } from "@/lib/vaultFiles";
import { SKARBIEC } from "@/lib/storage/names";
import type { Note } from "@/lib/types/note";

const IT = 1000;
const PW = "hasło-do-testów-12345";
const PW2 = "nowe-hasło-98765-abc";
const A = "a".repeat(64);
const B = "b".repeat(64);
const T = "c".repeat(64);
const X = "d".repeat(64);
const CEK = "B".repeat(43);
const FILES = [
  { blob: A, cek: CEK, name: "a.pdf", mime: "application/pdf", size: 1, thumb: { blob: T, cek: CEK } },
  // Pole nowszej wersji we wpisie — musi przeżyć każdy zapis.
  { blob: B, cek: CEK, name: "b.txt", mime: "text/plain", size: 2, x: "z" },
];
const hex = (i: number) => i.toString(16).padStart(64, "e");
const BASE = { title: "Plik", content: "z plikami", checklist: [], labels: [] };

function makeNote(over: Partial<Note> = {}): Note {
  return {
    id: "n1", title: "Tytuł", content: "Treść", color: "default", pinned: false, archived: false, trashed: false,
    trashedAt: null, labels: [], reminder: null, priority: "none", images: [], checklist: [], folderId: null,
    order: 0, createdAt: 1_000, updatedAt: 1_000, ...over,
  };
}

function fresh() {
  const store = createYjsStore(`vault-k6-${crypto.randomUUID()}`, createImageStore(`vault-k6-img-${crypto.randomUUID()}`));
  const versions = createVersionsStore(`vault.k6.${crypto.randomUUID()}.`);
  const make = () => createPrivateNotes(store, { iterations: IT, minIterations: IT, writeDelayMs: 5, versions });
  return { store, pn: make(), make };
}
type D = ReturnType<typeof fresh>;
const yNote = (d: D, id: string) => d.store.doc.getMap<import("yjs").Map<unknown>>("notes").get(id)!;

/**
 * Notatka prywatna z manifestem — tak, jak zrobi to K6.3: treść z `files` w pamięci (`adoptCopy`, ta sama droga co kopia
 * dzienna), potem zwykły zapis przez ujście. Pola z przyszłości w jawnym dokumencie nie niosą `files` (przegląd L-1).
 */
async function noteWithFiles(d: D, files: unknown = FILES, pn = d.pn): Promise<string> {
  const id = (await pn.createNote(BASE))!;
  pn.adoptCopy(id, d.store.getVault(id)!, { ...BASE, files });
  d.store.patchNote(id, { content: "z plikami." });
  await pn.flush();
  return id;
}

/** Świeża instancja na tym samym dokumencie (inne urządzenie). */
async function otherDevice(d: D, pw = PW) {
  const other = d.make();
  await other.unlock(pw);
  return other;
}

beforeEach(() => { localStorage.clear(); });

describe("K6.2 — vaultBlobs i manifest", () => {
  it("zapis notatki z plikami uzupełnia vaultBlobs; manifest jest w szyfrogramie, nie w dokumencie ani w karcie", async () => {
    const d = fresh();
    await d.pn.setup(PW);
    const id = await noteWithFiles(d);
    expect(new Set(d.store.getVaultBlobs(id))).toEqual(new Set([A, T, B]));
    const v = d.pn.vaultGcView();
    expect(v.mayDelete).toBe(true);
    expect(v.manifestRefs).toEqual(new Set([A, T, B]));
    expect(d.pn.peek(id)).not.toHaveProperty("files");
    expect(new TextDecoder("latin1").decode(d.store.encodeSyncState())).not.toContain(CEK);
  });

  it("wyczyszczone albo podmienione vaultBlobs odtwarzane po odszyfrowaniu, z wpisem w dzienniku i bez updatedAt", async () => {
    const d = fresh();
    await d.pn.setup(PW);
    const id = await noteWithFiles(d);
    const before = yNote(d, id).get("updatedAt");
    yNote(d, id).set("vaultBlobs", [X]);
    await otherDevice(d);
    // Manifest najpierw, obcy wpis zostaje na końcu (do odśmiecania).
    expect(d.store.getVaultBlobs(id)).toEqual([A, T, B, X]);
    expect(yNote(d, id).get("updatedAt")).toBe(before);
    expect(getSecurityEvents().some((e) => e.kind === "vault-blobs-restored" && e.detail?.includes(id))).toBe(true);
  });

  it("zapchane vaultBlobs nie wypiera blobów z manifestu; sierota po 30 dniach wypada przy zapisie (przegląd M-1)", async () => {
    const d = fresh();
    await d.pn.setup(PW);
    const id = await noteWithFiles(d);
    yNote(d, id).set("vaultBlobs", Array.from({ length: 2 * MAX_VAULT_BLOBS }, (_, i) => hex(i)));
    const other = await otherDevice(d);
    const listed = d.store.getVaultBlobs(id);
    expect(listed.slice(0, 3)).toEqual([A, T, B]);
    expect(listed).toHaveLength(MAX_VAULT_BLOBS);
    // Zapis posiadacza klucza: sieroty starsze niż 30 dni (wg mapy z odśmiecania) znikają z listy.
    localStorage.setItem(SKARBIEC.orphanBlobs, JSON.stringify({ [hex(0)]: 0, [hex(1)]: Date.now() }));
    d.store.patchNote(id, { content: "edycja" });
    await other.flush();
    expect(d.store.getVaultBlobs(id)).not.toContain(hex(0));
    expect(d.store.getVaultBlobs(id)).toContain(hex(1));
  });

  it("manifest przeżywa edycję, duplikat, zmianę hasła i reset kodem — z wpisami ponad limit (zapis surowy, przegląd K6.1 M-1)", async () => {
    const d = fresh();
    await d.pn.setup(PW);
    // 21 wpisów: 21. nie trafia do `files` (limit 20), ale musi przeżyć każdy zapis — inaczej zginąłby jego klucz.
    const many = [...FILES, ...Array.from({ length: 19 }, (_, i) => ({ blob: hex(i + 1), cek: CEK, name: `p${i}`, mime: "", size: 0 }))];
    const refs = new Set([A, T, B, ...many.slice(2).map((f) => f.blob)]);
    expect(refs.size).toBe(22);
    const id = await noteWithFiles(d, many);
    d.store.patchNote(id, { content: "po edycji" });
    await d.pn.flush();
    expect((await otherDevice(d)).vaultGcView().manifestRefs).toEqual(refs);

    const copy = (await d.pn.duplicate(id))!;
    expect(new Set(d.store.getVaultBlobs(copy))).toEqual(refs);

    const changed = await d.pn.changePassword(PW, PW2);
    const afterChange = (await otherDevice(d, PW2)).vaultGcView();
    expect(afterChange.mayDelete).toBe(true);
    expect(afterChange.manifestRefs).toEqual(refs);

    const r = await d.pn.resetPasswordWithRecovery(changed.recoveryCode!, PW);
    expect(r.skipped).toEqual([]);
    expect((await otherDevice(d)).vaultGcView().manifestRefs).toEqual(refs);
  });

  it("niezapisana edycja nie kasuje pliku dodanego na innym urządzeniu — manifesty są łączone (przegląd M-3)", async () => {
    // Ujście zapisu w dokumencie należy do ostatnio utworzonej instancji — każde „urządzenie” zapisuje po kolei.
    const d = fresh();
    await d.pn.setup(PW);
    const id = await noteWithFiles(d, [FILES[0]]);
    const before = d.store.getVault(id)!;
    // Telefon dodaje plik B i zapisuje.
    const phone = await otherDevice(d);
    phone.adoptCopy(id, before, { ...BASE, files: [FILES[0], FILES[1]] });
    d.store.patchNote(id, { content: "telefon" });
    await phone.flush();
    expect(d.store.getVault(id)).not.toBe(before);
    // Laptop ma edycję opartą na starym żetonie (bez pliku B), jeszcze niezapisaną.
    const laptop = await otherDevice(d);
    laptop.adoptCopy(id, before, { ...BASE, files: [FILES[0]] });
    // Żeton w pamięci inny niż w dokumencie = manifest nieznany, kasować nie wolno.
    expect(laptop.vaultGcView().mayDelete).toBe(false);
    d.store.patchNote(id, { content: "laptop" });
    await laptop.flush();
    expect((await otherDevice(d)).vaultGcView().manifestRefs).toEqual(new Set([A, T, B]));
    expect(laptop.peek(id)?.content).toBe("laptop");
  });

  it("zdjęcie blokady odmawia przy plikach — także przy nieczytelnym albo nieznanym kształcie; pusty manifest nie blokuje (przegląd L-1)", async () => {
    const d = fresh();
    await d.pn.setup(PW);
    const a = await noteWithFiles(d);
    expect(d.pn.hasVaultFiles(a)).toBe(true);
    expect(await d.pn.removeLock(a)).toBe(false);
    expect(d.store.isLocked(a)).toBe(true);

    for (const odd of [[{ śmieć: 1 }], { nowyFormat: [FILES[0]] }, "x"]) {
      const n = await noteWithFiles(d, odd);
      expect(d.pn.hasVaultFiles(n)).toBe(true);
      expect(await d.pn.removeLock(n)).toBe(false);
    }

    const empty = await noteWithFiles(d, []);
    expect(d.pn.hasVaultFiles(empty)).toBe(false);
    yNote(d, empty).set("vaultBlobs", [X]);
    expect(await d.pn.removeLock(empty)).toBe(true);
    expect(yNote(d, empty).get("vaultBlobs")).toBeUndefined();
    // Manifest nigdy nie trafia do jawnych pól z przyszłości.
    expect(d.store.getFutureContent(empty) ?? "").not.toContain("files");
  });

  it("files z jawnego pola z przyszłości nie wchodzi do szyfrogramu przy blokadzie (przegląd L-1)", async () => {
    const d = fresh();
    await d.pn.setup(PW);
    d.store.upsertNote(makeNote({ id: "p" }));
    yNote(d, "p").set("futureContent", JSON.stringify({ files: FILES, inne: 1 }));
    expect(await d.pn.lockNote("p")).toEqual({ ok: true });
    expect(d.pn.hasVaultFiles("p")).toBe(false);
    expect(d.store.getVaultBlobs("p")).toEqual([]);
  });

  it("duży manifest nie przepada razem z polami z przyszłości ponad 64 KB (przegląd L-2)", async () => {
    const d = fresh();
    await d.pn.setup(PW);
    const id = await noteWithFiles(d, [{ ...FILES[0], pad: "x".repeat(70 * 1024) }]);
    expect((await otherDevice(d)).vaultGcView().manifestRefs).toEqual(new Set([A, T]));
    expect(d.pn.hasVaultFiles(id)).toBe(true);
  });

  it("stan dla odśmiecania: zablokowany skarbiec albo nieczytelna notatka — kasować nie wolno", async () => {
    const d = fresh();
    await d.pn.setup(PW);
    const id = await noteWithFiles(d);
    const token = d.store.getVault(id)!;
    await d.pn.lock();
    expect(d.pn.vaultGcView()).toMatchObject({ mayDelete: false, listedRefs: new Set([A, T, B]) });
    // Szyfrogram pod cudzym id (AAD) — nie da się go odczytać, więc jego manifest jest nieznany.
    d.store.upsertNote(makeNote({ id: "obca", locked: true, vault: token }));
    await d.pn.unlock(PW);
    expect(d.pn.isUndecryptable("obca")).toBe(true);
    expect(d.pn.vaultGcView().mayDelete).toBe(false);
  });
});

describe("K6.2 — vaultBlobs w dokumencie, kopii, magazynie i synchronizacji", () => {
  const token = "v1.AAAAAAAAAAAAAAAA.BBBBBBBBBBBBBBBBBBBBBBBB";

  it("przeżywa upsertNote i replaceAll, jest czyszczone, a w jawnej notatce nie istnieje", () => {
    const d = fresh();
    d.store.upsertNote(makeNote({ id: "p", locked: true, vault: token, vaultBlobs: [A, "zły", A, B] }));
    expect(d.store.projectNotes().find((n) => n.id === "p")!.vaultBlobs).toEqual([A, B]);
    d.store.replaceAll(d.store.projectNotes(), [], []);
    expect(d.store.getVaultBlobs("p")).toEqual([A, B]);
    d.store.upsertNote(makeNote({ id: "jawna", vaultBlobs: [A] }));
    expect(yNote(d, "jawna").get("vaultBlobs")).toBeUndefined();
    expect(d.store.projectNotes().find((n) => n.id === "jawna")!.vaultBlobs).toBeUndefined();
  });

  it("schemat kopii: lista czyszczona i przycięta, pusta = brak pola", () => {
    expect(noteSchema.parse({ ...makeNote(), locked: true, vault: token, vaultBlobs: [A, 5, "x"] }).vaultBlobs).toEqual([A]);
    expect(noteSchema.parse({ ...makeNote(), vaultBlobs: "zły" }).vaultBlobs).toBeUndefined();
    const long = Array.from({ length: 1000 }, (_, i) => hex(i));
    expect(noteSchema.parse({ ...makeNote(), locked: true, vault: token, vaultBlobs: long }).vaultBlobs).toHaveLength(MAX_VAULT_BLOBS);
  });

  it("bloby skarbca jadą do innych urządzeń, ale tylko do 2 MB prawdziwego rozmiaru", () => {
    const d = fresh();
    d.store.upsertNote(makeNote({ id: "p", locked: true, vault: token, vaultBlobs: [A] }));
    expect(d.store.syncableRefs().has(A)).toBe(true);
    const capped = sizeCappedRefsIn(d.store.doc);
    expect(capped.has(A)).toBe(true);
    expect(mayLeaveDevice(A, 2 * 1024 * 1024, capped)).toBe(true);
    expect(mayLeaveDevice(A, 2 * 1024 * 1024 + 1, capped)).toBe(false);
    // Odnowienie karencji przy trwałym usunięciu obejmuje bloby skarbca.
    expect(d.store.noteFileRefs(["p"])).toContain(A);
  });

  it("ponowny zapis tych samych bajtów nie zmienia typu rekordu (przegląd M-2)", async () => {
    const images = createImageStore(`vault-k6-type-${crypto.randomUUID()}`);
    const bytes = new Uint8Array([0x4e, 0x56, 0x31, ...new Array(40).fill(1)]);
    const ref = await images.putBytes(bytes, VAULT_BLOB_MIME);
    const realNow = Date.now;
    try {
      Date.now = () => realNow() + 2 * 86_400_000; // starszy niż 24 h — `putBytes` odnawia datę
      expect(await images.putBytes(bytes, "application/octet-stream", ref)).toBe(ref);
    } finally { Date.now = realNow; }
    expect((await images.get(ref))?.type).toBe(VAULT_BLOB_MIME);
  });
});
