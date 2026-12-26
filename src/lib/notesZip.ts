import type { Folder, Note } from "@/lib/types/note";
import type { PropDef } from "@/lib/noteProps";
import { dayKey } from "@/lib/dayKey";
import { logDiag } from "@/lib/diagnostics";
import { downloadBlob } from "@/lib/downloadBlob";
import { createZipWriter, folderDirName, noteToMarkdownFile, safeFileName } from "@/lib/exportZip";
import { ATTACH_DIR, stripImageEmbeds } from "@/lib/imageEmbeds";
import { imageStore, isImageRef } from "@/lib/imageStore";
import { IMPORT_LIMITS } from "@/lib/import/limits";
import { toast } from "@/lib/notify";
import { pluralPl } from "@/lib/plural";
import { yieldToMain } from "@/lib/yieldToMain";
import { noteImageRefs, withZipImages, ZIP_IMAGE_EXT, type ZipImage } from "@/lib/zipImages";

/**
 * Eksport notatek jako ZIP: osobne pliki `.md` w katalogach folderów i zdjęcia w `_zalaczniki/` (DA3). Inne załączniki
 * (PDF) nie są dołączane. Notatki prywatne są pomijane w całości, zanim cokolwiek z nich przeczytamy — ich treść
 * i pliki są w szyfrogramie. Moduł ładuje się dopiero przy eksporcie (budżet wejściowego JS).
 */

export interface NotesZip {
  blob: Blob;
  /** Notatki w paczce. */
  count: number;
  skippedPrivate: number;
  /** Pliki zdjęć w paczce (zdjęcie z kilku notatek — raz). */
  images: number;
  /** Zdjęcia pominięte: bez bajtów na tym urządzeniu albo w formacie, którego nie zapisujemy. */
  skippedImages: number;
}

type ReadImage = (ref: string) => Promise<{ bytes: ArrayBuffer; type: string } | undefined>;

/** Q3.8: co tyle notatek oddajemy wątek — przy tysiącach notatek ekran nie stoi. */
export const ZIP_YIELD_EVERY = 100;
const BLOB_CHUNK_BYTES = 64 * 1024;

/** Archiwum z podanych notatek; foldery jako katalogi, powtórzone tytuły dostają numer. */
export async function buildNotesZip(
  notes: readonly Note[],
  folders: readonly Folder[],
  propDefs: PropDef[] = [],
  now: Date = new Date(),
  read: ReadImage = (ref) => imageStore.get(ref),
): Promise<NotesZip> {
  const byId = new Map(folders.map((f) => [f.id, f]));
  const dirsOf = (id: string | null | undefined): string[] => {
    const parts: string[] = [];
    let cur = id ? byId.get(id) : undefined;
    for (let guard = 0; cur && guard < 20; guard++) {
      parts.unshift(folderDirName(cur.name));
      cur = cur.parentId ? byId.get(cur.parentId) : undefined;
    }
    return parts;
  };

  // Duży kawałek (zdjęcie) od razu staje się Blobem: w pamięci JS leżą bajty najwyżej jednego, a gotowe części
  // przeglądarka może trzymać na dysku. Jeden wspólny bufor podwajałby całą paczkę.
  const parts: BlobPart[] = [];
  const zip = createZipWriter((chunk) => {
    const part = chunk as Uint8Array<ArrayBuffer>;
    parts.push(part.length > BLOB_CHUNK_BYTES ? new Blob([part]) : part);
  }, now);

  const done = new Map<string, ZipImage>();
  let images = 0;
  const addImage = async (ref: string): Promise<void> => {
    if (done.has(ref)) return;
    const rec = isImageRef(ref) ? await read(ref).catch(() => undefined) : undefined;
    if (!rec?.bytes.byteLength) { done.set(ref, { skipped: "nie było go na urządzeniu w chwili eksportu" }); return; }
    const ext = ZIP_IMAGE_EXT[rec.type];
    if (!ext) { done.set(ref, { skipped: "nieobsługiwany format" }); return; }
    const file = `${ref}.${ext}`;
    zip.add(`${ATTACH_DIR}/${file}`, new Uint8Array(rec.bytes), { listLast: true });
    done.set(ref, { file });
    images++;
  };

  const text = new TextEncoder();
  const used = new Set<string>();
  let count = 0;
  let skippedPrivate = 0;
  for (const [k, n] of notes.entries()) {
    if (k > 0 && k % ZIP_YIELD_EVERY === 0) await yieldToMain();
    if (n.locked) { skippedPrivate++; continue; }
    for (const ref of noteImageRefs(n.images, n.content)) await addImage(ref);
    const dirs = dirsOf(n.folderId);
    const prefix = dirs.map((d) => `${d}/`).join("");
    const base = safeFileName(n.title || stripImageEmbeds(n.content).trim().split("\n")[0]);
    let name = `${prefix}${base}.md`;
    for (let i = 2; used.has(name.toLowerCase()); i++) name = `${prefix}${base} (${i}).md`;
    used.add(name.toLowerCase());
    const content = withZipImages(n.content, n.images, dirs.length, (ref) => done.get(ref) ?? { skipped: "nieznane" });
    zip.add(name, text.encode(noteToMarkdownFile({ ...n, content }, propDefs)));
    count++;
  }
  zip.finish();
  return { blob: new Blob(parts, { type: "application/zip" }), count, skippedPrivate, images, skippedImages: done.size - images };
}

const photosPl = (n: number) => `${n} ${pluralPl(n, ["zdjęcie", "zdjęcia", "zdjęć"])}`;

/** Komunikat po eksporcie: liczby w tytule, a w opisie to, czego w paczce nie ma. */
export function notesZipMessage(zip: Omit<NotesZip, "blob"> & { size: number }): { title: string; description: string } {
  const notes = `${zip.count} ${pluralPl(zip.count, ["notatkę", "notatki", "notatek"])}`;
  const skipped = [
    zip.skippedPrivate ? `Pominięto ${zip.skippedPrivate} ${pluralPl(zip.skippedPrivate, ["prywatną", "prywatne", "prywatnych"])} — treść jest zaszyfrowana.` : "",
    zip.skippedImages ? `Pominięto ${photosPl(zip.skippedImages)} — brak pliku na tym urządzeniu albo nieobsługiwany format. Ślad jest w plikach .md.` : "",
  ].filter(Boolean);
  const back = zip.size > IMPORT_LIMITS.maxZipBytes
    ? `Paczka ma ponad ${IMPORT_LIMITS.maxZipBytes / (1024 * 1024)} MB, więc import w aplikacji jej nie przyjmie w całości.`
    : skipped.length ? "" : "Bez załączników innych niż zdjęcia. Da się je wczytać z powrotem przez Importuj → Markdown.";
  return {
    title: `Pobrano ${notes}${zip.images ? ` i ${photosPl(zip.images)}` : ""} (ZIP z plikami .md)`,
    description: [...skipped, back].filter(Boolean).join(" "),
  };
}

/** Pobranie paczki jako pliku z komunikatem — wspólne dla menu Import/Eksport i paska zaznaczonych. */
export async function exportNotesZip(notes: readonly Note[], folders: readonly Folder[], propDefs: PropDef[]): Promise<void> {
  try {
    const { blob, ...zip } = await buildNotesZip(notes, folders, propDefs);
    downloadBlob(blob, `notatki-${dayKey()}.zip`);
    const { title, description } = notesZipMessage({ ...zip, size: blob.size });
    toast.success(title, { description });
  } catch (err) {
    logDiag("error", "export", "notes zip failed", err);
    toast.error("Nie udało się przygotować paczki ZIP", { description: "Zaznacz mniej notatek i spróbuj ponownie." });
  }
}
