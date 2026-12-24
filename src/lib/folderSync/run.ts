import type { Folder, Note } from "@/lib/types/note";
import type { PropDef } from "@/lib/noteProps";
import type { DirFs } from "./dirFs";
import { cleanManifest, imageFileNames, reconcile, type FieldsFromDisk } from "./reconcile";
import { IMAGE_EXT_BY_TYPE } from "@/lib/imageEmbeds";
import { logDiag } from "@/lib/diagnostics";
import { sha256Hex } from "@/lib/sha256";

/** Magazyn widziany przez synchronizację folderu — w aplikacji `yjsStore`, w testach atrapa. */
export interface FolderSyncStore {
  notes(): Note[];
  folders(): Folder[];
  propDefs(): PropDef[];
  patch(id: string, updates: Partial<Omit<Note, "id" | "createdAt">>): void;
  create(note: Note): void;
  trash(id: string): void;
  /** Folder o tej ścieżce nazw (istniejący bez względu na wielkość liter albo nowy); `[]` = bez folderu. */
  ensureFolder(names: string[]): string | null;
  saveVersion(id: string, title: string, content: string): void;
  /** Id notatek, które to urządzenie widziało jako prywatne, także usuniętych (`readSeenPrivate`). */
  privateIds?(): ReadonlySet<string>;
  /** Notatka otwarta w edytorze: pomijana w obie strony, żeby nie przeskoczył kursor i nie powstał konflikt w trakcie pisania. */
  isEditing(id: string): boolean;
  /** F-1: obraz z magazynu po kluczu (SHA-256); brak — nie ma go na tym urządzeniu (jeszcze nie dotarł). */
  image?(hash: string): Promise<Blob | undefined>;
  /** F-1 krok 2: czy magazyn ma już bajty obrazu (klucz SHA-256). */
  hasImage?(hash: string): Promise<boolean>;
  /** F-1 krok 2: zapis obrazu z dysku; zwraca klucz (SHA-256 bajtów). */
  putImage?(blob: Blob): Promise<string>;
}

export interface FolderSyncReport {
  written: number;
  removed: number;
  imported: number;
  created: number;
  trashed: number;
  conflicts: number;
  /** Zmienione pliki notatek, które są teraz w skarbcu — pominięte. */
  privateFiles?: number;
  /** Notatki pominięte, bo są otwarte w edytorze. */
  deferred: number;
  /** Pliki, których nie udało się zapisać ani usunąć — ich notatki czekają na następny przebieg. */
  failed: number;
  /** F-1: zapisane pliki obrazów w `_zalaczniki/`. */
  attachments: number;
}

/** Rozszerzenie po kluczu — klucz to skrót treści, więc wpis nigdy się nie zmienia. `""` — typ, którego nie zapisujemy. */
const extCache = new Map<string, string>();
/** Najwięcej nowych plików obrazów w jednym przebiegu (reszta w następnych — pierwszy przebieg nie blokuje karty). */
const ATTACH_PER_PASS = 50;

const fieldsToNote = (f: Partial<FieldsFromDisk>): Partial<Note> => {
  const out: Partial<Note> = {};
  if (f.title !== undefined) out.title = f.title;
  if (f.content !== undefined) out.content = f.content;
  if (f.checklist !== undefined) out.checklist = f.checklist;
  if (f.labels !== undefined) out.labels = f.labels;
  if (f.aliases !== undefined) out.aliases = f.aliases;
  if (f.pinned !== undefined) out.pinned = f.pinned;
  if (f.favorite !== undefined) out.favorite = f.favorite;
  if (f.archived !== undefined) out.archived = f.archived;
  if (f.icon !== undefined) out.icon = f.icon;
  if (f.props !== undefined) out.props = f.props;
  if (f.images !== undefined) out.images = f.images;
  return out;
};

/** Nagłówek PNG, JPEG, GIF albo WebP — typ z rozszerzenia pliku nie wystarcza. */
function looksLikeImage(b: Uint8Array): boolean {
  const at = (i: number, s: string) => [...s].every((c, k) => b[i + k] === c.charCodeAt(0));
  return (b[0] === 0x89 && at(1, "PNG")) || (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) || at(0, "GIF8") || (at(0, "RIFF") && at(8, "WEBP"));
}

/**
 * F-1 krok 2: z kluczy osadzonych w pliku zostają te, których bajty są w magazynie albo leżą w `_zalaczniki/`
 * (wtedy trafiają do magazynu — tylko typy z {@link IMAGE_EXT_BY_TYPE}, nazwa musi zgadzać się z SHA-256 treści).
 */
async function acceptDiskImages(fs: DirFs, store: FolderSyncStore, refs: readonly string[]): Promise<string[]> {
  const out: string[] = [];
  for (const ref of refs) {
    if (await store.hasImage?.(ref)) { out.push(ref); continue; }
    if (!store.putImage) continue;
    try {
      const file = await fs.readAttachment(ref);
      if (!file || !IMAGE_EXT_BY_TYPE[file.type]) continue;
      // Skrót i nagłówek sprawdzamy przed zapisem: obcy plik nie zostawia osieroconego wpisu w magazynie.
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (!looksLikeImage(bytes) || (await sha256Hex(bytes)) !== ref) continue;
      if ((await store.putImage(file)) === ref) out.push(ref);
    } catch (err) {
      logDiag("warn", "folderSync", `attachment read failed: ${ref}`, err);
    }
  }
  return out;
}

/**
 * Jeden przebieg: manifest i pliki → plan (`reconcile`) → wykonanie w kolejności, która przeżywa przerwanie:
 * 1. wersje z dysku przy konflikcie do historii (zanim plik zostanie nadpisany),
 * 2. pliki (nowy plik dostaje `notki-id` przed utworzeniem notatki),
 * 3. notatki — bez tych, których plik się nie zapisał,
 * 4. manifest.
 * Przerwanie po 2 daje najwyżej powtórkę w następnym przebiegu: notatka z pliku z `notki-id` powstaje pod tym id.
 */
export async function syncFolder(fs: DirFs, store: FolderSyncStore, newId: () => string = () => crypto.randomUUID()): Promise<FolderSyncReport> {
  const before = cleanManifest(await fs.readManifest());
  const disk = await fs.list();
  const notes = store.notes();
  const editing = new Set(notes.filter((n) => store.isEditing(n.id)).map((n) => n.id));
  // F-1: rozszerzenia obrazów notatek, które trafiają na dysk (prywatne i kosz — nigdy).
  // Nowych kluczy czytamy najwyżej `ATTACH_PER_PASS` na przebieg i nie trzymamy bajtów (przegląd bezpieczeństwa F-1:
  // duża biblioteka nie ładuje wszystkich obrazów naraz); reszta wejdzie w kolejnych przebiegach.
  if (store.image) {
    let read = 0;
    outer: for (const n of notes) {
      if (n.locked || n.trashed) continue;
      for (const h of n.images ?? []) {
        if (!/^[0-9a-f]{64}$/.test(h) || extCache.has(h)) continue;
        if (read++ >= ATTACH_PER_PASS) break outer;
        const blob = await store.image(h);
        if (blob) extCache.set(h, IMAGE_EXT_BY_TYPE[blob.type] ?? "");
      }
    }
  }
  const imageExt = store.image ? (h: string) => extCache.get(h) || undefined : undefined;
  const { ops, manifest, deferred, privateFiles } = reconcile({ notes, folders: store.folders(), propDefs: store.propDefs(), manifest: before, disk, newId, editing, imageExt, privateIds: store.privateIds?.() });
  const report: FolderSyncReport = { written: 0, removed: 0, imported: 0, created: 0, trashed: 0, conflicts: 0, deferred, privateFiles: privateFiles.length, failed: 0, attachments: 0 };

  // Najpierw pliki obrazów, potem notatki, które je osadzają — przerwany przebieg nie zostawia pustych osadzeń.
  if (imageExt && store.image) {
    const present = await fs.listAttachments();
    const wanted = new Set(notes.filter((n) => !n.locked && !n.trashed).flatMap((n) => imageFileNames(n.images ?? [], imageExt)));
    for (const name of wanted) {
      if (present.has(name) || report.attachments >= ATTACH_PER_PASS) continue;
      const hash = name.slice(0, 64);
      try {
        const blob = await store.image(hash);
        if (!blob) continue;
        await fs.writeAttachment(name, blob);
        report.attachments++;
      } catch (err) {
        logDiag("warn", "folderSync", `attachment write failed: ${name}`, err);
      }
    }
  }

  for (const op of ops) {
    if (op.kind === "conflict") { store.saveVersion(op.id, op.diskTitle, op.diskContent); report.conflicts++; }
  }

  // Obrazy dopisane w pliku: do magazynu zanim notatka dostanie ich klucze.
  for (const op of ops) {
    if ((op.kind === "patch" || op.kind === "create") && op.fields.images?.length) op.fields.images = await acceptDiskImages(fs, store, op.fields.images);
  }

  const failed = new Set<string>();
  for (const op of ops) {
    if (op.kind !== "write" && op.kind !== "remove") continue;
    try {
      if (op.kind === "write") { await fs.write(op.path, op.text); report.written++; }
      else { await fs.remove(op.path); report.removed++; }
    } catch (err) {
      // Jeden zablokowany plik nie zatrzymuje reszty; jego notatka zostaje jak była, wpis manifestu też.
      logDiag("warn", "folderSync", `file op failed: ${op.path}`, err);
      failed.add(op.id);
      report.failed++;
    }
  }
  for (const id of failed) {
    if (before.entries[id]) manifest.entries[id] = before.entries[id];
    else delete manifest.entries[id];
  }

  for (const op of ops) {
    if (failed.has(op.id)) continue;
    if (op.kind === "patch") {
      const updates = fieldsToNote(op.fields);
      if (updates.images) {
        // Tylko dodajemy: obrazu usuniętego z pliku nie zdejmujemy z notatki (galeria, obrazy bez pliku na dysku).
        const have = store.notes().find((n) => n.id === op.id)?.images ?? [];
        const add = updates.images.filter((h) => !have.includes(h));
        if (add.length) updates.images = [...have, ...add]; else delete updates.images;
      }
      if (op.folderPath) updates.folderId = store.ensureFolder(op.folderPath);
      store.patch(op.id, updates);
      report.imported++;
    } else if (op.kind === "create") {
      store.create({
        id: op.id, color: "default", trashed: false, trashedAt: null, reminder: null, priority: "none", images: [],
        folderId: store.ensureFolder(op.folderPath), order: 0, createdAt: op.at, updatedAt: op.at,
        ...(fieldsToNote(op.fields) as Pick<Note, "title" | "content" | "checklist" | "labels" | "pinned" | "archived">),
      } as Note);
      report.created++;
    } else if (op.kind === "trash") {
      store.trash(op.id);
      report.trashed++;
    }
  }
  await fs.writeManifest(manifest);
  return report;
}
