import { beforeEach, describe, expect, it, vi } from "vitest";
import { buildNotesZip, notesZipMessage, ZIP_YIELD_EVERY, type NotesZip } from "./notesZip";
import { imageStore } from "./imageStore";
import { VAULT_BLOB_MIME } from "./vaultBlobRefs";
import * as yielding from "./yieldToMain";
import { collectSources } from "./import/collect";
import { commitImportPlan } from "./import/commit";
import { buildImportPlan } from "./import/plan";
import { listZip } from "./import/zip";
import { yjsStore } from "./yjsStore";
import type { Folder, Note } from "@/lib/types/note";

const note = (o: Partial<Note>): Note => ({
  id: "1", title: "", content: "", color: "default", pinned: false, archived: false, trashed: false, trashedAt: null,
  labels: [], reminder: null, priority: "none", images: [], checklist: [], folderId: null, order: 0, createdAt: 0, updatedAt: 0, ...o,
});
const folder = (id: string, name: string, parentId: string | null = null) => ({ id, name, parentId }) as Folder;

function bytesOf(blob: Blob): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(new Uint8Array(r.result as ArrayBuffer));
    r.onerror = () => reject(r.error);
    r.readAsArrayBuffer(blob);
  });
}
async function unpack(zip: NotesZip): Promise<{ names: string[]; bytes: (name: string) => Promise<Uint8Array>; text: (name: string) => Promise<string> }> {
  const { entries } = listZip(await bytesOf(zip.blob));
  const bytes = async (name: string) => entries.find((e) => e.name === name)!.read();
  return { names: entries.map((e) => e.name), bytes, text: async (name) => new TextDecoder().decode(await bytes(name)) };
}
const zipFile = async (zip: NotesZip) => new File([await bytesOf(zip.blob) as Uint8Array<ArrayBuffer>], "notatki.zip", { type: "application/zip" });

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);
const JPG = new Uint8Array(100_000).fill(7); // ponad próg Bloba w pamięci

beforeEach(async () => {
  await imageStore.resetForTests();
  await yjsStore.ready();
  await yjsStore.resetForTests();
  await yjsStore.ready();
});

describe("buildNotesZip", () => {
  it("foldery jako katalogi, duplikaty numerowane, prywatne pominięte", async () => {
    const zip = await buildNotesZip([
      note({ id: "1", title: "Raport", content: "A", folderId: "f1" }),
      note({ id: "2", title: "Raport", content: "B", folderId: "f1" }),
      note({ id: "3", title: "Sekret", locked: true }),
      note({ id: "4", title: "Żółć", content: "ą" }),
    ], [folder("f1", "Praca")]);
    expect(zip).toMatchObject({ count: 3, skippedPrivate: 1, images: 0, skippedImages: 0 });
    const out = await unpack(zip);
    expect(out.names.sort()).toEqual(["Praca/Raport (2).md", "Praca/Raport.md", "Żółć.md"]);
    expect(await out.text("Żółć.md")).toContain("ą");
  });

  it("zdjęcia w `_zalaczniki/`: raz na plik, odnośnik z każdego poziomu trafia w istniejący wpis", async () => {
    const png = await imageStore.putBytes(PNG, "image/png");
    const jpg = await imageStore.putBytes(JPG, "image/jpeg");
    const read = vi.fn((ref: string) => imageStore.get(ref));
    const zip = await buildNotesZip([
      note({ id: "1", title: "Góra", content: `Przed\n![[_zalaczniki/${png}.png]]\nPo`, images: [png, jpg] }),
      note({ id: "2", title: "Głęboko", images: [png], folderId: "f2", checklist: [{ id: "c", text: "kran", checked: false }] }),
      note({ id: "3", title: "W zarezerwowanym", images: [jpg], folderId: "f3" }),
    ], [folder("f1", "Praca"), folder("f2", "Lipowa 5", "f1"), folder("f3", "_zalaczniki")], [], undefined, read);
    expect(zip).toMatchObject({ count: 3, images: 2, skippedImages: 0 });
    expect(read).toHaveBeenCalledTimes(2);

    const out = await unpack(zip);
    // Notatki przed zdjęciami: przy limicie plików import ucina koniec spisu.
    expect(out.names).toEqual(["Góra.md", "Praca/Lipowa 5/Głęboko.md", "_zalaczniki_/W zarezerwowanym.md", `_zalaczniki/${png}.png`, `_zalaczniki/${jpg}.jpg`]);
    expect([...await out.bytes(`_zalaczniki/${png}.png`)]).toEqual([...PNG]);
    expect((await out.bytes(`_zalaczniki/${jpg}.jpg`)).length).toBe(JPG.length);
    let links = 0;
    for (const name of out.names.filter((n) => n.endsWith(".md"))) {
      for (const [, href] of (await out.text(name)).matchAll(/!\[[^\]]*\]\(([^)]+)\)/g)) {
        expect(out.names).toContain(decodeURI(new URL(href, `http://x/${encodeURI(name)}`).pathname).slice(1));
        links++;
      }
    }
    expect(links).toBe(4);
    expect(await out.text("Praca/Lipowa 5/Głęboko.md")).toMatch(/\.png\)\n\n- \[ \] kran\n$/);
  });

  it("brak bajtów, błąd odczytu i nieobsługiwany format nie przerywają eksportu: ślad w .md i liczba pominiętych", async () => {
    const png = await imageStore.putBytes(PNG, "image/png");
    const svg = await imageStore.putBytes(new Uint8Array([60, 115]), "image/svg+xml");
    const missing = "f".repeat(64), broken = "e".repeat(64);
    const zip = await buildNotesZip([
      note({ id: "1", title: "A", content: `![[_zalaczniki/${missing}.png]]`, images: [missing, broken, png, svg] }),
      note({ id: "2", title: "B", images: [missing] }),
    ], [], [], undefined, (ref) => (ref === broken ? Promise.reject(new Error("baza")) : imageStore.get(ref)));
    expect(zip).toMatchObject({ count: 2, images: 1, skippedImages: 3 });
    const out = await unpack(zip);
    expect(out.names).toEqual(["A.md", "B.md", `_zalaczniki/${png}.png`]);
    const a = await out.text("A.md");
    expect(a).toContain(`*Pominięte zdjęcie (nie było go na urządzeniu w chwili eksportu): ${missing}.png*`);
    expect(a).toContain(`*Pominięte zdjęcie (nieobsługiwany format): ${svg}*`);
    expect(await out.text("B.md")).toContain(missing);
  });

  it("notatka prywatna: ani treść, ani zdjęcia, ani ślad nie wychodzą; blob skarbca wskazany z jawnej notatki też nie", async () => {
    const secret = await imageStore.putBytes(PNG, "image/png");
    const vault = await imageStore.putBytes(new Uint8Array([0x4e, 0x56, 0x31, ...Array<number>(40).fill(9)]), VAULT_BLOB_MIME);
    const read = vi.fn((ref: string) => imageStore.get(ref));
    // Pola jawne wypełnione celowo: nawet gdyby projekcja je oddała, eksport ma ich nie dotknąć.
    const zip = await buildNotesZip([
      note({ id: "1", title: "Sekretny tytuł", content: `hasło 1234\n![[_zalaczniki/${secret}.png]]`, images: [secret], locked: true, vaultBlobs: [vault], folderId: "f1" }),
      note({ id: "2", title: "Jawna", images: [vault] }),
    ], [folder("f1", "Tajny folder")], [], undefined, read);
    expect(zip).toMatchObject({ count: 1, skippedPrivate: 1, images: 0, skippedImages: 1 });
    expect(read.mock.calls.map(([ref]) => ref)).toEqual([vault]);
    const all = new TextDecoder().decode(await bytesOf(zip.blob));
    for (const leak of ["Sekretny", "hasło", secret, "Tajny", "PNG", "NV1"]) expect(all).not.toContain(leak);
  });

  it("notatka bez tytułu zaczynająca się od zdjęcia bierze nazwę z tekstu", async () => {
    const png = await imageStore.putBytes(PNG, "image/png");
    const zip = await buildNotesZip([
      note({ id: "1", content: `![[_zalaczniki/${png}.png]]\nKran w kuchni`, images: [png] }),
      note({ id: "2", content: `![[_zalaczniki/${png}.png]]`, images: [png] }),
    ], []);
    expect((await unpack(zip)).names.slice(0, 2)).toEqual(["Kran w kuchni.md", "Bez tytułu.md"]);
  });

  it("oddaje wątek co ZIP_YIELD_EVERY notatek (Q3.8)", async () => {
    const spy = vi.spyOn(yielding, "yieldToMain").mockResolvedValue(undefined);
    const notes = Array.from({ length: ZIP_YIELD_EVERY * 2 + 5 }, (_, i) => note({ id: String(i), title: `N${i}`, content: "x" }));
    expect((await buildNotesZip(notes, [])).count).toBe(notes.length);
    expect(spy).toHaveBeenCalledTimes(2);
    spy.mockRestore();
  });
});

describe("import własnej paczki", () => {
  const FOLDERS = [folder("f1", "Praca")];
  async function packed() {
    const png = await imageStore.putBytes(PNG, "image/png");
    const jpg = await imageStore.putBytes(JPG, "image/jpeg");
    const notes = [
      note({ id: "1", title: "Kran", content: `Przed\n![[_zalaczniki/${png}.png]]\nPo`, images: [png, jpg], folderId: "f1", checklist: [{ id: "c", text: "uszczelka", checked: true }] }),
      note({ id: "2", title: "Bez zdjęć", content: "tekst" }),
    ];
    return { png, jpg, notes, zip: await buildNotesZip(notes, FOLDERS) };
  }

  it("na innym urządzeniu wracają treść, folder, lista i zdjęcia — bez ostrzeżeń", async () => {
    const { png, jpg, notes, zip } = await packed();
    const file = await zipFile(zip);
    await imageStore.resetForTests();
    const { sources, failures } = await collectSources([file]);
    expect(failures).toEqual([]);
    const plan = await buildImportPlan(sources);
    expect(plan).toMatchObject({ imageCount: 2, warnings: [], failures: [], folders: [["Praca"]] });
    await commitImportPlan(plan);
    const kran = yjsStore.projectNotes().find((n) => n.title === "Kran")!;
    expect(kran.content).toBe(notes[0].content);
    expect([...kran.images].sort()).toEqual([png, jpg].sort());
    expect(kran.checklist.map((c) => [c.text, c.checked])).toEqual([["uszczelka", true]]);
    expect((await imageStore.get(jpg))?.type).toBe("image/jpeg");
  });

  // `created` w pliku ma dokładność do minuty, więc duplikat rozpoznaje się tylko przy pełnej minucie (tu 0).
  it("treść ze zdjęciami porównuje się z notatką w aplikacji jak bez zdjęć: duplikat", async () => {
    const { notes, zip } = await packed();
    const { sources } = await collectSources([await zipFile(zip)]);
    const plan = await buildImportPlan(sources, notes);
    expect(plan.notes).toEqual([]);
    expect(plan.counts.duplicates).toBe(2);
  });
});

describe("notesZipMessage", () => {
  const base = { count: 3, skippedPrivate: 0, images: 0, skippedImages: 0, size: 1000 };
  it("liczby z odmianą, a w opisie tylko to, czego brakuje", () => {
    expect(notesZipMessage(base).title).toBe("Pobrano 3 notatki (ZIP z plikami .md)");
    expect(notesZipMessage({ ...base, count: 1, images: 5 }).title).toBe("Pobrano 1 notatkę i 5 zdjęć (ZIP z plikami .md)");
    expect(notesZipMessage(base).description).toContain("Da się je wczytać z powrotem");
    const { description } = notesZipMessage({ ...base, skippedPrivate: 2, skippedImages: 4 });
    expect(description).toContain("Pominięto 2 prywatne");
    expect(description).toContain("Pominięto 4 zdjęcia");
    expect(notesZipMessage({ ...base, size: 400 * 1024 * 1024 }).description).toContain("ponad 300 MB");
  });
});
