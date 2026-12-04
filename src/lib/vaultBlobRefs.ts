/**
 * Jawne listy blobów plików skarbca (K6.2) i stałe współdzielone z `vaultFiles.ts`. Osobny, mały moduł bez kryptografii:
 * czytają go kodek notatek, schemat kopii, synchronizacja i `privateNotes` — ścieżka startowa (budżet wejściowego JS),
 * a szyfrowanie i podgląd plików (`vaultFiles.ts`) ładują się dopiero przy użyciu.
 */
import { SKARBIEC } from "./storage/names";

/**
 * Typ rekordu blobu skarbca w `imageStore` (K6.2). Jawny załącznik może zaczynać się od bajtów „NV1”,
 * więc blob skarbca rozpoznaje się po typie rekordu **i** nagłówku, nigdy po samym nagłówku.
 */
export const VAULT_BLOB_MIME = "application/x-notki-vault";
/** KR-3: najwyżej 20 plików na notatkę. Łączny limit (`MAX_ATTACHMENTS_TOTAL_BYTES`) liczy `vaultFilesTotalBytes`. */
export const MAX_VAULT_FILES_PER_NOTE = 20;
/** Ile surowych wpisów manifestu przenosimy i czytamy (zgodność w przód, jak C-14). */
export const RAW_MAX = 64;
export const REF_RE = /^[0-9a-f]{64}$/;

/**
 * Rekord `imageStore` to blob skarbca: typ `VAULT_BLOB_MIME` **i** nagłówek „NV1” z miejscem na IV i znacznik GCM
 * (31 B; przegląd K6.1, M-2). Tu, nie w `vaultFiles.ts`, bo czyta go też synchronizacja (przegląd K6.2, L-4).
 */
export function isVaultRecord(rec: { type: string; bytes: ArrayBuffer }): boolean {
  if (rec.type !== VAULT_BLOB_MIME || rec.bytes.byteLength < 31) return false;
  const b = new Uint8Array(rec.bytes, 0, 3);
  return b[0] === 0x4e && b[1] === 0x56 && b[2] === 0x31;
}

/**
 * Najwyżej tyle identyfikatorów w jawnym `vaultBlobs` notatki: plik i miniatura dla każdego z 20 plików. Niski limit
 * ogranicza, ile podrzuconych blobów jedna notatka może przytrzymać i wysłać (przegląd K6.2, L-5); bloby z manifestu
 * mają pierwszeństwo (`addVaultBlobs`).
 */
export const MAX_VAULT_BLOBS = 2 * MAX_VAULT_FILES_PER_NOTE;
/** Blob wymieniony w `vaultBlobs`, ale nieobecny w manifeście („plik bez opisu”), jest trzymany tyle od pierwszego wykrycia (§4.2). */
export const VAULT_ORPHAN_HOLD_MS = 30 * 24 * 60 * 60 * 1000;

/**
 * Jawne `vaultBlobs` z dokumentu albo kopii (niezaufane): tylko identyfikatory 64 hex, bez powtórzeń, najwyżej
 * `MAX_VAULT_BLOBS`. Zła wartość = pusta lista.
 */
export function cleanVaultBlobs(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out = new Set<string>();
  // Przegląd K6.2, L-6: milion błędnych wpisów nie jest przeglądany przy każdej zmianie notatek.
  for (const r of raw.slice(0, 4 * MAX_VAULT_BLOBS)) {
    if (out.size >= MAX_VAULT_BLOBS) break;
    if (typeof r === "string" && REF_RE.test(r)) out.add(r);
  }
  return [...out];
}

/**
 * Bloby wskazane przez **surowy** manifest (także wpisy pominięte w `files`: ponad limit, powtórzone, bez klucza) —
 * odśmiecanie i odtwarzanie `vaultBlobs` liczą się z nimi, żeby wpis nowszego klienta nie stracił blobu.
 */
export function manifestRawRefs(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const refs = new Set<string>();
  for (const x of raw.slice(0, RAW_MAX)) {
    if (!x || typeof x !== "object" || Array.isArray(x)) continue;
    const { blob, thumb } = x as Record<string, unknown>;
    if (typeof blob === "string" && REF_RE.test(blob)) refs.add(blob);
    const tb = thumb && typeof thumb === "object" ? (thumb as Record<string, unknown>).blob : undefined;
    if (typeof tb === "string" && REF_RE.test(tb)) refs.add(tb);
  }
  return [...refs];
}

/**
 * Czy treść notatki ma manifest plików — wtedy np. zdjęcie blokady odmawia (§4.6). Każda wartość poza pustą tablicą
 * (także nieczytelna albo w nieznanym, nowszym kształcie) się liczy: zdjęcie blokady zgubiłoby klucze (przegląd K6.2, L-1).
 */
export function hasVaultFiles(raw: unknown): boolean {
  return raw !== undefined && !(Array.isArray(raw) && raw.length === 0);
}

/**
 * Manifest lokalnej edycji połączony z manifestem żetonu, który w międzyczasie przyszedł z innego urządzenia
 * (przegląd K6.2, M-3): lokalne wpisy najpierw, potem zdalne o nieznanym jeszcze `blob` — zapis „ostatni wygrywa”
 * nie może skasować klucza pliku dodanego gdzie indziej. Usunięcie pliku na jednym urządzeniu, równoległe z edycją
 * na drugim, wraca więc jako plik — lepiej niż utrata. `null` — brak zmian.
 */
export function mergeVaultManifests(local: unknown, remote: unknown): unknown[] | null {
  if (!Array.isArray(remote) || !remote.length) return null;
  const base = Array.isArray(local) ? local : [];
  const have = new Set(manifestRawRefs(base));
  const extra = remote.filter((x) => {
    const blob = x && typeof x === "object" && !Array.isArray(x) ? (x as Record<string, unknown>).blob : undefined;
    return typeof blob === "string" && REF_RE.test(blob) && !have.has(blob);
  });
  if (!extra.length) return null;
  return [...base, ...extra].slice(0, Math.max(base.length, RAW_MAX));
}


type NotesDocLike = { getMap(name: string): { forEach(cb: (value: unknown) => void): void } };

/**
 * Jawne `vaultBlobs` wszystkich notatek prywatnych w dokumencie (też w koszu) — do synchronizacji (`syncableRefs`,
 * `sizeCappedRefsIn`) i kopii. Typ strukturalny bez `yjs`, jak `planRefsIn`. Odśmiecanie NIE traktuje tej listy
 * jak odwołania na zawsze (pole jest jawne i niezaufane) — patrz `vaultBlobGc.ts`.
 */
export function vaultBlobRefsIn(doc: NotesDocLike): Set<string> {
  const refs = new Set<string>();
  doc.getMap("notes").forEach((y) => {
    const m = y as { get?(k: string): unknown } | null;
    if (typeof m?.get !== "function" || m.get("locked") !== true) return;
    for (const r of cleanVaultBlobs(m.get("vaultBlobs"))) refs.add(r);
  });
  return refs;
}

/** Mapa „plik bez opisu” → data pierwszego wykrycia (`vaultBlobGc.ts` ją zapisuje). */
export function readOrphans(): Record<string, number> {
  try {
    const raw = JSON.parse(localStorage.getItem(SKARBIEC.orphanBlobs) ?? "{}") as unknown;
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(raw)) if (REF_RE.test(k) && Number.isSafeInteger(v)) out[k] = v as number;
    return out;
  } catch { return {}; }
}

/**
 * Sieroty, których 30 dni minęło — posiadacz klucza usuwa je z `vaultBlobs` przy zapisie (przegląd K6.2, M-1), żeby
 * lista nie rosła bez końca. Sam blob kasuje dopiero odśmiecanie.
 */
export function expiredOrphans(now = Date.now()): Set<string> {
  const out = new Set<string>();
  for (const [h, first] of Object.entries(readOrphans())) if (now - first >= VAULT_ORPHAN_HOLD_MS) out.add(h);
  return out;
}
