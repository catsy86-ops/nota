import { describe, expect, it } from "vitest";
import { buildZip, createZipWriter, folderDirName, noteToMarkdownFile, safeFileName } from "./exportZip";
import { listZip } from "./import/zip";
import type { Note } from "@/lib/types/note";
import type { PropDef } from "@/lib/noteProps";

const note = (o: Partial<Note>): Note => ({
  id: "1", title: "", content: "", color: "default", pinned: false, archived: false, trashed: false, trashedAt: null,
  labels: [], reminder: null, priority: "none", images: [], checklist: [], folderId: null, order: 0, createdAt: 0, updatedAt: 0, ...o,
});

describe("exportZip", () => {
  it("czyści nazwy plików", () => {
    expect(safeFileName('a/b:c*"d"')).toBe("a b c d");
    expect(safeFileName("   ")).toBe("Bez tytułu");
    expect(safeFileName("..ukryty")).toBe("ukryty");
  });

  it("frontmatter niesie tytuł, etykiety i listę zadań z wcięciem", () => {
    const md = noteToMarkdownFile(note({
      title: 'Plan "A"', labels: ["praca", "dom"], content: "treść",
      checklist: [{ id: "a", text: "jedno", checked: false }, { id: "b", text: "pod", checked: true, indent: 1 }],
    }));
    expect(md).toContain('title: "Plan \\"A\\""');
    expect(md).toContain('tags: ["praca", "dom"]');
    expect(md).toContain("- [ ] jedno\n  - [x] pod");
  });

  it("katalog folderu o zarezerwowanej nazwie `_zalaczniki` dostaje podkreślnik", () => {
    expect(folderDirName("_Zalaczniki")).toBe("_Zalaczniki_");
    expect(folderDirName("Praca / dom")).toBe("Praca dom");
  });

  it("wpis `listLast` stoi na końcu spisu, a każdy wpis dalej czyta się ze swojego miejsca", async () => {
    const chunks: Uint8Array[] = [];
    const zip = createZipWriter((c) => { chunks.push(c); });
    zip.add("foto.png", new Uint8Array([1, 2, 3]), { listLast: true });
    zip.add("a.md", new Uint8Array([4]));
    zip.finish();
    const { entries } = listZip(Uint8Array.from(chunks.flatMap((c) => [...c])));
    expect(entries.map((e) => e.name)).toEqual(["a.md", "foto.png"]);
    expect([...await entries[0].read()]).toEqual([4]);
    expect([...await entries[1].read()]).toEqual([1, 2, 3]);
  });

  it("pusty zestaw daje poprawne puste archiwum", () => {
    expect(listZip(buildZip([])).entries).toEqual([]);
  });
});

describe("ikona w frontmatterze", () => {
  it("eksport zapisuje ikonę i ulubioną, a import je odczytuje", async () => {
    const { parseMarkdownNote } = await import("./import/markdown");
    const md = noteToMarkdownFile(note({ title: "Start", content: "x", icon: "🚀", favorite: true }));
    expect(md).toContain('icon: "🚀"');
    expect(md).toContain("favorite: true");
    const parsed = parseMarkdownNote(md, { path: "Start.md" });
    expect(parsed.icon).toBe("🚀");
    expect(parsed.favorite).toBe(true);
  });

  it("import odrzuca zbyt długą „ikonę” i nie dokłada pól, gdy ich nie ma", async () => {
    const { parseMarkdownNote } = await import("./import/markdown");
    const parsed = parseMarkdownNote('---\nicon: "to nie jest emoji"\n---\ntreść', { path: "A.md" });
    expect(parsed.icon).toBeUndefined();
    expect(parsed.favorite).toBeUndefined();
  });

  it("pola z wartością trafiają do jednego klucza `props`, puste pomijane; nazwa pola nie nadpisuje `title`", async () => {
    const defs: PropDef[] = [
      { id: "a", name: "title", type: "text", order: 1 },
      { id: "b", name: "Cena", type: "number", order: 0 },
      { id: "c", name: "Status", type: "select", options: ["x"], order: 2 },
    ];
    const md = noteToMarkdownFile(note({ title: "Ofert", props: { a: "t", b: 12.5 } }), defs);
    expect(md).toContain('title: "Ofert"');
    expect(md).toContain('props: {"Cena":"12,5","title":"t"}');
    expect(noteToMarkdownFile(note({ title: "Pusta", props: {} }), defs)).not.toContain("props:");
    // czytnik importu zostawia zwykłe pola nietknięte
    const { parseFrontmatter } = await import("./import/markdown");
    const parsed = parseFrontmatter(md).data;
    expect(parsed.title).toBe("Ofert");
  });
});

describe("aliasy w frontmatterze (sieć wiedzy)", () => {
  it("eksport zapisuje aliasy listą blokową; import odczytuje je z przecinkiem i cudzysłowem bez zmian", async () => {
    const { parseMarkdownNote } = await import("./import/markdown");
    const aliases = ["Łazienka", "Lipowa 5, piętro", 'Pion "A"', "C:\\plan"];
    const md = noteToMarkdownFile(note({ title: "Projekt łazienki", content: "x", aliases }));
    expect(md).toContain('aliases:\n  - "Łazienka"\n  - "Lipowa 5, piętro"');
    const parsed = parseMarkdownNote(md, { path: "Projekt łazienki.md" });
    expect(parsed.aliases).toEqual(aliases);
    expect(parsed.title).toBe("Projekt łazienki");
  });

  it("import: `alias` i `aliases` w nawiasach, bez aliasu równego tytułowi i duplikatów; bez aliasów — brak pola", async () => {
    const { parseMarkdownNote } = await import("./import/markdown");
    const parsed = parseMarkdownNote("---\ntitle: Pion\naliases: [Pion, pion główny, Pion główny]\nalias: Kanalizacja pionowa\n---\nx", { path: "Pion.md" });
    expect(parsed.aliases).toEqual(["pion główny", "Kanalizacja pionowa"]);
    expect(parseMarkdownNote("---\ntitle: X\n---\ny", { path: "X.md" }).aliases).toBeUndefined();
    expect(noteToMarkdownFile(note({ title: "X" }))).not.toContain("aliases");
  });

  it("tytuł z cudzysłowem i ukośnikiem wraca po eksporcie bez znaków ucieczki", async () => {
    const { parseMarkdownNote } = await import("./import/markdown");
    const md = noteToMarkdownFile(note({ title: 'Kran "Hansgrohe" 1\\2', content: "x" }));
    expect(parseMarkdownNote(md, { path: "a.md" }).title).toBe('Kran "Hansgrohe" 1\\2');
  });
});
