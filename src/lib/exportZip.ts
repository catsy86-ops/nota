import { format } from "date-fns";
import type { Note } from "@/lib/types/note";
import { filledPropEntries, type PropDef } from "@/lib/noteProps";
import { ATTACH_DIR } from "@/lib/wikiLinks";

/**
 * Klocki eksportu do plików: zapis archiwum ZIP, bezpieczne nazwy i notatka jako plik `.md` (frontmatter zgodny
 * z importem z Obsidiana/Markdown — `import/markdown.ts`). Eksport notatek ze zdjęciami składa z nich `notesZip.ts`.
 */

const TEXT = new TextEncoder();

let CRC_TABLE: Uint32Array | null = null;
export function crc32(bytes: Uint8Array): number {
  if (!CRC_TABLE) {
    CRC_TABLE = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      CRC_TABLE[n] = c >>> 0;
    }
  }
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

export interface ZipEntry { name: string; data: Uint8Array }

const u16 = (v: number) => new Uint8Array([v & 0xff, (v >>> 8) & 0xff]);
const u32 = (v: number) => new Uint8Array([v & 0xff, (v >>> 8) & 0xff, (v >>> 16) & 0xff, (v >>> 24) & 0xff]);
/** Skleja kawałki bajtów w jeden. */
export function cat(parts: readonly Uint8Array[]): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

interface ZipWriter {
  /** `listLast` — wpis na końcu spisu treści: import czyta spis po kolei i przy limicie plików ucina koniec. */
  add(name: string, data: Uint8Array, opts?: { listLast?: boolean }): void;
  /** Spis treści i zakończenie archiwum. */
  finish(): void;
}

/**
 * Archiwum ZIP bez kompresji (metoda 0 — zdjęcia są już skompresowane), nazwy w UTF-8, bez ZIP64. Kawałki idą do `push`
 * od razu, w kolejności w pliku, więc wołający nie musi trzymać wszystkich wpisów w pamięci naraz.
 */
export function createZipWriter(push: (chunk: Uint8Array) => void, now: Date = new Date()): ZipWriter {
  const dosTime = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
  const dosDate = ((Math.max(1980, now.getFullYear()) - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  const flags = 0x0800; // nazwy UTF-8
  const central: Uint8Array[] = [];
  const centralLast: Uint8Array[] = [];
  let offset = 0;
  let count = 0;

  return {
    add(rawName, data, opts) {
      const name = TEXT.encode(rawName);
      const crc = crc32(data);
      const local = cat([
        u32(0x04034b50), u16(20), u16(flags), u16(0), u16(dosTime), u16(dosDate),
        u32(crc), u32(data.length), u32(data.length), u16(name.length), u16(0), name,
      ]);
      // Bez ZIP64 większe liczby zawinęłyby się po cichu i plik byłby uszkodzony.
      if (count + 1 >= 0xffff || offset + local.length + data.length >= 0xffffffff) throw new Error("Za dużo danych na jedno archiwum ZIP");
      push(local);
      push(data);
      (opts?.listLast ? centralLast : central).push(cat([
        u32(0x02014b50), u16(20), u16(20), u16(flags), u16(0), u16(dosTime), u16(dosDate),
        u32(crc), u32(data.length), u32(data.length), u16(name.length), u16(0), u16(0),
        u16(0), u16(0), u32(0), u32(offset), name,
      ]));
      offset += local.length + data.length;
      count++;
    },
    finish() {
      const list = cat([...central, ...centralLast]);
      push(list);
      push(cat([u32(0x06054b50), u16(0), u16(0), u16(count), u16(count), u32(list.length), u32(offset), u16(0)]));
    },
  };
}

/** Całe archiwum naraz, w jednym buforze. */
export function buildZip(entries: ZipEntry[], now: Date = new Date()): Uint8Array {
  const chunks: Uint8Array[] = [];
  const zip = createZipWriter((c) => { chunks.push(c); }, now);
  for (const e of entries) zip.add(e.name, e.data);
  zip.finish();
  return cat(chunks);
}

/** Nazwa pliku/katalogu bez znaków zakazanych w systemach plików. */
export function safeFileName(raw: string, fallback = "Bez tytułu"): string {
  // Znaki sterujące są tu celem usunięcia — reguła no-control-regex to fałszywy alarm.
  // eslint-disable-next-line no-control-regex -- znaki sterujące są celem usunięcia
  const cleaned = raw.replace(/[\\/:*?"<>|\u0000-\u001f]/g, " ").replace(/\s+/g, " ").trim().replace(/^\.+/, "").slice(0, 80).trim();
  return cleaned || fallback;
}

/** Nazwa katalogu folderu notatek: `safeFileName`, a `_zalaczniki` (zarezerwowany na obrazy) dostaje podkreślnik na końcu. */
export function folderDirName(name: string): string {
  const s = safeFileName(name, "Folder");
  return s.toLowerCase() === ATTACH_DIR ? `${s}_` : s;
}

/**
 * Obrazy notatki spoza treści stoją w pliku `.md` po tym znaczniku (folder na dysku F-1 i eksport ZIP). Komentarz HTML,
 * więc podgląd Obsidiana go nie pokazuje.
 */
export const IMAGES_MARKER = "<!-- obrazy -->";

const quote = (s: string) => `"${s.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
const stamp = (ms: number) => format(new Date(ms), "yyyy-MM-dd HH:mm");

/** Jedna notatka jako plik `.md`: frontmatter + treść + lista zadań na końcu. Pola jako jeden klucz `props` (mapa JSON = poprawny YAML), żeby nazwa pola nie zderzyła się z `title`/`tags`. */
export function noteToMarkdownFile(note: Note, propDefs: PropDef[] = []): string {
  const fm: string[] = ["---"];
  if (note.title.trim()) fm.push(`title: ${quote(note.title.trim())}`);
  if (note.labels.length) fm.push(`tags: [${note.labels.map(quote).join(", ")}]`);
  // Aliasy jak w Obsidianie; lista blokowa, bo alias może mieć przecinek (lista w nawiasach dzieli się po przecinku).
  if (note.aliases?.length) fm.push("aliases:", ...note.aliases.map((a) => `  - ${quote(a)}`));
  fm.push(`created: ${stamp(note.createdAt)}`);
  fm.push(`updated: ${stamp(note.updatedAt)}`);
  if (note.reminder) fm.push(`reminder: ${stamp(note.reminder)}`);
  if (note.pinned) fm.push("pinned: true");
  if (note.icon) fm.push(`icon: ${quote(note.icon)}`);
  if (note.favorite) fm.push("favorite: true");
  const props = Object.fromEntries(filledPropEntries(propDefs, note.props));
  if (Object.keys(props).length) fm.push(`props: ${JSON.stringify(props)}`);
  fm.push("---", "");
  const body: string[] = [];
  if (note.content.trim()) body.push(note.content.trim());
  if (note.checklist.length) {
    if (body.length) body.push("");
    for (const i of note.checklist) body.push(`${i.indent ? "  " : ""}- [${i.checked ? "x" : " "}] ${i.text}`);
  }
  return fm.join("\n") + body.join("\n") + "\n";
}
