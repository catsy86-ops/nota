import { describe, expect, it } from "vitest";
import type { Folder, Note } from "@/lib/types/note";
import type { PropDef } from "@/lib/noteProps";
import { CHECKLIST_MARKER, cleanManifest, emptyManifest, fieldsFromFile, fileNoteId, isNotePath, noteFileText, reconcile, textHash, type DiskFile, type FolderSyncOp, type Manifest } from "./reconcile";

const T = new Date(2026, 11, 12, 10, 0).getTime();
const note = (over: Partial<Note>): Note => ({
  id: "n1", title: "Zakupy", content: "Mleko", color: "default", pinned: false, archived: false, trashed: false, trashedAt: null,
  labels: [], reminder: null, priority: "none", images: [], checklist: [], folderId: null, order: 0, createdAt: T, updatedAt: T, ...over,
}) as Note;
const folder = (over: Partial<Folder>): Folder => ({ id: "f1", name: "Dom", color: "default", emoji: null, parentId: null, order: 0, createdAt: T, updatedAt: T, ...over }) as Folder;
let seq = 0;
const newId = () => `new-${++seq}`;
const file = (path: string, text: string): DiskFile => ({ path, text, lastModified: T });
const kinds = (ops: FolderSyncOp[]) => ops.map((o) => ("path" in o ? `${o.kind}:${o.path}` : o.kind));

/** Stan po udanej synchronizacji: plik = tekst z aplikacji, manifest = jego skrót. */
function synced(n: Note, path: string, defs: PropDef[] = []): { disk: DiskFile[]; manifest: Manifest; text: string } {
  const text = noteFileText(n, defs);
  return { text, disk: [file(path, text)], manifest: { version: 1, entries: { [n.id]: { path, hash: textHash(text) } } } };
}

describe("reconcile — folder .md w obie strony", () => {
  it("pierwsza synchronizacja zapisuje notatki z notki-id do katalogów folderów; prywatne i kosz pomija", () => {
    const r = reconcile({
      notes: [note({ folderId: "f1" }), note({ id: "p", title: "Tajne", locked: true }), note({ id: "t", title: "Stare", trashed: true })],
      folders: [folder({})], manifest: emptyManifest(), disk: [], newId,
    });
    expect(kinds(r.ops)).toEqual(["write:Dom/Zakupy.md"]);
    const text = (r.ops[0] as { text: string }).text;
    expect(text).toContain('title: "Zakupy"');
    expect(fileNoteId(text)).toBe("n1");
  });

  it("bez zmian po obu stronach nic nie robi", () => {
    const n = note({});
    const { disk, manifest } = synced(n, "Zakupy.md");
    expect(reconcile({ notes: [n], folders: [], manifest, disk, newId }).ops).toEqual([]);
  });

  it("zmiana w aplikacji nadpisuje plik; zmiana na dysku poprawia notatkę", () => {
    const { disk, manifest, text } = synced(note({}), "Zakupy.md");
    expect(kinds(reconcile({ notes: [note({ content: "Mleko i chleb" })], folders: [], manifest, disk, newId }).ops)).toEqual(["write:Zakupy.md"]);
    const r = reconcile({ notes: [note({})], folders: [], manifest, disk: [file("Zakupy.md", text.replace("Mleko", "Ser"))], newId });
    expect(r.ops).toEqual([{ kind: "patch", id: "n1", fields: expect.objectContaining({ title: "Zakupy", content: "Ser" }) }]);
  });

  it("lista po znaczniku: wcięcie i id pozycji zostają; zadania w treści zostają treścią", () => {
    const n = note({ content: "Plan:\n- [ ] w treści", checklist: [{ id: "c1", text: "masło", checked: false }] });
    const { text, manifest } = synced(n, "Zakupy.md");
    expect(text).toContain(`${CHECKLIST_MARKER}\n- [ ] masło`);
    const edited = text.replace("- [ ] masło", "- [x] masło\n  - [ ] solone");
    const op = reconcile({ notes: [n], folders: [], manifest, disk: [file("Zakupy.md", edited)], newId }).ops[0];
    expect(op).toMatchObject({ kind: "patch", fields: { content: "Plan:\n- [ ] w treści" } });
    expect(op.kind === "patch" && op.fields.checklist).toEqual([{ id: "c1", text: "masło", checked: true }, { id: expect.any(String), text: "solone", checked: false, indent: 1 }]);
  });

  it("nagłówek równy tytułowi zostaje w treści (przegląd: import go zjadał)", () => {
    const n = note({ content: "# Zakupy\nMleko" });
    const { text, manifest } = synced(n, "Zakupy.md");
    const op = reconcile({ notes: [n], folders: [], manifest, disk: [file("Zakupy.md", text.replace("Mleko", "Ser"))], newId }).ops[0];
    expect(op).toMatchObject({ kind: "patch", fields: { content: "# Zakupy\nSer" } });
  });

  it("po poprawce z dysku kolejne przebiegi dochodzą do stanu bez zmian", () => {
    const { text, manifest } = synced(note({}), "Zakupy.md");
    const edited = text.replace("Mleko", "Kawa");
    const first = reconcile({ notes: [note({})], folders: [], manifest, disk: [file("Zakupy.md", edited)], newId });
    const patched = note({ content: "Kawa", updatedAt: T + 60_000 });
    const second = reconcile({ notes: [patched], folders: [], manifest: first.manifest, disk: [file("Zakupy.md", edited)], newId });
    expect(kinds(second.ops)).toEqual(["write:Zakupy.md"]);
    const third = reconcile({ notes: [patched], folders: [], manifest: second.manifest, disk: [file("Zakupy.md", (second.ops[0] as { text: string }).text)], newId });
    expect(third.ops).toEqual([]);
  });

  it("zmiana po obu stronach: wersja z dysku do historii, w pliku wersja z aplikacji", () => {
    const { text, manifest } = synced(note({}), "Zakupy.md");
    const r = reconcile({ notes: [note({ content: "z aplikacji" })], folders: [], manifest, disk: [file("Zakupy.md", text.replace("Mleko", "z dysku"))], newId });
    expect(r.ops[0]).toEqual({ kind: "conflict", id: "n1", diskTitle: "Zakupy", diskContent: "z dysku" });
    expect(kinds(r.ops.slice(1))).toEqual(["write:Zakupy.md"]);
  });

  it("utracony manifest nie dubluje niczego: pliki łączą się z notatkami po notki-id (przegląd)", () => {
    const n = note({});
    const { disk } = synced(n, "Zakupy.md");
    const same = reconcile({ notes: [n], folders: [], manifest: emptyManifest(), disk, newId });
    expect(same.ops.filter((o) => o.kind !== "write")).toEqual([]);
    const changed = reconcile({ notes: [n], folders: [], manifest: emptyManifest(), disk: [file("Zakupy.md", disk[0].text.replace("Mleko", "Ser"))], newId });
    expect(changed.ops.map((o) => o.kind)).toEqual(["conflict", "write"]);
  });

  it("notatka otwarta w edytorze jest pomijana w obie strony (przegląd: odłożenie kończyło się konfliktem)", () => {
    const { text, manifest } = synced(note({}), "Zakupy.md");
    const r = reconcile({ notes: [note({ content: "piszę…" })], folders: [], manifest, disk: [file("Zakupy.md", text.replace("Mleko", "Ser"))], newId, editing: new Set(["n1"]) });
    expect(r.ops).toEqual([]);
    expect(r.deferred).toBe(1);
    expect(r.manifest.entries.n1).toEqual(manifest.entries.n1);
  });

  it("zmiana tytułu i przemianowanie folderu w aplikacji przenoszą plik", () => {
    const { disk, manifest } = synced(note({}), "Zakupy.md");
    expect(kinds(reconcile({ notes: [note({ title: "Zakupy sobota" })], folders: [], manifest, disk, newId }).ops)).toEqual(["write:Zakupy sobota.md", "remove:Zakupy.md"]);
    const n = note({ folderId: "f1" });
    const s = synced(n, "Dom/Zakupy.md");
    expect(kinds(reconcile({ notes: [n], folders: [folder({ name: "Mieszkanie" })], manifest: s.manifest, disk: s.disk, newId }).ops)).toEqual(["write:Mieszkanie/Zakupy.md", "remove:Dom/Zakupy.md"]);
  });

  it("plik przeniesiony do katalogu na dysku zmienia folder, a tytuł zostaje (też z „(2)” i zamienionym „:”) (przegląd)", () => {
    const n = note({ title: "Zakupy: sobota" });
    const { text, manifest } = synced(n, "Zakupy sobota (2).md");
    const r = reconcile({ notes: [n], folders: [], manifest, disk: [file("Sklep/Zakupy sobota (2).md", text)], newId });
    expect(r.ops).toEqual([{ kind: "patch", id: "n1", fields: {}, folderPath: ["Sklep"] }]);
    expect(r.manifest.entries.n1.path).toBe("Sklep/Zakupy sobota (2).md");
  });

  it("zmiana nazwy pliku na dysku zmienia tytuł notatki", () => {
    const { text, manifest } = synced(note({}), "Zakupy.md");
    const r = reconcile({ notes: [note({})], folders: [], manifest, disk: [file("Lista na sobotę.md", text)], newId });
    expect(r.ops).toEqual([{ kind: "patch", id: "n1", fields: { title: "Lista na sobotę" } }]);
  });

  it("plik usunięty na dysku przy niezmienionej notatce → kosz; zmieniona wraca pod starą nazwą", () => {
    const { manifest } = synced(note({}), "Zakupy.md");
    expect(reconcile({ notes: [note({})], folders: [], manifest, disk: [], newId }).ops).toEqual([{ kind: "trash", id: "n1" }]);
    expect(kinds(reconcile({ notes: [note({ content: "nowe" })], folders: [], manifest, disk: [], newId }).ops)).toEqual(["write:Zakupy.md"]);
  });

  it("notatka w koszu usuwa niezmieniony plik; zmieniony plik wraca jako nowa notatka z nowym id", () => {
    const { disk, manifest, text } = synced(note({}), "Zakupy.md");
    expect(kinds(reconcile({ notes: [note({ trashed: true })], folders: [], manifest, disk, newId }).ops)).toEqual(["remove:Zakupy.md"]);
    const r = reconcile({ notes: [note({ trashed: true })], folders: [], manifest, disk: [file("Zakupy.md", text.replace("Mleko", "Ser"))], newId });
    const create = r.ops.find((o) => o.kind === "create")!;
    expect(create).toMatchObject({ kind: "create", path: "Zakupy.md", fields: { content: "Ser" } });
    expect(create.id).not.toBe("n1");
  });

  it("kopia pliku zrobiona na dysku (ten sam notki-id) nie znika, tylko staje się nową notatką", () => {
    const { disk, manifest } = synced(note({}), "Zakupy.md");
    const r = reconcile({ notes: [note({})], folders: [], manifest, disk: [...disk, file("Zakupy kopia.md", disk[0].text)], newId });
    expect(r.ops.some((o) => o.kind === "remove")).toBe(false);
    const create = r.ops.find((o) => o.kind === "create");
    expect(create).toMatchObject({ path: "Zakupy kopia.md" });
    expect(create!.id).not.toBe("n1");
  });

  it("nowy plik z dysku: najpierw dostaje notki-id, potem powstaje notatka (przerwany przebieg jej nie zdubluje)", () => {
    const r = reconcile({ notes: [], folders: [], manifest: emptyManifest(), newId, disk: [file("Praca/Budowa/Rury.md", "# Rury\n\nPEX 16\n\n- [ ] kolano"), file(".obsidian/x.md", "x"), file("_zalaczniki/a.md", "a")] });
    expect(r.ops.map((o) => o.kind)).toEqual(["write", "create"]);
    const [w, c] = r.ops as [Extract<FolderSyncOp, { kind: "write" }>, Extract<FolderSyncOp, { kind: "create" }>];
    expect(fileNoteId(w.text)).toBe(c.id);
    expect(c).toMatchObject({ path: "Praca/Budowa/Rury.md", fields: { title: "Rury", content: "PEX 16" }, folderPath: ["Praca", "Budowa"] });
    // Przerwanie po zapisie pliku: notatki nie ma, plik ma jej id → powstaje pod tym samym id, bez kopii.
    const again = reconcile({ notes: [], folders: [], manifest: emptyManifest(), newId, disk: [file("Praca/Budowa/Rury.md", w.text)] });
    expect(again.ops).toEqual([expect.objectContaining({ kind: "create", id: c.id })]);
  });

  it("dwie notatki o tym samym tytule i cudzy plik o tej nazwie: osobne pliki, nic nie nadpisane", () => {
    const r = reconcile({ notes: [note({ id: "a" }), note({ id: "b" })], folders: [], manifest: emptyManifest(), newId, disk: [file("Zakupy.md", "cudzy plik")] });
    const writes = r.ops.filter((o) => o.kind === "write").map((o) => (o as { path: string }).path);
    expect(writes).toContain("Zakupy (2).md");
    expect(writes).toContain("Zakupy (3).md");
    expect(r.ops.some((o) => o.kind === "create" && o.path === "Zakupy.md")).toBe(true);
  });

  it("notatka bez tytułu zostaje bez tytułu, także gdy treść zaczyna się pustą linią (przegląd)", () => {
    const n = note({ title: "", content: "\nPierwsza linia\ndalej" });
    const { disk, manifest } = synced(n, "Pierwsza linia.md");
    expect(reconcile({ notes: [n], folders: [], manifest, disk, newId }).ops).toEqual([]);
    const op = reconcile({ notes: [n], folders: [], manifest, disk: [file("Pierwsza linia.md", disk[0].text.replace("dalej", "potem"))], newId }).ops[0];
    expect(op).toMatchObject({ kind: "patch", fields: { title: "", content: "Pierwsza linia\npotem" } });
  });

  it("folder _zalaczniki w aplikacji dostaje bezpieczną nazwę katalogu (przegląd)", () => {
    const r = reconcile({ notes: [note({ folderId: "f1" })], folders: [folder({ name: "_zalaczniki" })], manifest: emptyManifest(), disk: [], newId });
    const path = (r.ops[0] as { path: string }).path;
    expect(path).toBe("_zalaczniki_/Zakupy.md");
    expect(isNotePath(path)).toBe(true);
  });

  it("pola własne z dysku wracają do notatki (przegląd: zmiana na dysku była cofana)", () => {
    const defs = [{ id: "p-status", name: "Status", type: "text", order: 0 }] as PropDef[];
    const n = note({ props: { "p-status": "w toku" } });
    const { text, manifest } = synced(n, "Zakupy.md", defs);
    expect(text).toContain('props: {"Status":"w toku"}');
    const op = reconcile({ notes: [n], folders: [], propDefs: defs, manifest, disk: [file("Zakupy.md", text.replace("w toku", "gotowe"))], newId }).ops[0];
    expect(op).toMatchObject({ kind: "patch", fields: { props: { "p-status": "gotowe" } } });
  });

  it("F-2: typy pól własnych z dysku — liczba, data, wybór, wiele wyborów i pole wyboru; zła wartość odpada", () => {
    const defs = [
      { id: "p-num", name: "Metry", type: "number", order: 0 },
      { id: "p-date", name: "Termin", type: "date", order: 1 },
      { id: "p-sel", name: "Etap", type: "select", options: ["surowy", "biały"], order: 2 },
      { id: "p-multi", name: "Instalacje", type: "multi", options: ["ZW", "CW", "KAN"], order: 3 },
      { id: "p-check", name: "Odebrane", type: "checkbox", order: 4 },
    ] as PropDef[];
    const n = note({ props: { "p-num": 12.5, "p-date": "2026-12-20", "p-sel": "surowy", "p-multi": "ZW\nKAN", "p-check": 1 } });
    const { text, manifest } = synced(n, "Zakupy.md", defs);
    // Linia `props:` to mapa JSON po nazwach pól — edycja tak, jak zrobiłby to edytor tekstu na dysku.
    const line = /^props: (.*)$/m.exec(text)![1];
    const withProps = (patch: Record<string, unknown>) => text.replace(line, JSON.stringify({ ...JSON.parse(line), ...patch }));
    const op = reconcile({ notes: [n], folders: [], propDefs: defs, manifest, disk: [file("Zakupy.md", withProps({ Metry: "14,25", Termin: "2026-12-31", Etap: "biały" }))], newId }).ops[0];
    expect(op).toMatchObject({ kind: "patch", fields: { props: { "p-num": 14.25, "p-date": "2026-12-31", "p-sel": "biały", "p-multi": "ZW\nKAN", "p-check": 1 } } });
    // Wartość spoza typu (data „jutro”, wybór spoza listy) nie przechodzi do notatki.
    const bad = reconcile({ notes: [n], folders: [], propDefs: defs, manifest, disk: [file("Zakupy.md", withProps({ Termin: "jutro", Etap: "dach" }))], newId }).ops[0] as { fields?: { props?: Record<string, unknown> } };
    expect(bad.fields?.props?.["p-date"]).toBeUndefined();
    expect(bad.fields?.props?.["p-sel"]).toBeUndefined();
  });

  it("archiwizacja przeżywa drogę tam i z powrotem", () => {
    const text = noteFileText(note({ archived: true }), []);
    expect(fieldsFromFile(text, "Zakupy.md", [], newId).archived).toBe(true);
  });

  it("manifest o złym kształcie jest pusty, ścieżki z ucieczką odpadają; skrót niezależny od CRLF", () => {
    expect(cleanManifest(null)).toEqual(emptyManifest());
    expect(cleanManifest({ entries: { a: { path: "../x.md", hash: "1" }, b: { path: "ok.md", hash: "2" } } })).toEqual({ version: 1, entries: { b: { path: "ok.md", hash: "2" } } });
    expect(isNotePath(".notki/stan.json")).toBe(false);
    expect(textHash("a\r\nb")).toBe(textHash("a\nb"));
  });
});

describe("notatka, która trafiła do skarbca (audyt OWASP 2026-12-24)", () => {
  it("zmieniony na dysku plik nie wraca jako jawna notatka: zostaje i jest zgłoszony", () => {
    const n = note({});
    const { manifest, text } = synced(n, "Zakupy.md");
    const r = reconcile({ notes: [note({ title: "", content: "", locked: true })], folders: [], manifest, disk: [file("Zakupy.md", text + "\ndopisane")], newId });
    expect(r.ops).toEqual([]);
    expect(r.privateFiles).toEqual(["Zakupy.md"]);
  });

  it("usunięty z pliku `notki-id` nie zamienia treści prywatnej w nową notatkę", () => {
    const { manifest } = synced(note({}), "Zakupy.md");
    const r = reconcile({ notes: [note({ title: "", content: "", locked: true })], folders: [], manifest, disk: [file("Zakupy.md", "Mleko i tajemnica")], newId });
    expect(r.ops).toEqual([]);
    expect(r.privateFiles).toEqual(["Zakupy.md"]);
  });

  it("prywatna usunięta na dobre: niezmieniony plik znika, zmieniony zostaje i nie tworzy notatki", () => {
    const { manifest, disk, text } = synced(note({}), "Zakupy.md");
    const base = { notes: [], folders: [], manifest, newId, privateIds: new Set(["n1"]) };
    expect(kinds(reconcile({ ...base, disk }).ops)).toEqual(["remove:Zakupy.md"]);
    for (const changed of [text + "\ndopisane", "Mleko i tajemnica"]) {
      const r = reconcile({ ...base, disk: [file("Zakupy.md", changed)] });
      expect(r.ops).toEqual([]);
      expect(r.privateFiles).toEqual(["Zakupy.md"]);
      expect(r.manifest.entries.n1).toEqual(manifest.entries.n1);
    }
  });

  it("niezmieniony plik nadal znika z dysku", () => {
    const n = note({});
    const { manifest, disk } = synced(n, "Zakupy.md");
    expect(kinds(reconcile({ notes: [note({ title: "", content: "", locked: true })], folders: [], manifest, disk, newId }).ops)).toEqual(["remove:Zakupy.md"]);
  });
});
