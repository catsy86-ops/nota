import { formatFileSize } from "@/lib/attachments";
import { createZipWriter } from "@/lib/exportZip";
import { gcInputs } from "@/lib/fileCleanup";
import { imageStore, isImageRef } from "@/lib/imageStore";
import { listZip } from "@/lib/import/zip";
import { sha256Hex } from "@/lib/sha256";
import { getViewPrefs } from "@/lib/viewPrefs";
import { yjsStore } from "@/lib/yjsStore";
import { ZIP_IMAGE_EXT } from "@/lib/zipImages";

/**
 * Kopia zdjęć i plików w częściach: pełna kopia JSON mieści najwyżej 100 MB plików, a reszta nie przechodziła na nowy
 * telefon. Część to zwykły ZIP bez kompresji: `pliki/<sha256>.<rozszerzenie>` i spis {@link MANIFEST}. Zdjęcia otworzy
 * każdy program, a przy wczytaniu skrót z nazwy potwierdza treść. Części są niezależne i można je wczytać w dowolnej
 * kolejności, także dwa razy. Do dokumentu nic nie trafia: wpisy trzymają te same skróty.
 */

export const PHOTO_PARTS_VERSION = 1;
const KIND = "notki-zdjecia";
const MANIFEST = "notki-zdjecia.json";
const DIR = "pliki/";
/** Tyle plików mieści część. Mała, bo telefon trzyma ją całą w pamięci przy zapisie i przy wczytaniu. */
export const PART_BYTES = 50 * 1024 * 1024;
/** Największy plik w magazynie (blob Skarbca) ma 20 MB, więc część nigdy nie przekracza tego rozmiaru. */
const MAX_PART_FILE_BYTES = 80 * 1024 * 1024;
const MAX_ENTRY_BYTES = 21 * 1024 * 1024;
const MAX_ENTRIES = 20_000;

interface PartFile { hash: string; type: string; size: number }
export interface PhotoPart { files: PartFile[]; bytes: number }
export interface PhotoPlan {
  parts: PhotoPart[];
  count: number;
  bytes: number;
  /** Pliki używane przez wpisy, których nie ma na tym urządzeniu. */
  missing: number;
}

/** Dzieli po kolei. Plik większy niż `limit` dostaje własną część. */
export function splitParts(files: readonly PartFile[], limit = PART_BYTES): PhotoPart[] {
  const parts: PhotoPart[] = [];
  for (const f of files) {
    const last = parts[parts.length - 1];
    if (last && last.bytes + f.size <= limit) { last.files.push(f); last.bytes += f.size; }
    else parts.push({ files: [f], bytes: f.size });
  }
  return parts;
}

/** Pliki używane w aplikacji. Wybory z „Co jest w kopii” i ukryte kwoty długów działają tak samo jak w pełnej kopii. */
async function wantedFiles(): Promise<Set<string>> {
  const used = new Set([...(await gcInputs()).used].filter(isImageRef));
  const prefs = getViewPrefs();
  const drop = (hashes: Iterable<string>) => { for (const h of hashes) used.delete(h); };
  if (!prefs.backupPlanImages) drop((await import("@/lib/plans/planRefs")).planRefsIn(yjsStore.doc));
  if (!prefs.backupSignatures) drop((await import("@/lib/study/journalRefs")).signatureRefsIn(yjsStore.doc));
  if ((await import("@/lib/debts/hideAmounts")).getHideAmounts()) {
    drop(Object.values((await import("@/lib/debts/store")).debtProofsDump()).map((p) => p.ref));
  }
  return used;
}

/** Baza zdjęć milczy: „nie ma pliku” nic wtedy nie znaczy, więc lepszy błąd niż niepełna kopia bez ostrzeżenia. */
function assertAnswered(before: number): void {
  if (imageStore.silentReads() !== before) throw new Error("Magazyn zdjęć nie odpowiada");
}

/** Spis części. Czyta rekordy po jednym (rozmiary), dlatego tylko na żądanie. */
export async function planPhotoParts(limit = PART_BYTES): Promise<PhotoPlan> {
  const silent = imageStore.silentReads();
  const found: (PartFile & { addedAt: number })[] = [];
  let missing = 0;
  for (const hash of await wantedFiles()) {
    const rec = await imageStore.get(hash);
    if (!rec) { missing++; continue; }
    found.push({ hash, type: rec.type, size: rec.bytes.byteLength, addedAt: rec.addedAt });
  }
  assertAnswered(silent);
  // Od najstarszych: nowe zdjęcia dochodzą zwykle do ostatniej części.
  found.sort((a, b) => a.addedAt - b.addedAt || (a.hash < b.hash ? -1 : 1));
  const files = found.map(({ hash, type, size }) => ({ hash, type, size }));
  return { parts: splitParts(files, limit), count: files.length, bytes: files.reduce((n, f) => n + f.size, 0), missing };
}

const extOf = (type: string) => ZIP_IMAGE_EXT[type] ?? (type === "application/pdf" ? "pdf" : "bin");

/** Jedna część jako plik ZIP. Pliki znikłe od przygotowania spisu są pomijane i liczone w `missing`. */
export async function buildPhotoPart(plan: PhotoPlan, index: number, now = Date.now()): Promise<{ blob: Blob; missing: number }> {
  const silent = imageStore.silentReads();
  const chunks: Uint8Array[] = [];
  const zip = createZipWriter((c) => { chunks.push(c); }, new Date(now));
  const types: Record<string, string> = {};
  let missing = 0;
  for (const f of plan.parts[index].files) {
    const rec = await imageStore.get(f.hash);
    if (!rec) { missing++; continue; }
    zip.add(`${DIR}${f.hash}.${extOf(rec.type)}`, new Uint8Array(rec.bytes));
    types[f.hash] = rec.type;
  }
  assertAnswered(silent);
  const manifest = { kind: KIND, version: PHOTO_PARTS_VERSION, exportedAt: now, part: index + 1, parts: plan.parts.length, types };
  zip.add(MANIFEST, new TextEncoder().encode(JSON.stringify(manifest)));
  zip.finish();
  return { blob: new Blob(chunks as Uint8Array<ArrayBuffer>[], { type: "application/zip" }), missing };
}

export interface PhotoImportResult {
  added: number;
  /** Były już na urządzeniu. */
  known: number;
  /** Treść nie zgadza się ze skrótem albo wpisu nie da się przeczytać. */
  damaged: number;
  /** Ile plików używanych przez wpisy nadal brakuje. `null`, gdy nie dało się policzyć. */
  stillMissing: number | null;
}

async function readManifest(entries: ReturnType<typeof listZip>["entries"]): Promise<Record<string, unknown>> {
  const entry = entries.find((e) => e.name === MANIFEST);
  let raw: unknown;
  try { raw = entry && JSON.parse(new TextDecoder().decode(await entry.read())); } catch { /* jak brak spisu */ }
  const m = raw as { kind?: unknown; version?: unknown; types?: unknown } | undefined;
  if (!m || m.kind !== KIND || typeof m.version !== "number") throw new Error("To nie jest kopia zdjęć z NOTEK");
  if (m.version > PHOTO_PARTS_VERSION) throw new Error("Kopia pochodzi z nowszej wersji. Zaktualizuj aplikację");
  return m.types && typeof m.types === "object" ? (m.types as Record<string, unknown>) : {};
}

/** Dokłada pliki z jednej części. Niczego nie zastępuje ani nie usuwa; błąd zapisu (brak miejsca) leci dalej. */
export async function importPhotoPart(file: Blob): Promise<Omit<PhotoImportResult, "stillMissing">> {
  if (file.size > MAX_PART_FILE_BYTES) throw new Error(`Plik jest zbyt duży (max ${formatFileSize(MAX_PART_FILE_BYTES)})`);
  const { entries, skipped } = listZip(new Uint8Array(await file.arrayBuffer()), { maxEntries: MAX_ENTRIES, maxEntryBytes: MAX_ENTRY_BYTES });
  const types = await readManifest(entries);
  const res = { added: 0, known: 0, damaged: skipped };
  await imageStore.load();
  for (const e of entries) {
    const hash = e.name.startsWith(DIR) ? e.name.slice(DIR.length).split(".")[0] : "";
    if (!isImageRef(hash)) continue;
    let bytes: Uint8Array;
    try { bytes = await e.read(); } catch { res.damaged++; continue; }
    if ((await sha256Hex(bytes)) !== hash) { res.damaged++; continue; }
    const had = imageStore.has(hash);
    await imageStore.putBytes(bytes, typeof types[hash] === "string" ? (types[hash] as string) : "");
    if (had) res.known++; else res.added++;
  }
  return res;
}

/** Ile używanych plików nadal nie ma na urządzeniu — po wczytaniu wszystkich wybranych części. */
export async function countMissingFiles(): Promise<number | null> {
  try {
    const { used } = await gcInputs();
    await imageStore.load();
    return [...used].filter((h) => isImageRef(h) && !imageStore.has(h)).length;
  } catch { return null; }
}
