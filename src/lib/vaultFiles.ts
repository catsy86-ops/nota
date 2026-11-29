/**
 * Szyfrowane załączniki skarbca — rdzeń (plan Skarbca — krypto, §4, K6.1).
 *
 * Każdy plik ma własny, jednorazowy klucz zawartości (CEK, 32 B) i losowe IV.
 * Blob = `"NV1" ‖ iv(12) ‖ AES-GCM(CEK, bajty, AAD = "notki:file:v1")`, czyli plik + 31 bajtów.
 * Identyfikator blobu = SHA-256 całego blobu (jak `imageStore.putBytes`), więc `imageStore`,
 * `imageSync`, przekaźnik i kopia przenoszą go bez znajomości klucza. CEK, nazwa, typ i rozmiar
 * żyją tylko w manifeście `files` wewnątrz szyfrogramu notatki — zmiana hasła przeszyfrowuje
 * manifest, blobów nie rusza.
 *
 * Ten moduł nie zapisuje niczego: przechowywanie (`vaultBlobs`, odśmiecanie) to K6.2,
 * interfejs — K6.3.
 */
import { MAX_PEER_BLOB_BYTES, safeMime, sha256Hex } from "./imageStore";
import { ATTACHMENT_SYNC_MAX_BYTES } from "./attachments";
import { IV_BYTES, VaultError, fromB64u, randomBytes, toB64u } from "./vault";

/** Nagłówek blobu: ASCII „NV1”. */
export const VAULT_FILE_MAGIC = new Uint8Array([0x4e, 0x56, 0x31]);
const AAD_FILE = new TextEncoder().encode("notki:file:v1");
const CEK_BYTES = 32;
const TAG_BYTES = 16;
/** Narzut blobu względem pliku: nagłówek + IV + znacznik GCM = 31 B. */
export const VAULT_FILE_OVERHEAD = VAULT_FILE_MAGIC.length + IV_BYTES + TAG_BYTES;
/**
 * Typ rekordu blobu skarbca w `imageStore` (K6.2). Jawny załącznik może zaczynać się od bajtów „NV1”,
 * więc blob skarbca rozpoznaje się po typie rekordu **i** nagłówku, nigdy po samym nagłówku.
 */
export const VAULT_BLOB_MIME = "application/x-notki-vault";
/** Typ odszyfrowanej miniatury — miniatura nie ma własnego `mime` w manifeście. */
export const VAULT_THUMB_MIME = "image/webp";

/**
 * Limit pliku (KR-3: ok. 20 MB): blob musi zmieścić się w `MAX_PEER_BLOB_BYTES` (dokładnie 20 MiB,
 * tyle przyjmuje drugie urządzenie); 64 KB to margines na narzut ramki P2P i przekaźnika.
 */
export const MAX_VAULT_FILE_BYTES = MAX_PEER_BLOB_BYTES - 64 * 1024;
/** KR-3: najwyżej 20 plików na notatkę. Łączny limit (`MAX_ATTACHMENTS_TOTAL_BYTES`) liczy `vaultFilesTotalBytes`. */
export const MAX_VAULT_FILES_PER_NOTE = 20;
/**
 * KR-3: jak jawne załączniki, blob do 2 MB jedzie do innych urządzeń, większy zostaje lokalnie. Rozstrzyga prawdziwa
 * długość blobu (`mayLeaveDevice` z `vaultBlobs` w `sizeCappedRefsIn`), nie `size` z manifestu — da się go podrobić,
 * a transport działa też przy zablokowanym skarbcu. Plik: blob − 31 B.
 */
export const VAULT_FILE_SYNC_MAX_BYTES = ATTACHMENT_SYNC_MAX_BYTES - VAULT_FILE_OVERHEAD;

const NAME_MAX = 120;
const MIME_MAX = 100;
/** Ile surowych wpisów manifestu przenosimy przy zapisie (zgodność w przód, jak C-14). */
const RAW_MAX = 64;
const FALLBACK_NAME = "plik";
const REF_RE = /^[0-9a-f]{64}$/;
/** 32 B w base64url bez dopełnienia = 43 znaki. */
const CEK_RE = /^[A-Za-z0-9_-]{43}$/;
/**
 * Niedozwolone w nazwie: znaki sterujące, samotne surogaty, separatory wiersza i akapitu, znaki kierunku
 * tekstu (podszywanie się pod rozszerzenie), znaki zerowej szerokości bez ZWJ (U+200D, potrzebny w emoji),
 * BOM, kotwice interlinearne i separatory ścieżki. Zapisane sekwencjami, nie dosłownie (Trojan Source).
 */
const NAME_BAD = "[\\p{Cc}\\p{Cs}\\p{Zl}\\p{Zp}\\u061c\\u200b\\u200c\\u200e\\u200f\\u202a-\\u202e\\u2060-\\u2064\\u2066-\\u2069\\ufeff\\ufff9-\\ufffb/\\\\]";
const NAME_BAD_RE = new RegExp(NAME_BAD, "u");
const NAME_BAD_ALL_RE = new RegExp(NAME_BAD, "gu");

export interface VaultFileThumb {
  blob: string;
  cek: string;
}

/** Wpis manifestu w odszyfrowanej treści notatki (`PrivateContent.files`) po walidacji. */
export interface VaultFileEntry {
  /** SHA-256 blobu `NV1` (hex, 64 znaki) — klucz w `imageStore`. */
  blob: string;
  /** Klucz zawartości, base64url (43 znaki). */
  cek: string;
  name: string;
  /** Po `safeMime`; do `Blob` i tak tylko przez `vaultFileToBlob`. */
  mime: string;
  /** Rozmiar pliku jawnego w bajtach; `null`, gdy wpis miał wartość spoza dzisiejszych reguł. */
  size: number | null;
  thumb?: VaultFileThumb;
}

export interface EncryptedVaultFile {
  /** Gotowy blob `NV1` — do `putBytes` w `imageStore` z typem `VAULT_BLOB_MIME`. */
  bytes: Uint8Array;
  /** SHA-256 blobu (hex). */
  ref: string;
  /** CEK, base64url — trafia wyłącznie do szyfrowanego manifestu. */
  cek: string;
}

function importCek(raw: Uint8Array, usage: KeyUsage): Promise<CryptoKey> {
  return crypto.subtle.importKey("raw", raw, { name: "AES-GCM", length: 256 }, false, [usage]);
}

/**
 * Czy bajty zaczynają się nagłówkiem `NV1` i są dość długie na IV i znacznik. Tylko filtr wstępny,
 * nie dowód: odśmiecanie (K6.2) wymaga też typu rekordu `VAULT_BLOB_MIME`, a ref obecny w jakimkolwiek
 * jawnym polu jest zachowywany niezależnie od nagłówka.
 */
export function isVaultFileBlob(bytes: Uint8Array): boolean {
  if (bytes.length < VAULT_FILE_OVERHEAD) return false;
  for (let i = 0; i < VAULT_FILE_MAGIC.length; i++) if (bytes[i] !== VAULT_FILE_MAGIC[i]) return false;
  return true;
}

/** Szyfruje plik świeżym CEK. Rzuca `RangeError`, gdy plik przekracza `MAX_VAULT_FILE_BYTES`. */
export async function encryptVaultFile(plain: Uint8Array): Promise<EncryptedVaultFile> {
  if (plain.length > MAX_VAULT_FILE_BYTES) throw new RangeError("vault-file-too-big");
  const cekRaw = randomBytes(CEK_BYTES);
  try {
    const key = await importCek(cekRaw, "encrypt");
    const iv = randomBytes(IV_BYTES);
    const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: AAD_FILE }, key, plain));
    const bytes = new Uint8Array(VAULT_FILE_MAGIC.length + IV_BYTES + ct.length);
    bytes.set(VAULT_FILE_MAGIC, 0);
    bytes.set(iv, VAULT_FILE_MAGIC.length);
    bytes.set(ct, VAULT_FILE_MAGIC.length + IV_BYTES);
    return { bytes, ref: await sha256Hex(bytes), cek: toB64u(cekRaw) };
  } finally {
    cekRaw.fill(0);
  }
}

export interface DecryptExpect {
  /** Oczekiwany identyfikator (`entry.blob`) — blob podmieniony w `imageStore` albo od innego urządzenia. */
  ref?: string;
  /** Oczekiwany rozmiar pliku (`entry.size`) — sprawdzany przed odszyfrowaniem. */
  size?: number | null;
}

/**
 * Odszyfrowuje blob `NV1`. Przed odszyfrowaniem sprawdza nagłówek, długość, kształt CEK, a gdy podano —
 * rozmiar i skrót. Błędy: `bad-format` (nagłówek, długość, rozmiar, CEK, skrót), `decrypt-failed`
 * (zły klucz albo zmieniony bajt). Komunikat błędu nie zawiera danych wejściowych.
 */
export async function decryptVaultFile(bytes: Uint8Array, cek: string, expect: DecryptExpect = {}): Promise<Uint8Array> {
  if (!isVaultFileBlob(bytes) || bytes.length > MAX_VAULT_FILE_BYTES + VAULT_FILE_OVERHEAD) throw new VaultError("bad-format");
  if (!CEK_RE.test(cek)) throw new VaultError("bad-format");
  if (typeof expect.size === "number" && bytes.length - VAULT_FILE_OVERHEAD !== expect.size) throw new VaultError("bad-format");
  if (expect.ref !== undefined && (await sha256Hex(bytes)) !== expect.ref) throw new VaultError("bad-format");
  const cekRaw = fromB64u(cek);
  try {
    const key = await importCek(cekRaw, "decrypt");
    const iv = bytes.subarray(VAULT_FILE_MAGIC.length, VAULT_FILE_MAGIC.length + IV_BYTES);
    const ct = bytes.subarray(VAULT_FILE_MAGIC.length + IV_BYTES);
    try {
      return new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv, additionalData: AAD_FILE }, key, ct));
    } catch {
      throw new VaultError("decrypt-failed");
    }
  } finally {
    cekRaw.fill(0);
  }
}

/** Nazwa pliku do manifestu: przycięta, bez niedozwolonych znaków; `null`, gdy nic nie zostaje. */
export function cleanVaultFileName(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const name = raw.normalize("NFC").replace(NAME_BAD_ALL_RE, "").trim().slice(0, NAME_MAX).replace(/[\uD800-\uDBFF]$/, "").trim();
  return name && name !== "." && name !== ".." ? name : null;
}

function validName(x: unknown): x is string {
  return typeof x === "string" && x.length > 0 && x.length <= NAME_MAX && !NAME_BAD_RE.test(x) && x.trim() === x && x !== "." && x !== "..";
}

function parseThumb(x: unknown): VaultFileThumb | null {
  if (!x || typeof x !== "object" || Array.isArray(x)) return null;
  const { blob, cek } = x as Record<string, unknown>;
  return typeof blob === "string" && REF_RE.test(blob) && typeof cek === "string" && CEK_RE.test(cek) ? { blob, cek } : null;
}

/**
 * Wpis bez poprawnego `blob` albo `cek` jest bezużyteczny (odrzucony). Wpis z kluczem nigdy nie jest
 * odrzucany za nazwę, typ czy rozmiar — dostaje wartości zastępcze, bo odrzucenie gubiłoby CEK.
 */
function parseEntry(x: unknown): VaultFileEntry | null {
  if (!x || typeof x !== "object" || Array.isArray(x)) return null;
  const o = x as Record<string, unknown>;
  const { blob, cek, name, mime, size } = o;
  if (typeof blob !== "string" || !REF_RE.test(blob)) return null;
  if (typeof cek !== "string" || !CEK_RE.test(cek)) return null;
  const entry: VaultFileEntry = {
    blob,
    cek,
    name: validName(name) ? name : (cleanVaultFileName(name) ?? FALLBACK_NAME),
    mime: typeof mime === "string" && mime.length <= MIME_MAX ? safeMime(mime) : "application/octet-stream",
    size: typeof size === "number" && Number.isSafeInteger(size) && size >= 0 && size <= MAX_VAULT_FILE_BYTES ? size : null,
  };
  if (o.thumb !== undefined) {
    const thumb = parseThumb(o.thumb);
    // Zła miniatura nie unieważnia pliku — po prostu jej nie pokażemy.
    if (thumb && thumb.blob !== blob) entry.thumb = thumb;
  }
  return entry;
}

export interface ParsedVaultManifest {
  /** Wpisy do pokazania: najwyżej `MAX_VAULT_FILES_PER_NOTE`, bez powtórzonego `blob`. */
  files: VaultFileEntry[];
  /**
   * Oryginalne wpisy (najwyżej 64) do ponownego zapisu: K6.2 zapisuje manifest z nich, nigdy z `files`,
   * żeby nieznane pola i wpisy nowszego klienta (np. ponad dzisiejszy limit) nie zgubiły CEK.
   */
  raw: unknown[];
  /** Ile wpisów pominięto w `files` (bez klucza, powtórzony `blob`, ponad limit) — do dziennika, bez treści. */
  dropped: number;
}

/** Manifest z odszyfrowanej treści jest niezaufany (stary klucz można zachować, C-2): każdy wpis osobno. */
export function parseVaultManifest(raw: unknown): ParsedVaultManifest {
  if (!Array.isArray(raw)) return { files: [], raw: [], dropped: raw === undefined ? 0 : 1 };
  const files: VaultFileEntry[] = [];
  const seen = new Set<string>();
  let dropped = 0;
  for (const x of raw) {
    const e = parseEntry(x);
    if (!e || seen.has(e.blob) || files.length >= MAX_VAULT_FILES_PER_NOTE) { dropped++; continue; }
    seen.add(e.blob);
    files.push(e);
  }
  return { files, raw: raw.slice(0, RAW_MAX), dropped };
}

/** Wszystkie bloby manifestu (pliki i miniatury) — do `vaultBlobs` i odśmiecania (K6.2). */
export function manifestBlobRefs(files: readonly VaultFileEntry[]): string[] {
  const refs = new Set<string>();
  for (const f of files) {
    refs.add(f.blob);
    if (f.thumb) refs.add(f.thumb.blob);
  }
  return [...refs];
}

/** Suma rozmiarów plików — do łącznego limitu `MAX_ATTACHMENTS_TOTAL_BYTES` (K6.3). Nieznany rozmiar liczy się jako limit pliku. */
export function vaultFilesTotalBytes(files: readonly VaultFileEntry[]): number {
  return files.reduce((sum, f) => sum + (f.size ?? MAX_VAULT_FILE_BYTES), 0);
}

/** Typy, które wolno pokazać w podglądzie z `blob:` (§4.3). Nigdy `text/html` ani `image/svg+xml`. */
const PREVIEW_MIMES = new Set(["image/png", "image/jpeg", "image/webp", "image/gif", "application/pdf"]);

/** Typ z manifestu po liście dozwolonej; inaczej `application/octet-stream` (tylko pobranie). */
export function vaultFileBlobType(mime: unknown): string {
  const t = safeMime(mime);
  return PREVIEW_MIMES.has(t) ? t : "application/octet-stream";
}

export function canPreviewVaultFile(mime: unknown): boolean {
  return vaultFileBlobType(mime) !== "application/octet-stream";
}

const startsWith = (b: Uint8Array, sig: readonly number[], at = 0) => sig.every((v, i) => b[at + i] === v);
const ascii = (s: string) => Array.from(s, (c) => c.charCodeAt(0));

/** Czy bajty mają sygnaturę zadeklarowanego typu podglądu (typ z manifestu można podrobić). */
function matchesSignature(type: string, b: Uint8Array): boolean {
  switch (type) {
    case "image/png": return startsWith(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    case "image/jpeg": return startsWith(b, [0xff, 0xd8, 0xff]);
    case "image/gif": return startsWith(b, ascii("GIF8"));
    case "image/webp": return startsWith(b, ascii("RIFF")) && startsWith(b, ascii("WEBP"), 8);
    case "application/pdf": return startsWith(b, ascii("%PDF-"));
    default: return false;
  }
}

/**
 * Typ do podglądu odszyfrowanej treści: z listy dozwolonej **i** zgodny z sygnaturą bajtów,
 * w każdym innym przypadku `application/octet-stream`.
 */
export function vaultPreviewType(mime: unknown, plain: Uint8Array): string {
  const t = vaultFileBlobType(mime);
  return t !== "application/octet-stream" && matchesSignature(t, plain) ? t : "application/octet-stream";
}

/**
 * Jedyna droga od odszyfrowanego pliku do `Blob` (K6.3): UI nie woła `new Blob(…, { type: entry.mime })`.
 * Obrazy pokazywać tylko w `<img>`, nigdy przez nawigację ani `<iframe>` na `blob:` obrazu.
 */
export function vaultFileToBlob(entry: Pick<VaultFileEntry, "mime">, plain: Uint8Array): Blob {
  return new Blob([plain as BlobPart], { type: vaultPreviewType(entry.mime, plain) });
}

/** Miniatura do `Blob`: zawsze `VAULT_THUMB_MIME` i tylko przy zgodnej sygnaturze. */
export function vaultThumbToBlob(plain: Uint8Array): Blob {
  return new Blob([plain as BlobPart], { type: vaultPreviewType(VAULT_THUMB_MIME, plain) });
}

// ── K6.2: jawna lista blobów i odśmiecanie ───────────────────────────────────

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

/** Rekord `imageStore` to blob skarbca: typ `VAULT_BLOB_MIME` **i** nagłówek `NV1` (przegląd K6.1, M-2). */
export function isVaultRecord(rec: { type: string; bytes: ArrayBuffer }): boolean {
  return rec.type === VAULT_BLOB_MIME && isVaultFileBlob(new Uint8Array(rec.bytes, 0, Math.min(rec.bytes.byteLength, VAULT_FILE_OVERHEAD)));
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
