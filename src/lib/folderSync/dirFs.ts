import { isNotePath, MANIFEST_PATH, type DiskFile, type Manifest } from "./reconcile";
import { ATTACH_DIR } from "@/lib/imageEmbeds";

/** Folder notatek widziany przez synchronizację — osobno od File System Access, żeby testy szły na atrapie w pamięci. */
export interface DirFs {
  /** Wszystkie pliki notatek (`isNotePath`) z podkatalogami. */
  list(): Promise<DiskFile[]>;
  write(path: string, text: string): Promise<void>;
  remove(path: string): Promise<void>;
  readManifest(): Promise<unknown>;
  writeManifest(manifest: Manifest): Promise<void>;
  /** F-1: nazwy plików w `_zalaczniki/` (bez podkatalogów). */
  listAttachments(): Promise<Set<string>>;
  /** F-1: zapis pliku obrazu w `_zalaczniki/`; nazwa sprawdzona przez `isAttachmentName`. */
  writeAttachment(name: string, data: Blob): Promise<void>;
  /** F-1 krok 2: plik obrazu z `_zalaczniki/` po kluczu (rozszerzenia z {@link READ_EXTS}); brak albo ponad limit — `undefined`. */
  readAttachment(hash: string): Promise<Blob | undefined>;
}

/** Rozszerzenia czytane z dysku (Obsidian nazywa pliki JPEG też `.jpeg`). */
const READ_EXTS = ["png", "jpg", "jpeg", "webp", "gif"];
/** Obraz z dysku większy niż to nie wchodzi do magazynu (limit jak przy wklejaniu). */
export const MAX_ATTACH_READ_BYTES = 2 * 1024 * 1024;

/** Nazwa pliku w `_zalaczniki/` zapisywana przez aplikację: skrót SHA-256 i rozszerzenie obrazu. */
export const isAttachmentName = (name: string) => /^[0-9a-f]{64}[.](png|jpg|webp|gif)$/.test(name);

/** Plik większy niż to nie jest notatką (np. wklejony eksport) — pomijamy, zamiast wczytywać megabajty do Yjs. */
const MAX_NOTE_FILE_BYTES = 1024 * 1024;

type Entries = { entries(): AsyncIterable<[string, FileSystemHandle]> };

/** Ostatnio przeczytany plik: przy tej samej dacie zmiany i rozmiarze tekst bierzemy z pamięci, bez czytania dysku. */
type ReadCache = Map<string, { lastModified: number; size: number; text: string }>;

async function walk(dir: FileSystemDirectoryHandle, prefix: string, out: DiskFile[], cache: ReadCache, seen: Set<string>): Promise<void> {
  for await (const [name, handle] of (dir as unknown as Entries).entries()) {
    const path = prefix + name;
    if (handle.kind === "directory") {
      // Katalogi ukryte (`.notki`, `.obsidian`, `.git`) i załączniki nie są notatkami.
      if (name.startsWith(".") || name === ATTACH_DIR) continue;
      await walk(handle as FileSystemDirectoryHandle, `${path}/`, out, cache, seen);
    } else if (isNotePath(path)) {
      const file = await (handle as FileSystemFileHandle).getFile();
      if (file.size > MAX_NOTE_FILE_BYTES) continue;
      seen.add(path);
      const hit = cache.get(path);
      const text = hit && hit.lastModified === file.lastModified && hit.size === file.size ? hit.text : await file.text();
      cache.set(path, { lastModified: file.lastModified, size: file.size, text });
      out.push({ path, text, lastModified: file.lastModified });
    }
  }
}

async function dirFor(root: FileSystemDirectoryHandle, parts: string[], create: boolean): Promise<FileSystemDirectoryHandle> {
  let dir = root;
  for (const part of parts) dir = await dir.getDirectoryHandle(part, { create });
  return dir;
}

async function writeText(root: FileSystemDirectoryHandle, path: string, text: string): Promise<void> {
  const parts = path.split("/");
  const dir = await dirFor(root, parts.slice(0, -1), true);
  const writable = await (await dir.getFileHandle(parts[parts.length - 1], { create: true })).createWritable();
  await writable.write(text);
  await writable.close();
}

/** Adapter na wybranym folderze (Chrome, Edge). Ścieżki zawsze względne, sprawdzone przez `isNotePath`. */
export function handleFs(root: FileSystemDirectoryHandle): DirFs {
  const cache: ReadCache = new Map();
  return {
    async list() {
      const out: DiskFile[] = [];
      const seen = new Set<string>();
      await walk(root, "", out, cache, seen);
      for (const path of cache.keys()) if (!seen.has(path)) cache.delete(path);
      return out;
    },
    async write(path, text) {
      if (!isNotePath(path)) throw new Error(`Zła ścieżka notatki: ${path}`);
      await writeText(root, path, text);
    },
    async remove(path) {
      if (!isNotePath(path)) return;
      const parts = path.split("/");
      try {
        const dir = await dirFor(root, parts.slice(0, -1), false);
        await dir.removeEntry(parts[parts.length - 1]);
      } catch { /* już nie ma — o to chodziło */ }
    },
    async readManifest() {
      try {
        const [dirName, fileName] = MANIFEST_PATH.split("/");
        const file = await (await (await root.getDirectoryHandle(dirName)).getFileHandle(fileName)).getFile();
        return JSON.parse(await file.text());
      } catch {
        return null;
      }
    },
    async writeManifest(manifest) {
      await writeText(root, MANIFEST_PATH, JSON.stringify(manifest));
    },
    async listAttachments() {
      const out = new Set<string>();
      try {
        const dir = await root.getDirectoryHandle(ATTACH_DIR);
        for await (const [name, handle] of (dir as unknown as Entries).entries()) if (handle.kind === "file") out.add(name);
      } catch { /* katalogu jeszcze nie ma */ }
      return out;
    },
    async writeAttachment(name, data) {
      if (!isAttachmentName(name)) throw new Error(`Zła nazwa załącznika: ${name}`);
      const dir = await root.getDirectoryHandle(ATTACH_DIR, { create: true });
      const writable = await (await dir.getFileHandle(name, { create: true })).createWritable();
      await writable.write(data);
      await writable.close();
    },
    async readAttachment(hash) {
      if (!/^[0-9a-f]{64}$/.test(hash)) return undefined;
      let dir: FileSystemDirectoryHandle;
      try { dir = await root.getDirectoryHandle(ATTACH_DIR); } catch { return undefined; }
      for (const ext of READ_EXTS) {
        try {
          const file = await (await dir.getFileHandle(`${hash}.${ext}`)).getFile();
          return file.size <= MAX_ATTACH_READ_BYTES ? file : undefined;
        } catch { /* inne rozszerzenie */ }
      }
      return undefined;
    },
  };
}

/** Atrapa w pamięci: testy i e2e bez dostępu do dysku. */
export function memoryFs(initial: Record<string, string> = {}): DirFs & { files: Map<string, string>; blobs: Map<string, Blob> } {
  const files = new Map(Object.entries(initial));
  /** Bajty plików z `_zalaczniki/` (nazwa → Blob) — do testów odczytu obrazów z dysku. */
  const blobs = new Map<string, Blob>();
  return {
    files,
    blobs,
    async list() {
      return [...files].filter(([p]) => isNotePath(p)).map(([path, text]) => ({ path, text, lastModified: 0 }));
    },
    async write(path, text) { files.set(path, text); },
    async remove(path) { files.delete(path); },
    async readManifest() {
      const raw = files.get(MANIFEST_PATH);
      return raw ? JSON.parse(raw) : null;
    },
    async writeManifest(manifest) { files.set(MANIFEST_PATH, JSON.stringify(manifest)); },
    async listAttachments() {
      const prefix = `${ATTACH_DIR}/`;
      return new Set([...files.keys()].filter((p) => p.startsWith(prefix)).map((p) => p.slice(prefix.length)));
    },
    async writeAttachment(name, data) {
      if (!isAttachmentName(name)) throw new Error(`Zła nazwa załącznika: ${name}`);
      files.set(`${ATTACH_DIR}/${name}`, `[${data.type}, ${data.size} B]`);
      blobs.set(name, data);
    },
    async readAttachment(hash) {
      if (!/^[0-9a-f]{64}$/.test(hash)) return undefined;
      for (const ext of READ_EXTS) {
        const b = blobs.get(`${hash}.${ext}`);
        if (b) return b.size <= MAX_ATTACH_READ_BYTES ? b : undefined;
      }
      return undefined;
    },
  };
}
