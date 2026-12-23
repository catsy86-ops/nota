/**
 * Skarbiec prywatnych notatek — czysta warstwa kryptograficzna (WebCrypto,
 * zero zależności). Nie zna notatek ani Yjs; dostaje klucze i napisy.
 *
 * Model kluczy:
 *   hasło ──PBKDF2-SHA-256 (sól 16 B, ≥ 600 000 iteracji)──▶ KEK (AES-GCM, niewyodrębnialny)
 *   KEK ──AES-GCM──▶ `wrapped` = zaszyfrowany losowy klucz danych DK (32 B)
 *   kod awaryjny ──HKDF──▶ klucz awaryjny ──AES-GCM──▶ `recovery` = ten sam DK
 *   DK szyfruje treść notatek (AES-256-GCM, IV 12 B losowy na każdy zapis,
 *   AAD = id notatki, format `v1.<iv>.<szyfrogram>` w base64url).
 *
 * Dlaczego klucz danych, a nie wprost klucz z hasła: zmiana hasła i kod
 * awaryjny to wtedy tylko przepakowanie DK. Hasło nie jest nigdzie
 * przechowywane; weryfikatorem jest tag GCM przy odpakowaniu DK (plus
 * `check` — znany tekst pod DK).
 *
 * Klucz używany do pracy (DK) istnieje wyłącznie jako `CryptoKey` z
 * `extractable: false`. Surowe bajty DK żyją w pamięci tylko w chwili
 * zakładania skarbca / zmiany hasła / odpakowania i są zerowane.
 */

export const VAULT_VERSION = "v1";
/** OWASP 2023 dla PBKDF2-HMAC-SHA256. */
export const KDF_ITERATIONS = 600_000;
/**
 * Górna granica `iter` z metadanych. Metadane przychodzą z dokumentu (peer, plik,
 * backup) — `iter: 2e9` zawiesiłoby kartę na odblokowaniu (DoS), a to wartość,
 * której uczciwy klient nigdy nie zapisze.
 */
export const MAX_KDF_ITERATIONS = 3_000_000;
export const SALT_BYTES = 16;
export const IV_BYTES = 12;
const DK_BYTES = 32;
const RECOVERY_BYTES = 20; // 160 bitów = 32 znaki base32

const AAD_DK = "notki:vault:dk";
const AAD_DK_RECOVERY = "notki:vault:dk:recovery";
const AAD_DK_PASSKEY = "notki:vault:dk:passkey";
const AAD_CHECK = "notki:vault:check";
const CHECK_PLAINTEXT = "notki-vault-ok";

type VaultErrorCode = "bad-format" | "unsupported-version" | "decrypt-failed" | "bad-password" | "bad-recovery" | "weak-params";

export class VaultError extends Error {
  constructor(public readonly code: VaultErrorCode, message?: string) {
    super(message ?? code);
    this.name = "VaultError";
  }
}

// ── base64url ────────────────────────────────────────────────────────────────

export function toB64u(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function fromB64u(s: string): Uint8Array {
  if (!/^[A-Za-z0-9_-]*$/.test(s)) throw new VaultError("bad-format");
  const pad = s.length % 4 === 0 ? "" : "=".repeat(4 - (s.length % 4));
  const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/") + pad);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function randomBytes(n: number): Uint8Array {
  return crypto.getRandomValues(new Uint8Array(n));
}

const enc = new TextEncoder();
const dec = new TextDecoder();

/** AAD notatki: szyfrogram jednej notatki nie odszyfruje się pod id innej. */
export const noteAad = (noteId: string) => `notki:note:${noteId}`;

/** Format v2 (V-3): AAD wiąże szyfrogram z epoką skarbca — szyfrogram z innej epoki albo innego skarbca nie odszyfruje się. */
const VAULT_VERSION_V2 = "v2";
const noteAadV2 = (noteId: string, epoch: number) => `notki:v2:${epoch}:${noteId}`;
/**
 * Format v3 (K6.3, §4.5): notatka z plikami skarbca. Starszy klient odrzuca prefiks (`unsupported-version`), więc nie
 * edytuje notatki i nie gubi kluczy plików. Wersja w AAD: podmiana prefiksu na `v2.` nie przejdzie odszyfrowania.
 */
const VAULT_VERSION_V3 = "v3";
const noteAadV3 = (noteId: string, epoch: number) => `notki:v3:${epoch}:${noteId}`;

// ── szyfrowanie ──────────────────────────────────────────────────────────────

async function encryptBytes(key: CryptoKey, plain: Uint8Array, aad: string, version: string = VAULT_VERSION): Promise<string> {
  const iv = randomBytes(IV_BYTES);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: enc.encode(aad) }, key, plain));
  return `${version}.${toB64u(iv)}.${toB64u(ct)}`;
}

async function decryptBytes(key: CryptoKey, token: string, aad: string): Promise<Uint8Array> {
  if (typeof token !== "string") throw new VaultError("bad-format");
  const parts = token.split(".");
  if (parts.length !== 3) throw new VaultError("bad-format");
  if (parts[0] !== VAULT_VERSION && parts[0] !== VAULT_VERSION_V2 && parts[0] !== VAULT_VERSION_V3) throw new VaultError("unsupported-version", `Nieobsługiwana wersja formatu: ${parts[0].slice(0, 8)}`);
  let iv: Uint8Array;
  let ct: Uint8Array;
  try { iv = fromB64u(parts[1]); ct = fromB64u(parts[2]); } catch { throw new VaultError("bad-format"); }
  if (iv.length !== IV_BYTES || ct.length < 16) throw new VaultError("bad-format");
  try {
    return new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv, additionalData: enc.encode(aad) }, key, ct));
  } catch {
    // Zły klucz, zmieniony szyfrogram i zły AAD są nie do odróżnienia — celowo.
    throw new VaultError("decrypt-failed");
  }
}

export function encryptString(key: CryptoKey, plaintext: string, aad: string): Promise<string> {
  return encryptBytes(key, enc.encode(plaintext), aad);
}

export async function decryptString(key: CryptoKey, token: string, aad: string): Promise<string> {
  return dec.decode(await decryptBytes(key, token, aad));
}

/** Rozpoznaje żeton notatki (v1–v3) bez odszyfrowywania (np. przy imporcie). */
export function looksLikeVaultToken(s: unknown): s is string {
  return typeof s === "string" && /^v[123]\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]{22,}$/.test(s);
}

// ── klucze ───────────────────────────────────────────────────────────────────

/** KEK z hasła. `iterations` poniżej progu dopuszcza tylko wołający (testy). */
export async function deriveKek(password: string, salt: Uint8Array, iterations: number = KDF_ITERATIONS): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey("raw", enc.encode(password.normalize("NFKC")), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

async function deriveRecoveryKek(code: Uint8Array): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey("raw", code, "HKDF", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "HKDF", hash: "SHA-256", salt: new Uint8Array(32), info: enc.encode("notki-vault-recovery-v1") },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

/** Surowe bajty DK → niewyodrębnialny CryptoKey. */
export function importDataKey(raw: Uint8Array): Promise<CryptoKey> {
  return crypto.subtle.importKey("raw", raw, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}

// ── kod awaryjny (base32, grupy po 4) ────────────────────────────────────────

const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export function encodeRecoveryCode(bytes: Uint8Array): string {
  let bits = 0, value = 0, out = "";
  for (const b of bytes) {
    value = (value << 8) | b;
    bits += 8;
    while (bits >= 5) { out += B32[(value >>> (bits - 5)) & 31]; bits -= 5; }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out.match(/.{1,4}/g)!.join("-");
}

/**
 * 1.7: kod awaryjny w trakcie wpisywania albo po wklejeniu — wielkie litery, dowolne separatory (spacje,
 * kropki, myślniki, nowe linie) usunięte, grupy po 4 z myślnikiem, najwyżej tyle znaków, ile ma kod.
 * Znaki spoza alfabetu zostają (dekoder zgłosi błąd), żeby literówka nie znikała po cichu.
 */
export function formatRecoveryInput(raw: string): string {
  const max = Math.ceil((RECOVERY_BYTES * 8) / 5);
  const clean = raw.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, max);
  return clean.match(/.{1,4}/g)?.join("-") ?? "";
}

export function decodeRecoveryCode(code: string): Uint8Array {
  const clean = code.toUpperCase().replace(/[\s-]/g, "").replace(/0/g, "O").replace(/1/g, "I");
  if (!/^[A-Z2-7]+$/.test(clean)) throw new VaultError("bad-recovery");
  const out: number[] = [];
  let bits = 0, value = 0;
  for (const ch of clean) {
    value = (value << 5) | B32.indexOf(ch);
    bits += 5;
    if (bits >= 8) { out.push((value >>> (bits - 8)) & 255); bits -= 8; }
  }
  const bytes = Uint8Array.from(out).slice(0, RECOVERY_BYTES);
  if (bytes.length !== RECOVERY_BYTES) throw new VaultError("bad-recovery");
  return bytes;
}

// ── metadane skarbca (synchronizowane; nie zawierają niczego tajnego) ────────

export interface VaultMeta {
  v: 1;
  /** Sól PBKDF2 (base64url, 16 B). Nie jest tajna. */
  salt: string;
  iter: number;
  /** DK zaszyfrowany kluczem z hasła. */
  wrapped: string;
  /** Znany tekst pod DK — potwierdza, że odpakowany klucz jest właściwy. */
  check: string;
  /** DK zaszyfrowany kodem awaryjnym (brak, gdy użytkownik go nie chce). */
  recovery?: string;
  /** Odblokowanie biometrią (V-4): wspólna sól PRF i opakowania klucza dla każdego passkeya. Brak = bez passkeya. */
  passkeys?: PasskeyMeta;
  /** Licznik zmian klucza — inne urządzenie po zmianie hasła widzi, że jego sesja jest nieaktualna. */
  epoch: number;
  /**
   * K8 (2026-11-30): losowy identyfikator skarbca (16 B, base64url), stały przy zmianach hasła. Tylko do rozróżnienia
   * „ten sam skarbiec po zmianie hasła” od „inny skarbiec” przy poprzednich nagłówkach (`rememberPrevHeader`). Jawny
   * i nieuwierzytelniony — poza odciskami (`fingerprint`, `metaFingerprint`) i pinem `extra`; czytany przez `vaultIdOf`.
   * Brak w skarbcach sprzed K8 (dostają go przy następnej zmianie hasła) i po zmianie hasła w starszej wersji.
   */
  vid?: string;
}

interface CreatedVault {
  meta: VaultMeta;
  dataKey: CryptoKey;
  /** Pokazywany raz; nigdzie nie zapisywany. */
  recoveryCode: string | null;
}

interface VaultOptions {
  /** Domyślnie `KDF_ITERATIONS`; niższe wartości są dla testów. */
  iterations?: number;
}

export function isValidMeta(m: unknown): m is VaultMeta {
  if (!m || typeof m !== "object") return false;
  const x = m as Record<string, unknown>;
  return x.v === 1 && typeof x.salt === "string" && x.salt.length <= 64 && typeof x.iter === "number" && Number.isInteger(x.iter)
    && x.iter > 0 && x.iter <= MAX_KDF_ITERATIONS
    && typeof x.wrapped === "string" && x.wrapped.length <= 256 && typeof x.check === "string" && x.check.length <= 256
    && (x.recovery === undefined || (typeof x.recovery === "string" && x.recovery.length <= 256))
    && (x.passkeys === undefined || isValidPasskeyMeta(x.passkeys))
    // K1: epoka to licznik zmian hasła — całkowita 1…1 000 000 (1,5, −3 i 1e300 z dokumentu odpadają).
    && typeof x.epoch === "number" && Number.isSafeInteger(x.epoch) && x.epoch >= 1 && x.epoch <= MAX_EPOCH;
}

/**
 * SK2: stan surowej wartości pod kluczem `meta`. `newer` — numer formatu wyższy niż znany (`v` > 1): nagłówek zapisała
 * nowsza aplikacja i nie jest uszkodzony, więc naprawa nie może go zastąpić.
 */
export type VaultHeaderState = "none" | "ok" | "corrupt" | "newer";
export function vaultHeaderState(raw: unknown): VaultHeaderState {
  if (raw === undefined || raw === null) return "none";
  if (isValidMeta(raw)) return "ok";
  const v = typeof raw === "object" ? (raw as { v?: unknown }).v : undefined;
  return typeof v === "number" && v > 1 ? "newer" : "corrupt";
}

/** `vid` z metadanych, jeśli ma poprawny kształt; zły albo brak — `undefined` (nie unieważnia metadanych). */
export function vaultIdOf(m: unknown): string | undefined {
  const v = m && typeof m === "object" ? (m as { vid?: unknown }).vid : undefined;
  return typeof v === "string" && /^[A-Za-z0-9_-]{22}$/.test(v) ? v : undefined;
}

/** Górna granica epoki z metadanych (K1). */
export const MAX_EPOCH = 1_000_000;

/** Nowy skarbiec (albo nowy klucz danych przy zmianie hasła). */
export async function createVault(password: string, { iterations = KDF_ITERATIONS, withRecovery = true, epoch = 1, vid }: VaultOptions & { withRecovery?: boolean; epoch?: number; /** Zmiana hasła: `vid` dotychczasowego skarbca; brak — nowy. */ vid?: string } = {}): Promise<CreatedVault> {
  const salt = randomBytes(SALT_BYTES);
  const raw = randomBytes(DK_BYTES);
  try {
    const [kek, dataKey] = await Promise.all([deriveKek(password, salt, iterations), importDataKey(raw)]);
    const wrapped = await encryptBytes(kek, raw, AAD_DK);
    const check = await encryptString(dataKey, CHECK_PLAINTEXT, AAD_CHECK);
    let recovery: string | undefined;
    let recoveryCode: string | null = null;
    if (withRecovery) {
      const code = randomBytes(RECOVERY_BYTES);
      recovery = await encryptBytes(await deriveRecoveryKek(code), raw, AAD_DK_RECOVERY);
      recoveryCode = encodeRecoveryCode(code);
      code.fill(0);
    }
    return { meta: { v: 1, salt: toB64u(salt), iter: iterations, wrapped, check, ...(recovery ? { recovery } : {}), epoch, vid: vid ?? toB64u(randomBytes(16)) }, dataKey, recoveryCode };
  } finally {
    raw.fill(0);
  }
}

async function finishUnlock(meta: VaultMeta, raw: Uint8Array): Promise<CryptoKey> {
  try {
    if (raw.length !== DK_BYTES) throw new VaultError("decrypt-failed");
    const key = await importDataKey(raw);
    if ((await decryptString(key, meta.check, AAD_CHECK)) !== CHECK_PLAINTEXT) throw new VaultError("decrypt-failed");
    return key;
  } finally {
    raw.fill(0);
  }
}

/**
 * Klucz danych z hasła. `minIterations` chroni przed metadanymi z dokumentu,
 * które ktoś obniżył, żeby ułatwić zgadywanie.
 */
export async function unlockWithPassword(meta: VaultMeta, password: string, minIterations: number = KDF_ITERATIONS): Promise<CryptoKey> {
  if (meta.iter < minIterations) throw new VaultError("weak-params", "Skarbiec ma zbyt słabe parametry KDF");
  const kek = await deriveKek(password, fromB64u(meta.salt), meta.iter);
  let raw: Uint8Array;
  try { raw = await decryptBytes(kek, meta.wrapped, AAD_DK); } catch (e) {
    if (e instanceof VaultError && e.code === "decrypt-failed") throw new VaultError("bad-password");
    throw e;
  }
  return finishUnlock(meta, raw);
}

export async function unlockWithRecovery(meta: VaultMeta, recoveryCode: string): Promise<CryptoKey> {
  if (!meta.recovery) throw new VaultError("bad-recovery", "Ten skarbiec nie ma kodu awaryjnego");
  const code = decodeRecoveryCode(recoveryCode);
  let raw: Uint8Array;
  try { raw = await decryptBytes(await deriveRecoveryKek(code), meta.recovery, AAD_DK_RECOVERY); } catch (e) {
    if (e instanceof VaultError && e.code === "decrypt-failed") throw new VaultError("bad-recovery");
    throw e;
  } finally { code.fill(0); }
  return finishUnlock(meta, raw);
}

// ── miernik hasła ────────────────────────────────────────────────────────────

/** Minimum dla nowych haseł (V-1). Stare, krótsze hasła dalej odblokowują skarbiec — minimum dotyczy tylko zapisu. */
export const MIN_PASSWORD_LENGTH = 12;

interface PasswordStrength {
  /** 0–4. */
  score: 0 | 1 | 2 | 3 | 4;
  label: string;
  ok: boolean;
}

/** Najczęstsze hasła (PL/EN) i hasła „z nazwy aplikacji”; porównanie po zdjęciu cyfr/znaków z końca. */
const COMMON_PASSWORDS = new Set([
  "password", "passw0rd", "haslo", "haslo123", "qwerty", "qwertyui", "qwertyuiop", "qwerty123", "asdfghjk", "zxcvbnm",
  "12345678", "123456789", "1234567890", "11111111", "00000000", "1q2w3e4r", "1qaz2wsx", "zaq12wsx", "admin", "admin123",
  "letmein", "welcome", "iloveyou", "monkey", "dragon", "master", "abc12345", "polska", "kocham", "notatnik", "notki",
  "skarbiec", "sekret", "tajne", "tajnehaslo", "mojehaslo", "superhaslo", "trustno1", "changeme",
]);

const KEYBOARD_ROWS = ["qwertyuiop", "asdfghjkl", "zxcvbnm", "1234567890", "qazwsxedcrfvtgbyhnujmik"];

/**
 * Hasła, które przechodzą długość, a łamie się je w sekundach: ≤ 3 różne znaki,
 * powtarzany wzorzec („abababab”), ciąg kolejnych znaków („abcdefgh”, „87654321”,
 * „qwertyui”) albo pozycja z listy najczęstszych haseł (też z doklejoną cyfrą/rokiem).
 */
export function isTrivialPassword(pw: string): boolean {
  const p = pw.normalize("NFKC").toLowerCase();
  const chars = [...p];
  if (chars.length === 0) return false;
  if (new Set(chars).size <= 3) return true;
  for (let period = 1; period <= 4; period++) {
    const unit = chars.slice(0, period).join("");
    if (chars.length % period === 0 && unit.repeat(chars.length / period) === p) return true;
  }
  const stripped = p.replace(/[\d\W_]+$/u, "");
  if (COMMON_PASSWORDS.has(p) || COMMON_PASSWORDS.has(stripped)) return true;
  // Ciąg kolejnych kodów znaków (rosnąco lub malejąco) albo fragment rzędu klawiatury.
  const codes = chars.map((c) => c.codePointAt(0)!);
  const steps = new Set(codes.slice(1).map((c, i) => c - codes[i]));
  if (steps.size === 1 && (steps.has(1) || steps.has(-1))) return true;
  const rev = [...p].reverse().join("");
  if (KEYBOARD_ROWS.some((row) => row.includes(p) || row.includes(rev))) return true;
  return false;
}

/** Prosty szacunek: długość i różnorodność znaków; bez słownika, więc tylko wskazówka. */
export function passwordStrength(pw: string): PasswordStrength {
  const len = [...pw].length;
  if (len === 0) return { score: 0, label: "", ok: false };
  if (len >= MIN_PASSWORD_LENGTH && isTrivialPassword(pw)) return { score: 0, label: "Zbyt oczywiste", ok: false };
  const classes = [/[a-ząćęłńóśźż]/, /[A-ZĄĆĘŁŃÓŚŹŻ]/, /\d/, /[^A-Za-z0-9ąćęłńóśźżĄĆĘŁŃÓŚŹŻ]/].filter((r) => r.test(pw)).length;
  const unique = new Set(pw).size;
  let score = 0;
  if (len >= MIN_PASSWORD_LENGTH) score = 1;
  if (len >= 12 && classes >= 2 && unique >= 6) score = 2;
  if (len >= 14 && classes >= 3 && unique >= 8) score = 3;
  if (len >= 20 || (len >= 16 && classes >= 3 && unique >= 10)) score = 4;
  if (len < MIN_PASSWORD_LENGTH) return { score: 0, label: "Za krótkie", ok: false };
  const label = ["Za krótkie", "Słabe", "Średnie", "Dobre", "Mocne"][score];
  // „Słabe” nie przechodzi: przy minimum 12 znaków liczy się różnorodność (score ≥ 2).
  return { score: score as PasswordStrength["score"], label, ok: score >= 2 };
}

/** Szyfruje notatkę w formacie v2 (V-3): AAD z epoką. Zapis v2 jest wyłączony, dopóki nie ma bramki wersji. */
export function encryptNoteStringV2(key: CryptoKey, plaintext: string, noteId: string, epoch: number): Promise<string> {
  return encryptBytes(key, enc.encode(plaintext), noteAadV2(noteId, epoch), VAULT_VERSION_V2);
}

/** Szyfruje notatkę z plikami skarbca w formacie v3 (K6.3): jak v2, ale z wersją w AAD i prefiksie. */
export function encryptNoteStringV3(key: CryptoKey, plaintext: string, noteId: string, epoch: number): Promise<string> {
  return encryptBytes(key, enc.encode(plaintext), noteAadV3(noteId, epoch), VAULT_VERSION_V3);
}

/** Odszyfrowuje notatkę v1, v2 albo v3: wersja z prefiksu tokenu wybiera AAD. */
export async function decryptNoteString(key: CryptoKey, token: string, noteId: string, epoch: number): Promise<string> {
  const version = typeof token === "string" ? token.split(".")[0] : "";
  const aad = version === VAULT_VERSION_V3 ? noteAadV3(noteId, epoch) : version === VAULT_VERSION_V2 ? noteAadV2(noteId, epoch) : noteAad(noteId);
  return decryptString(key, token, aad);
}

// ── odblokowanie biometrią (V-4, WebAuthn PRF) ───────────────────────────────

/** Passkey z rozszerzeniem PRF: wspólna sól ewaluacji i opakowania klucza danych dla każdego passkeya (id = credentialId, base64url). */
export interface PasskeyMeta {
  salt: string;
  entries: { id: string; wrapped: string }[];
}

export const MAX_PASSKEYS = 5;

export function isValidPasskeyMeta(x: unknown): x is PasskeyMeta {
  if (!x || typeof x !== "object") return false;
  const p = x as Record<string, unknown>;
  if (typeof p.salt !== "string" || p.salt.length > 64 || !Array.isArray(p.entries) || p.entries.length > MAX_PASSKEYS) return false;
  return p.entries.every((e) => {
    const en = e as Record<string, unknown> | null;
    return !!en && typeof en.id === "string" && en.id.length > 0 && en.id.length <= 256
      && typeof en.wrapped === "string" && en.wrapped.length <= 256;
  });
}

/** Klucz opakowania z wyniku PRF (32 B wysokiej entropii): HKDF, bez soli. */
async function derivePasskeyKek(prf: Uint8Array): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey("raw", prf, "HKDF", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "HKDF", hash: "SHA-256", salt: new Uint8Array(32), info: enc.encode("notki-vault-passkey-v1") },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

/**
 * Surowy klucz danych dla potwierdzonego hasłem zapisu nowego passkeya. Wynik jest tylko do natychmiastowego
 * opakowania i wyzerowania przez wołającego. Zły hasło → `bad-password`.
 */
export async function unwrapRawWithPassword(meta: VaultMeta, password: string, minIterations: number = KDF_ITERATIONS): Promise<Uint8Array> {
  if (meta.iter < minIterations) throw new VaultError("weak-params", "Skarbiec ma zbyt słabe parametry KDF");
  const kek = await deriveKek(password, fromB64u(meta.salt), meta.iter);
  let raw: Uint8Array;
  try { raw = await decryptBytes(kek, meta.wrapped, AAD_DK); } catch (e) {
    if (e instanceof VaultError && e.code === "decrypt-failed") throw new VaultError("bad-password");
    throw e;
  }
  if (raw.length !== DK_BYTES) { raw.fill(0); throw new VaultError("decrypt-failed"); }
  return raw;
}

/** Opakowanie klucza danych kluczem z PRF passkeya. */
export async function wrapDataKeyForPasskey(raw: Uint8Array, prf: Uint8Array): Promise<string> {
  return encryptBytes(await derivePasskeyKek(prf), raw, AAD_DK_PASSKEY);
}

/** Odblokowanie passkeyem: znajduje opakowanie po id i odpakowuje je wynikiem PRF. Błąd → `decrypt-failed`. */
export async function unlockWithPasskey(meta: VaultMeta, credentialId: string, prf: Uint8Array): Promise<CryptoKey> {
  const entry = meta.passkeys?.entries.find((e) => e.id === credentialId);
  if (!entry) throw new VaultError("decrypt-failed", "Ten klucz nie jest zapisany w skarbcu");
  const raw = await decryptBytes(await derivePasskeyKek(prf), entry.wrapped, AAD_DK_PASSKEY);
  return finishUnlock(meta, raw);
}

/**
 * Surowy klucz danych z kodu awaryjnego — tylko do resetu hasła, który zachowuje stary klucz w łańcuchu (K2, KR-6).
 * Sprawdza `check`; wynik zeruje wołający. Zły kod → `bad-recovery`.
 */
export async function unwrapRawWithRecovery(meta: VaultMeta, recoveryCode: string): Promise<Uint8Array> {
  if (!meta.recovery) throw new VaultError("bad-recovery", "Ten skarbiec nie ma kodu awaryjnego");
  const code = decodeRecoveryCode(recoveryCode);
  let raw: Uint8Array;
  try { raw = await decryptBytes(await deriveRecoveryKek(code), meta.recovery, AAD_DK_RECOVERY); } catch (e) {
    if (e instanceof VaultError && e.code === "decrypt-failed") throw new VaultError("bad-recovery");
    throw e;
  } finally { code.fill(0); }
  return verifiedRaw(meta, raw);
}

/** Surowy klucz po sprawdzeniu `check`; zły klucz — bufor wyzerowany i `decrypt-failed`. */
async function verifiedRaw(meta: VaultMeta, raw: Uint8Array): Promise<Uint8Array> {
  let ok = false;
  try {
    if (raw.length === DK_BYTES) ok = (await decryptString(await importDataKey(raw), meta.check, AAD_CHECK)) === CHECK_PLAINTEXT;
  } catch { ok = false; } finally { if (!ok) raw.fill(0); }
  if (!ok) throw new VaultError("decrypt-failed");
  return raw;
}

/**
 * K4: surowy klucz danych z hasła, sprawdzony `check` (C-8: `unwrapRawWithPassword` go nie sprawdza). Do odzysku
 * drugiego skarbca z lokalnego nagłówka — wynik zeruje wołający. Złe hasło → `bad-password`.
 */
export async function unwrapRawWithPasswordChecked(meta: VaultMeta, password: string, minIterations: number = KDF_ITERATIONS): Promise<Uint8Array> {
  return verifiedRaw(meta, await unwrapRawWithPassword(meta, password, minIterations));
}

// ── Wycofane klucze (K2 planu Skarbca krypto, §3.1–3.2) ───────────────────────────────────────────────

/**
 * Wpis łańcucha: stary klucz danych opakowany BIEŻĄCYM kluczem danych. Każdy wpis pod własnym kluczem mapy skarbca
 * `retired:<epoch>:<fp>` (nie jedna tablica — tablica przegrywa wyścig z równoległą zmianą i łańcuch odpada cały).
 * `src`: `rekey` — klucz sprzed resetu hasła kodem awaryjnym; `foreign` — klucz drugiego skarbca (K4).
 */
export interface RetiredKey {
  v: 1;
  epoch: number;
  fp: string;
  src: "rekey" | "foreign";
  iv: string;
  wrapped: string;
  retiredAt: number;
}

export const RETIRED_PREFIX = "retired:";
export const RETIRED_MAX_RAW = 16;
/** Wpisy łańcucha w kopii JSON robionej przy zablokowanym skarbcu (bez odpakowania nie da się odsiać podrzuconych). */
const RETIRED_BACKUP_MAX = 256;
const RETIRED_MAX_REKEY = 3;
const RETIRED_MAX_FOREIGN = 1;
/** K3 (KR-2): wpis wygasa po 90 dniach od `retiredAt`; niepuste `failed` wydłuża to najwyżej do 180 dni (§3.6). */
export const RETIRED_TTL_MS = 90 * 86_400_000;
export const RETIRED_TTL_FAILED_MS = 180 * 86_400_000;
const RETIRED_FIELDS = ["epoch", "fp", "iv", "retiredAt", "src", "v", "wrapped"];
const B64U_RE = /^[A-Za-z0-9_-]+$/;

export const retiredMapKey = (epoch: number, fp: string) => `${RETIRED_PREFIX}${epoch}:${fp}`;
/** `src` i `retiredAt` są w AAD: bez bieżącego klucza nie da się przerobić wpisu `rekey` na niewypieralny ani odmłodzić. */
const retiredAad = (e: Pick<RetiredKey, "epoch" | "fp" | "src" | "retiredAt">) => `notki:vault:retired:${e.epoch}:${e.fp}:${e.src}:${e.retiredAt}`;

/**
 * Odcisk metadanych skarbca do łańcucha: base64url pierwszych 16 bajtów SHA-256 z `epoch|salt|wrapped|check`
 * (22 znaki). Bez `iter` — da się go policzyć także z nagłówka starego pinu.
 */
export async function metaFingerprint(m: { epoch: number; salt: string; wrapped: string; check: string }): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode([m.epoch, m.salt, m.wrapped, m.check].join("|"))));
  return toB64u(digest.slice(0, 16));
}

/** Kształt wpisu z dokumentu (niezaufany): dokładnie znane pola, typy, długości, klucz mapy zgodny z wpisem. */
export function parseRetired(mapKey: string, raw: unknown, currentFp: string): RetiredKey | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const x = raw as Record<string, unknown>;
  if (Object.keys(x).sort().join(",") !== RETIRED_FIELDS.join(",")) return null;
  if (x.v !== 1 || (x.src !== "rekey" && x.src !== "foreign")) return null;
  if (!Number.isSafeInteger(x.epoch) || (x.epoch as number) < 1 || (x.epoch as number) > MAX_EPOCH) return null;
  if (typeof x.fp !== "string" || x.fp.length !== 22 || !B64U_RE.test(x.fp) || x.fp === currentFp) return null;
  if (typeof x.iv !== "string" || x.iv.length !== 16 || !B64U_RE.test(x.iv)) return null;
  if (typeof x.wrapped !== "string" || x.wrapped.length !== 64 || !B64U_RE.test(x.wrapped)) return null;
  if (!Number.isSafeInteger(x.retiredAt) || (x.retiredAt as number) < 0) return null;
  if (mapKey !== retiredMapKey(x.epoch as number, x.fp)) return null;
  return x as unknown as RetiredKey;
}

/** Opakowanie surowego starego klucza bieżącym kluczem danych (nowe `iv` przy każdym opakowaniu). */
export async function wrapRetired(currentKey: CryptoKey, raw: Uint8Array, head: Pick<RetiredKey, "epoch" | "fp" | "src" | "retiredAt">): Promise<RetiredKey> {
  if (raw.length !== DK_BYTES) throw new VaultError("bad-format");
  const iv = randomBytes(IV_BYTES);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: enc.encode(retiredAad(head)) }, currentKey, raw));
  return { v: 1, epoch: head.epoch, fp: head.fp, src: head.src, iv: toB64u(iv), wrapped: toB64u(ct), retiredAt: head.retiredAt };
}

/** Surowy stary klucz z wpisu (wynik zeruje wołający). Obcy klucz, zmienione pole AAD albo szyfrogram → `decrypt-failed`. */
export async function unwrapRetired(currentKey: CryptoKey, e: RetiredKey): Promise<Uint8Array> {
  let raw: Uint8Array;
  try {
    raw = new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: fromB64u(e.iv), additionalData: enc.encode(retiredAad(e)) }, currentKey, fromB64u(e.wrapped)));
  } catch {
    throw new VaultError("decrypt-failed");
  }
  if (raw.length !== DK_BYTES) { raw.fill(0); throw new VaultError("decrypt-failed"); }
  return raw;
}

interface CleanedRetired {
  /** Wpisy, które odpakowują się bieżącym kluczem, w limitach (najnowsze `retiredAt`), od najnowszego. */
  valid: RetiredKey[];
  /** Klucze mapy do sprzątnięcia: zły kształt, obcy klucz, nadmiar ponad limit. */
  bad: string[];
  /** Ponad `RETIRED_MAX_RAW` surowych wpisów — łańcuch odrzucony w całości. */
  overflow: boolean;
}

/**
 * Walidacja łańcucha (§3.2). Limity 3 `rekey` + 1 `foreign` liczone dopiero po wpisach, które odpakowały się bieżącym
 * kluczem — jeden dopisany śmieć nie wyłącza łańcucha. Bez porównywania epoki z bieżącą (P2: oba skarbce mają epokę 1).
 */
export async function cleanRetired(
  entries: readonly (readonly [string, unknown])[], currentKey: CryptoKey, currentFp: string,
  /** Sprzątanie (K3, §3.6) ogląda więcej surowych wpisów, żeby wyjść z przepełnienia; odczyt trzyma się progu 16. */
  { maxRaw = RETIRED_MAX_RAW }: { maxRaw?: number } = {},
): Promise<CleanedRetired> {
  if (entries.length > maxRaw) return { valid: [], bad: [], overflow: true };
  const ok: RetiredKey[] = [];
  const bad: string[] = [];
  for (const [k, raw] of entries) {
    const e = parseRetired(k, raw, currentFp);
    if (!e) { bad.push(k); continue; }
    try { (await unwrapRetired(currentKey, e)).fill(0); ok.push(e); } catch { bad.push(k); }
  }
  const { kept, dropped } = limitRetired(ok);
  for (const e of dropped) bad.push(retiredMapKey(e.epoch, e.fp));
  return { valid: kept, bad, overflow: false };
}

/** Limity łańcucha: 3 `rekey` + 1 `foreign`, najnowsze według `retiredAt`; `kept` od najnowszego. */
export function limitRetired(entries: readonly RetiredKey[]): { kept: RetiredKey[]; dropped: RetiredKey[] } {
  const kept: RetiredKey[] = [];
  const dropped: RetiredKey[] = [];
  let rekey = 0;
  let foreign = 0;
  for (const e of [...entries].sort((a, b) => b.retiredAt - a.retiredAt)) {
    const fits = e.src === "rekey" ? rekey++ < RETIRED_MAX_REKEY : foreign++ < RETIRED_MAX_FOREIGN;
    (fits ? kept : dropped).push(e);
  }
  return { kept, dropped };
}

/** Przepakowanie wpisu nowym kluczem danych: te same `epoch`, `fp`, `src`, `retiredAt` (ten sam klucz mapy), nowe `iv`. */
export async function rewrapRetired(oldKey: CryptoKey, newKey: CryptoKey, e: RetiredKey): Promise<RetiredKey> {
  const raw = await unwrapRetired(oldKey, e);
  try { return await wrapRetired(newKey, raw, e); } finally { raw.fill(0); }
}

/** K3: stary klucz danych z wpisu jako nieeksportowalny `CryptoKey`; surowe bajty zerowane od razu. */
export async function openRetired(currentKey: CryptoKey, e: RetiredKey): Promise<CryptoKey> {
  const raw = await unwrapRetired(currentKey, e);
  try { return await importDataKey(raw); } finally { raw.fill(0); }
}

/**
 * K3 (§3.6): łańcuch do kopii JSON — tylko wpisy o poprawnym kształcie dla tego nagłówka (odpakowanie sprawdzi
 * odblokowanie po przywróceniu, sprzątanie usunie resztę). Bez poprawnych wpisów — `undefined` (brak sekcji).
 */
export async function retiredForBackup(meta: unknown, entries: readonly (readonly [string, unknown])[]): Promise<Record<string, RetiredKey> | undefined> {
  if (!isValidMeta(meta)) return undefined;
  const fp = await metaFingerprint(meta);
  const out: Record<string, RetiredKey> = {};
  // Kształt przed limitem: śmieci posortowane przed poprawnymi wpisami nie wypchną ich z kopii.
  for (const [k, v] of entries) {
    const e = parseRetired(k, v, fp);
    if (e) out[k] = e;
    // Przegląd poprawek K7, L-4: przy zablokowanym skarbcu nie wiadomo, które są prawdziwe — do 256, sprzątanie po
    // odblokowaniu usunie podrzucone.
    if (Object.keys(out).length >= RETIRED_BACKUP_MAX) break;
  }
  return Object.keys(out).length ? out : undefined;
}

/** Odwrotność przy przywracaniu: sekcja z pliku jest niezaufana — ta sama walidacja kształtu co dane z dokumentu. */
export async function retiredFromBackup(meta: unknown, raw: unknown): Promise<Map<string, RetiredKey>> {
  const out = new Map<string, RetiredKey>();
  if (!isValidMeta(meta) || !raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  const fp = await metaFingerprint(meta);
  for (const [k, v] of Object.entries(raw).slice(0, RETIRED_BACKUP_MAX)) {
    const e = parseRetired(k, v, fp);
    if (e) out.set(k, e);
  }
  return out;
}
