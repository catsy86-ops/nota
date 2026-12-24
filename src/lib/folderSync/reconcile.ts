import type { ChecklistItem, Folder, Note } from "@/lib/types/note";
import { parsePropInput, propNameKey, type NoteProps, type PropDef } from "@/lib/noteProps";
import { folderDirName, IMAGES_MARKER, noteToMarkdownFile, safeFileName } from "@/lib/exportZip";
import { parseFrontmatter, parseMarkdownNote, parsePropsFrontmatter } from "@/lib/import/markdown";
import { attachEmbed, galleryImages, imageEmbedRef } from "@/lib/imageEmbeds";
import { embedLineTargets } from "@/lib/embedLines";

/**
 * Faza 7 (plan rozbudowy 2026-10-23): folder `.md` na dysku w obie strony. Czysta logika uzgadniania — bez systemu
 * plików i bez magazynu, więc da się ją sprawdzić na atrapie.
 *
 * Tożsamość: każdy plik zapisany przez aplikację ma `notki-id` we frontmatterze, więc notatka i plik łączą się po id,
 * nie po ścieżce — utrata manifestu, przerwany przebieg albo przeniesienie pliku nie tworzą duplikatów.
 * Zmiana: skrót z ostatniej synchronizacji w manifeście `.notki/stan.json`. Zmieniona tylko jedna strona → wygrywa
 * ona; obie (albo brak skrótu i różna treść) → wygrywa aplikacja, a wersja z dysku trafia do historii notatki.
 */

export const MANIFEST_PATH = ".notki/stan.json";
/** Znacznik listy zadań w pliku: wszystko po nim to lista notatki, przed nim — treść (zadania w treści zostają treścią). */
export const CHECKLIST_MARKER = "<!-- lista zadań -->";
/** Rozszerzenie pliku obrazu z magazynu (`png`, `jpg`…); `undefined` — jeszcze nieznane albo typ, którego nie zapisujemy. */
export type ImageExt = (hash: string) => string | undefined;
const IMAGE_REF_RE = /^[0-9a-f]{64}$/;

/** Nazwy plików `_zalaczniki/` dla obrazów notatki (tylko klucze magazynu ze znanym rozszerzeniem). */
export function imageFileNames(images: readonly string[], imageExt: ImageExt): string[] {
  const out: string[] = [];
  for (const h of images) {
    const ext = IMAGE_REF_RE.test(h) ? imageExt(h) : undefined;
    if (ext && !out.includes(`${h}.${ext}`)) out.push(`${h}.${ext}`);
  }
  return out;
}
/**
 * F-1 planu końcowego: osadzenia `![[_zalaczniki/<sha256>.<ext>]]` (ścieżka od korzenia folderu, jak w Obsidianie)
 * po {@link IMAGES_MARKER}; odczyt z dysku kończy treść na znaczniku. Bez tych, które treść już osadza w swoim miejscu (B2.2).
 */
const imageEmbeds = (note: Note, imageExt: ImageExt) =>
  imageFileNames(galleryImages(note.images, note.content).map((g) => g.ref), imageExt).map(attachEmbed);
const ID_KEY = "notki-id";

export interface ManifestEntry { path: string; hash: string }
export interface Manifest { version: 1; entries: Record<string, ManifestEntry> }
export interface DiskFile { path: string; text: string; lastModified: number }

/** Pola notatki odczytane z pliku — to, co plik potrafi wyrazić. */
export interface FieldsFromDisk {
  title: string;
  content: string;
  checklist: ChecklistItem[];
  labels: string[];
  aliases: string[];
  pinned: boolean;
  favorite: boolean;
  archived: boolean;
  icon?: string;
  props: NoteProps;
  /** F-1 krok 2: klucze obrazów osadzonych w pliku (`![[_zalaczniki/<sha>.<ext>]]`) — do dodania do `note.images`. */
  images: string[];
}

export type FolderSyncOp =
  /** `id` — notatka, do której należy plik (przy błędzie zapisu jej zmiany czekają na następny przebieg). */
  | { kind: "write"; id: string; path: string; text: string }
  | { kind: "remove"; id: string; path: string }
  /** `folderPath` tylko przy przeniesieniu pliku na dysku (nazwy katalogów od korzenia). */
  | { kind: "patch"; id: string; fields: Partial<FieldsFromDisk>; folderPath?: string[] }
  | { kind: "create"; id: string; path: string; fields: FieldsFromDisk; folderPath: string[]; at: number }
  /** Plik usunięty na dysku przy niezmienionej notatce → notatka do kosza (da się przywrócić). */
  | { kind: "trash"; id: string }
  /** Obie strony zmienione: wersja z dysku do historii, w pliku zostaje wersja z aplikacji. */
  | { kind: "conflict"; id: string; diskTitle: string; diskContent: string };

export interface ReconcileResult {
  ops: FolderSyncOp[];
  manifest: Manifest;
  /** Notatki otwarte w edytorze — pominięte w tym przebiegu w obie strony. */
  deferred: number;
  /** Zmienione pliki notatek prywatnych: zostają na dysku, bo z ich treści powstałaby jawna notatka. */
  privateFiles: string[];
}

export const emptyManifest = (): Manifest => ({ version: 1, entries: {} });

/** Odczyt manifestu z pliku: zły kształt = pusty (pliki i tak łączą się po `notki-id`). */
export function cleanManifest(raw: unknown): Manifest {
  const out = emptyManifest();
  if (!raw || typeof raw !== "object") return out;
  const entries = (raw as { entries?: unknown }).entries;
  if (!entries || typeof entries !== "object") return out;
  for (const [id, e] of Object.entries(entries as Record<string, unknown>)) {
    const v = e as Partial<ManifestEntry> | null;
    if (v && typeof v.path === "string" && typeof v.hash === "string" && isNotePath(v.path)) out.entries[id] = { path: v.path, hash: v.hash };
  }
  return out;
}

/** Plik notatki: `.md` poza katalogami ukrytymi i `_zalaczniki`. Ścieżka względna, „/”. */
export function isNotePath(path: string): boolean {
  if (!/\.md$/i.test(path) || path.startsWith("/") || path.includes("\\")) return false;
  return path.split("/").every((part, i, all) => part !== "" && part !== ".." && (i === all.length - 1 || (!part.startsWith(".") && part !== "_zalaczniki")));
}

/** Skrót treści (FNV-1a, dwa ziarna → 16 znaków). Nie zabezpiecza niczego — wykrywa zmianę. */
export function textHash(text: string): string {
  const s = normalizeEol(text);
  let a = 0x811c9dc5, b = 0x01000193 ^ 0x5bd1e995;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193);
    b = Math.imul(b ^ c, 0x5bd1e995);
  }
  return (a >>> 0).toString(16).padStart(8, "0") + (b >>> 0).toString(16).padStart(8, "0");
}

const normalizeEol = (s: string) => s.replace(/\r\n?/g, "\n");
const quote = (s: string) => `"${s.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;

/**
 * Tekst pliku notatki: frontmatter eksportu ZIP + `notki-id` (+ `archived`), treść, a lista zadań po znaczniku
 * {@link CHECKLIST_MARKER} — komentarz HTML, którego Obsidian w podglądzie nie pokazuje.
 */
export function noteFileText(note: Note, propDefs: PropDef[], imageExt?: ImageExt): string {
  const head = noteToMarkdownFile({ ...note, checklist: [] }, propDefs);
  const extra = `${ID_KEY}: ${quote(note.id)}\n${note.archived ? "archived: true\n" : ""}`;
  // Pierwsze „\n---\n” to koniec frontmattera (otwierające „---” stoi na początku bez znaku nowej linii przed nim).
  let text = head.replace(/\n---\n/, `\n${extra}---\n`);
  const embeds = imageExt ? imageEmbeds(note, imageExt) : [];
  if (embeds.length) text = `${text.replace(/\n+$/, "\n")}\n${IMAGES_MARKER}\n${embeds.join("\n\n")}\n`;
  if (note.checklist.length) {
    const items = note.checklist.map((i) => `${i.indent ? "  " : ""}- [${i.checked ? "x" : " "}] ${i.text}`);
    text = `${text.replace(/\n+$/, "\n")}\n${CHECKLIST_MARKER}\n${items.join("\n")}\n`;
  }
  return text;
}

/** `notki-id` z frontmattera; brak = plik spoza aplikacji. */
export function fileNoteId(text: string): string | null {
  const v = parseFrontmatter(text).data[ID_KEY];
  const id = Array.isArray(v) ? v[0] : v;
  return typeof id === "string" && /^[\w-]{1,64}$/.test(id) ? id : null;
}

const TASK_RE = /^(\s*)[-*+]\s+\[([ xX])\]\s+(.*)$/;

function parseTasks(lines: string[], prev: ChecklistItem[], newId: () => string): ChecklistItem[] {
  const free = new Map<string, ChecklistItem[]>();
  for (const item of prev) free.set(item.text, [...(free.get(item.text) ?? []), item]);
  const out: ChecklistItem[] = [];
  for (const line of lines) {
    const m = TASK_RE.exec(line);
    const text = m?.[3].trim();
    if (!m || !text) continue;
    const reuse = free.get(text)?.shift();
    out.push({ id: reuse?.id ?? newId(), text, checked: m[2] !== " ", ...(m[1].length > 0 ? { indent: 1 as const } : {}) });
  }
  return out;
}

/** Pola własne po nazwie (jak w eksporcie) → po id definicji; nieznane nazwy odpadają. */
function propsFrom(raw: string, defs: PropDef[]): NoteProps {
  const byName = new Map(defs.map((d) => [propNameKey(d.name), d]));
  const out: NoteProps = {};
  for (const [name, value] of Object.entries(parsePropsFrontmatter(raw))) {
    const def = byName.get(propNameKey(name));
    const v = def && parsePropInput(def, String(value));
    if (def && v !== null && v !== undefined) out[def.id] = v;
  }
  return out;
}

/** Klucze obrazów z osadzeń w osobnych liniach pliku (poza kodem, przed listą zadań), bez powtórzeń. */
function fileImageRefs(lines: string[]): string[] {
  const at = lines.findIndex((l) => l.trim() === CHECKLIST_MARKER);
  const head = at < 0 ? lines : lines.slice(0, at);
  const refs = embedLineTargets(head).flatMap((t) => (t === null ? [] : [imageEmbedRef(t)]));
  return [...new Set(refs.filter((r): r is string => r !== null))];
}

/**
 * Pola z pliku. Plik aplikacji (`notki-id`): tytuł tylko z frontmattera, treść w całości przed znacznikiem listy,
 * lista po nim. Plik spoza aplikacji: jak import Markdown (tytuł z nazwy, końcowe zadania = lista). Id pozycji listy
 * o tym samym tekście zostają.
 */
export function fieldsFromFile(text: string, path: string, prev: ChecklistItem[], newId: () => string, propDefs: PropDef[] = []): FieldsFromDisk {
  const parsed = parseMarkdownNote(text, { path });
  const { data, body } = parseFrontmatter(text);
  const own = fileNoteId(text) !== null;
  let title = parsed.title;
  let content = parsed.content;
  let checklist: ChecklistItem[];
  if (own) {
    const t = data.title;
    title = (Array.isArray(t) ? t[0] ?? "" : t ?? "").trim();
    const lines = normalizeEol(body).split("\n");
    const at = lines.findIndex((l) => l.trim() === CHECKLIST_MARKER);
    const imgAt = lines.findIndex((l) => l.trim() === IMAGES_MARKER);
    const cut = [at, imgAt].filter((i) => i >= 0);
    content = (cut.length ? lines.slice(0, Math.min(...cut)) : lines).join("\n").trim();
    checklist = at < 0 ? [] : parseTasks(lines.slice(at + 1), prev, newId);
  } else {
    const lines = normalizeEol(body).split("\n");
    let end = lines.length;
    while (end > 0 && lines[end - 1].trim() === "") end--;
    let start = end;
    while (start > 0 && TASK_RE.test(lines[start - 1])) start--;
    checklist = parseTasks(lines.slice(start, end), prev, newId);
  }
  const rawProps = data.props;
  return {
    title,
    content,
    checklist,
    labels: parsed.labels,
    aliases: parsed.aliases ?? [],
    pinned: parsed.pinned,
    favorite: parsed.favorite === true,
    archived: parsed.archived,
    ...(parsed.icon ? { icon: parsed.icon } : {}),
    images: fileImageRefs(normalizeEol(body).split("\n")),
    props: propsFrom(Array.isArray(rawProps) ? rawProps[0] ?? "" : rawProps ?? "", propDefs),
  };
}

/** Katalogi notatki od korzenia. */
function folderDirs(folderId: string | null | undefined, byId: Map<string, Folder>): string[] {
  const parts: string[] = [];
  let cur = folderId ? byId.get(folderId) : undefined;
  for (let guard = 0; cur && guard < 20; guard++) {
    parts.unshift(folderDirName(cur.name));
    cur = cur.parentId ? byId.get(cur.parentId) : undefined;
  }
  return parts;
}

const dirOf = (path: string) => path.split("/").slice(0, -1);
const baseOf = (path: string) => (path.split("/").pop() ?? path).replace(/\.md$/i, "");
/** Nazwa pliku bez numeru „(2)” dodanego przy powtórzonym tytule. */
const plainBase = (path: string) => baseOf(path).replace(/ \(\d+\)$/, "");
const noteBase = (n: Pick<Note, "title" | "content">) => safeFileName(n.title.trim() || n.content.trim().split("\n")[0] || "");
const lc = (s: string) => s.toLowerCase();

/** Czy pola z pliku mówią to samo co notatka (tytuł, treść, lista, etykiety). */
function sameAsNote(f: FieldsFromDisk, n: Note): boolean {
  const list = (items: ChecklistItem[]) => items.map((i) => `${i.indent ? 1 : 0}${i.checked ? "x" : " "}${i.text}`).join("\n");
  return f.title === n.title.trim() && f.content === n.content.trim() && list(f.checklist) === list(n.checklist)
    && [...f.labels].sort().join("\n") === [...n.labels].sort().join("\n");
}

interface ReconcileInput {
  /** Wszystkie notatki (też kosz i prywatne — do rozpoznania cudzego `notki-id`). */
  notes: readonly Note[];
  folders: readonly Folder[];
  propDefs?: PropDef[];
  manifest: Manifest;
  disk: readonly DiskFile[];
  newId: () => string;
  /** Notatki otwarte w edytorze: w tym przebiegu ani zapis pliku, ani zmiana z dysku. */
  editing?: ReadonlySet<string>;
  now?: number;
  /** F-1: rozszerzenia obrazów z magazynu; bez tego plik nie ma sekcji obrazów (jak przed F-1). */
  imageExt?: ImageExt;
  /** Id widziane kiedyś jako prywatne, także notatek już usuniętych. */
  privateIds?: ReadonlySet<string>;
}

export function reconcile({ notes, folders, propDefs = [], manifest, disk, newId, editing = new Set(), now = Date.now(), imageExt, privateIds = new Set() }: ReconcileInput): ReconcileResult {
  const byFolder = new Map(folders.map((f) => [f.id, f]));
  const allIds = new Set(notes.map((n) => n.id));
  // Notatki prywatne i kosz nigdy nie trafiają na dysk (zasada przekrojowa 3).
  const eligible = new Map(notes.filter((n) => !n.locked && !n.trashed).map((n) => [n.id, n]));
  const files = disk.filter((f) => isNotePath(f.path));
  const ops: FolderSyncOp[] = [];
  const next = emptyManifest();
  const taken = new Set<string>(); // ścieżki zajęte w tym przebiegu (lowercase)
  const consumed = new Set<DiskFile>();
  let deferred = 0;

  // Łączenie plików z notatkami: najpierw po `notki-id`, potem (plik bez id) po ścieżce z manifestu.
  const fileOf = new Map<string, DiskFile>();
  const idOfFile = new Map<DiskFile, string | null>();
  for (const f of files) {
    const id = fileNoteId(f.text);
    idOfFile.set(f, id);
    if (id && !fileOf.has(id)) fileOf.set(id, f);
  }
  const byPath = new Map(files.map((f) => [lc(f.path), f]));
  for (const [id, e] of Object.entries(manifest.entries)) {
    const f = byPath.get(lc(e.path));
    if (f && !fileOf.has(id) && idOfFile.get(f) === null) fileOf.set(id, f);
  }
  for (const f of files) taken.add(lc(f.path));

  const freePath = (n: Note, keep?: string): string => {
    const dirs = folderDirs(n.folderId, byFolder);
    const prefix = dirs.length ? `${dirs.join("/")}/` : "";
    const base = noteBase(n);
    // Dotychczasowa ścieżka zostaje, jeśli pasuje do tytułu i folderu (także z numerem „(2)”).
    if (keep && lc(dirOf(keep).join("/")) === lc(dirs.join("/")) && lc(plainBase(keep)) === lc(base)) return keep;
    let path = `${prefix}${base}.md`;
    for (let i = 2; taken.has(lc(path)) && lc(path) !== lc(keep ?? ""); i++) path = `${prefix}${base} (${i}).md`;
    return path;
  };
  const write = (n: Note, path: string, oldPath?: string) => {
    const text = noteFileText(n, propDefs, imageExt);
    ops.push({ kind: "write", id: n.id, path, text });
    if (oldPath && lc(oldPath) !== lc(path)) { ops.push({ kind: "remove", id: n.id, path: oldPath }); taken.delete(lc(oldPath)); }
    taken.add(lc(path));
    next.entries[n.id] = { path, hash: textHash(text) };
  };
  const keepEntry = (id: string) => { if (manifest.entries[id]) next.entries[id] = manifest.entries[id]; };

  // 1. Notatki z aplikacji.
  for (const note of eligible.values()) {
    const file = fileOf.get(note.id);
    const entry = manifest.entries[note.id];
    if (file) consumed.add(file);
    if (editing.has(note.id)) { keepEntry(note.id); deferred++; continue; }
    if (!file) {
      if (entry && textHash(noteFileText(note, propDefs, imageExt)) === entry.hash) ops.push({ kind: "trash", id: note.id }); // usunięty na dysku
      else write(note, freePath(note, entry?.path)); // nowa notatka albo zmieniona po usunięciu pliku — zmiana wygrywa
      continue;
    }
    const appText = noteFileText(note, propDefs, imageExt);
    const appHash = textHash(appText);
    const diskHash = textHash(file.text);
    const moved = entry !== undefined && lc(entry.path) !== lc(file.path);
    const appChanged = entry === undefined || appHash !== entry.hash;
    const diskContentChanged = entry === undefined || diskHash !== entry.hash;
    const diskChanged = diskContentChanged || moved;

    // Przeniesienie albo zmiana nazwy na dysku: nowy katalog = nowy folder; nowa nazwa (nie sam numer ani zamienione znaki) = nowy tytuł.
    let pathPatch: { title?: string; folderPath?: string[] } | null = null;
    if (moved) {
      pathPatch = {};
      const dirs = dirOf(file.path);
      if (lc(dirs.join("/")) !== lc(folderDirs(note.folderId, byFolder).join("/"))) pathPatch.folderPath = dirs;
      if (lc(plainBase(file.path)) !== lc(noteBase(note))) pathPatch.title = plainBase(file.path);
    }
    const pathFields = pathPatch?.title !== undefined ? { title: pathPatch.title } : {};

    if (!appChanged && !diskChanged) {
      const path = freePath(note, file.path);
      if (path !== file.path) write(note, path, file.path); // folder przemianowany w aplikacji
      else next.entries[note.id] = { path: file.path, hash: entry!.hash };
    } else if (appChanged && !diskChanged) {
      if (pathPatch) {
        // Plik przeniesiony na dysku, treść zmieniona w aplikacji: najpierw przyjmujemy nowe miejsce, plik zostaje tam.
        ops.push({ kind: "patch", id: note.id, fields: pathFields, ...(pathPatch.folderPath ? { folderPath: pathPatch.folderPath } : {}) });
        write(note, file.path);
      } else write(note, freePath(note, file.path), file.path);
    } else if (!appChanged && diskChanged) {
      // Samo przeniesienie: tylko tytuł/folder z nowej ścieżki. Zmieniona treść: wszystkie pola z pliku.
      const fields = diskContentChanged ? { ...fieldsFromFile(file.text, file.path, note.checklist, newId, propDefs), ...pathFields } : pathFields;
      if (Object.keys(fields).length || pathPatch?.folderPath) ops.push({ kind: "patch", id: note.id, fields, ...(pathPatch?.folderPath ? { folderPath: pathPatch.folderPath } : {}) });
      taken.add(lc(file.path));
      next.entries[note.id] = { path: file.path, hash: diskHash };
    } else {
      const fromDisk = fieldsFromFile(file.text, file.path, note.checklist, newId, propDefs);
      // Ta sama treść inaczej zapisana (np. po przerwanym przebiegu albo bez manifestu) to nie konflikt.
      if (!sameAsNote(fromDisk, note)) ops.push({ kind: "conflict", id: note.id, diskTitle: fromDisk.title, diskContent: fromDisk.content });
      if (pathPatch) {
        ops.push({ kind: "patch", id: note.id, fields: pathFields, ...(pathPatch.folderPath ? { folderPath: pathPatch.folderPath } : {}) });
        write(note, file.path);
      } else write(note, freePath(note, file.path), file.path);
    }
  }

  // 2. Pliki bez notatki w aplikacji.
  // Prywatna i już usunięta z dokumentu też się liczy: z jej pliku nie może powstać jawna notatka.
  const goneIds = new Set([...privateIds].filter((id) => !allIds.has(id)));
  const lockedIds = new Set([...notes.filter((n) => n.locked).map((n) => n.id), ...goneIds]);
  const lockedByPath = new Map([...lockedIds].flatMap((id) => (manifest.entries[id] ? [[lc(manifest.entries[id].path), id] as const] : [])));
  const privateFiles: string[] = [];
  for (const file of files) {
    if (consumed.has(file)) continue;
    const id = idOfFile.get(file) ?? null;
    if (id && editing.has(id)) continue;
    const entry = id ? manifest.entries[id] : undefined;
    // Notatka usunięta, w koszu albo prywatna: plik znika, jeśli nikt go nie zmienił od ostatniej synchronizacji.
    // Tylko spod własnej ścieżki: kopia pliku zrobiona na dysku (ten sam `notki-id`) nie znika, tylko staje się nową notatką.
    if (id && (allIds.has(id) || goneIds.has(id)) && !eligible.has(id) && entry && lc(entry.path) === lc(file.path) && textHash(file.text) === entry.hash) {
      ops.push({ kind: "remove", id, path: file.path });
      taken.delete(lc(file.path));
      continue;
    }
    // Także po ścieżce: ktoś mógł usunąć z pliku `notki-id`, a to nadal treść notatki prywatnej.
    const lockedId = id ? (lockedIds.has(id) ? id : null) : lockedByPath.get(lc(file.path)) ?? null;
    if (lockedId) {
      privateFiles.push(file.path);
      if (manifest.entries[lockedId]) next.entries[lockedId] = manifest.entries[lockedId];
      continue;
    }
    // Nowa notatka z pliku. `notki-id` nieznany w aplikacji (np. przerwany przebieg) zostaje; zajęty przez inną notatkę — nowy.
    const noteId = id && !allIds.has(id) ? id : newId();
    const fields = fieldsFromFile(file.text, file.path, [], newId, propDefs);
    const at = file.lastModified > 0 ? file.lastModified : now;
    const draft = { id: noteId, color: "default", trashed: false, trashedAt: null, reminder: null, priority: "none", folderId: null, order: 0, createdAt: at, updatedAt: at, ...fields } as Note;
    // Plik dostaje `notki-id` przed utworzeniem notatki (kolejność w `syncFolder`) — przerwany przebieg jej nie zdubluje.
    const text = noteFileText(draft, propDefs, imageExt);
    if (normalizeEol(text) !== normalizeEol(file.text)) ops.push({ kind: "write", id: noteId, path: file.path, text });
    ops.push({ kind: "create", id: noteId, path: file.path, fields, folderPath: dirOf(file.path), at });
    next.entries[noteId] = { path: file.path, hash: textHash(text) };
  }

  return { ops, manifest: next, deferred, privateFiles };
}
