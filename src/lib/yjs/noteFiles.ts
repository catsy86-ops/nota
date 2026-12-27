import * as Y from "yjs";
import { normalizeAttachments, type Attachment } from "@/lib/attachments";
import { REMOTE_LIMITS } from "@/lib/safeProjection";

/**
 * Zdjęcia i załączniki notatki (D-Z1). Listy `imageHashes` i `attachments` to jedna wartość pod kluczem `Y.Map`, więc przy
 * zmianie na dwóch urządzeniach naraz zostaje tylko jedna z nich. Dlatego każdy dodany plik ma też własny klucz w mapie
 * notatki, a usunięty — znacznik `false`. Odczyt: lista bez usuniętych, za nią dodane pliki, których w niej nie ma.
 *
 * Lista dalej trzyma kolejność i całość dla starszych wersji. One nie znają kluczy, więc obok jest odcisk listy
 * (`imgList`, `attList`): inny niż lista znaczy, że ostatnio zapisała ją starsza wersja. Wtedy wpis z listy wygrywa ze
 * znacznikiem usunięcia, bo mógł zostać dodany ponownie. Wątpliwość rozstrzygamy zawsze tak, żeby plik został (plik
 * usunięty w starszej wersji może wrócić), dlatego `SCHEMA_VERSION` nie rośnie.
 */
const IMAGE = "img:";
const FILE = "att:";
const IMAGE_PRINT = "imgList";
const FILE_PRINT = "attList";
export type NoteFields = Y.Map<unknown>;

const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
const byAdded = (a: { at: number; hash: string }, b: { at: number; hash: string }) => a.at - b.at || (a.hash < b.hash ? -1 : 1);

/** Odcisk listy (FNV-1a, 32 bity) — tylko do poznania, czy listę zapisała ta wersja razem z kluczami. */
function printOf(hashes: readonly string[]): number {
  let h = 0x811c9dc5;
  for (const c of hashes.join()) h = Math.imul(h ^ c.charCodeAt(0), 0x01000193);
  return h >>> 0;
}

/** Usunięte, które naprawdę ukrywamy: bez wpisów z listy zapisanej przez starszą wersję. */
function hiddenIn(removed: Set<string>, list: readonly string[], print: unknown): Set<string> {
  if (!removed.size || print === printOf(list)) return removed;
  const listed = new Set(list);
  return new Set([...removed].filter((h) => !listed.has(h)));
}

/** Wpisy spod kluczy z przedrostkiem: dodane (od najstarszego, remis rozstrzyga hash — tak samo na każdym urządzeniu) i usunięte. */
function entriesOf(y: NoteFields, prefix: string): { added: { hash: string; at: number; value: unknown }[]; removed: Set<string> } {
  const added: { hash: string; at: number; value: unknown }[] = [];
  const removed = new Set<string>();
  for (const key of y.keys()) {
    if (!key.startsWith(prefix)) continue;
    const hash = key.slice(prefix.length);
    const value = y.get(key);
    if (value === false) { removed.add(hash); continue; }
    const at = typeof value === "number" ? value : (value as { at?: unknown } | null)?.at;
    if (typeof at === "number" && Number.isFinite(at)) added.push({ hash, at, value });
  }
  return { added: added.sort(byAdded), removed };
}

/** Klucze obrazów notatki, bez limitu liczby (limit projekcji nakłada `plainFromYNote`). */
export function noteImageRefs(y: NoteFields): string[] {
  const { added, removed } = entriesOf(y, IMAGE);
  const raw = strings(y.get("imageHashes"));
  const hidden = hiddenIn(removed, raw, y.get(IMAGE_PRINT));
  const list = raw.filter((h) => !hidden.has(h));
  const known = new Set(list);
  return [...list, ...added.map((e) => e.hash).filter((h) => !known.has(h))];
}

/** Załączniki notatki po walidacji; przy tym samym pliku w obu miejscach wygrywa wpis z listy (nowsza nazwa). */
export function noteAttachments(y: NoteFields): Attachment[] {
  const { added, removed } = entriesOf(y, FILE);
  const list = normalizeAttachments(y.get("attachments"));
  if (!added.length && !removed.size) return list;
  const hidden = hiddenIn(removed, list.map((a) => a.hash), y.get(FILE_PRINT));
  const all = [...list, ...added.map((e) => ({ ...(e.value as object), hash: e.hash }))];
  return normalizeAttachments(all).filter((a) => !hidden.has(a.hash));
}

function markRemoved(y: NoteFields, prefix: string, before: readonly string[], next: ReadonlySet<string>): void {
  for (const h of before) if (!next.has(h)) y.set(prefix + h, false);
}

/**
 * Nowa lista obrazów; wołać w transakcji. Obrazów ponad limitem projekcji wołający nie widzi, więc ich brak w `next`
 * nie jest usunięciem — zostają na końcu listy.
 */
export function writeImages(y: NoteFields, next: string[]): void {
  const all = noteImageRefs(y);
  const before = all.slice(0, REMOTE_LIMITS.imageRefs);
  const had = new Set(all);
  const now = Date.now();
  const wanted = new Set(next);
  const list = [...next, ...all.slice(before.length).filter((h) => !wanted.has(h))];
  y.set("imageHashes", list);
  y.set(IMAGE_PRINT, printOf(list));
  next.forEach((h, i) => { if (!had.has(h) || y.get(IMAGE + h) === false) y.set(IMAGE + h, now + i); });
  markRemoved(y, IMAGE, before, wanted);
}

/** Nowa lista załączników; wołać w transakcji. */
export function writeAttachments(y: NoteFields, value: unknown): void {
  const next = normalizeAttachments(value);
  const before = noteAttachments(y).map((a) => a.hash);
  const had = new Set(before);
  const now = Date.now();
  y.set("attachments", next);
  y.set(FILE_PRINT, printOf(next.map((a) => a.hash)));
  next.forEach(({ hash, ...rest }, i) => { if (!had.has(hash) || y.get(FILE + hash) === false) y.set(FILE + hash, { ...rest, at: now + i }); });
  markRemoved(y, FILE, before, new Set(next.map((a) => a.hash)));
}

/** Usuwa wszystkie ślady plików (blokada notatki): nazwy załączników nie mogą zostać jawne. */
export function clearNoteFiles(y: NoteFields): void {
  y.set("imageHashes", []);
  y.delete("attachments");
  y.delete(IMAGE_PRINT);
  y.delete(FILE_PRINT);
  for (const key of [...y.keys()]) if (key.startsWith(IMAGE) || key.startsWith(FILE)) y.delete(key);
}

/**
 * Usuwa z notatki prywatnej podane pliki, które zostały jawne (dodane na innym urządzeniu w chwili blokady). Reszta
 * zostaje: plik bez bajtów na tym urządzeniu zabierze do szyfrogramu dopiero to, które go ma.
 */
export function dropNoteFiles(y: NoteFields, gone: ReadonlySet<string>): void {
  const images = noteImageRefs(y).filter((h) => !gone.has(h));
  const files = noteAttachments(y).filter((a) => !gone.has(a.hash));
  if (!images.length && !files.length) { clearNoteFiles(y); return; }
  writeImages(y, images);
  writeAttachments(y, files);
  for (const h of gone) for (const p of [IMAGE, FILE]) if (y.has(p + h)) y.delete(p + h);
}

/** Podmiana kluczy obrazów (FNV → SHA-256) w liście i we własnych kluczach; `true`, gdy coś się zmieniło. */
export function remapNoteImages(y: NoteFields, map: ReadonlyMap<string, string>): boolean {
  let changed = false;
  const refs = y.get("imageHashes");
  if (Array.isArray(refs) && refs.some((r) => map.has(r as string))) {
    const next = (refs as string[]).map((r) => map.get(r) ?? r);
    if (y.get(IMAGE_PRINT) === printOf(strings(refs))) y.set(IMAGE_PRINT, printOf(strings(next)));
    y.set("imageHashes", next);
    changed = true;
  }
  for (const key of [...y.keys()]) {
    const to = key.startsWith(IMAGE) ? map.get(key.slice(IMAGE.length)) : undefined;
    if (!to) continue;
    if (!y.has(IMAGE + to)) y.set(IMAGE + to, y.get(key));
    y.delete(key);
    changed = true;
  }
  return changed;
}
