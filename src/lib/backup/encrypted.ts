import { deriveKek, decryptString, encryptString, fromB64u, KDF_ITERATIONS, MAX_KDF_ITERATIONS, passwordStrength, randomBytes, SALT_BYTES, toB64u, VaultError } from "@/lib/vault";
import { MAX_IMPORT_FILE_SIZE } from "./parse";

/**
 * Kopia pełna zaszyfrowana hasłem (Fala 2.6 planu dopracowania). Plik to JSON z polami jawnymi (format, wersja, sól,
 * liczba iteracji) i jednym szyfrogramem całej kopii: PBKDF2-SHA-256 (sól 16 B, 600 000 iteracji) → AES-256-GCM, jak
 * w eksporcie faktur i Skarbcu. AAD wiąże szyfrogram z tym rodzajem pliku, więc nie da się go podstawić jako faktur
 * ani notatki. Pole `format` stoi pierwsze, żeby `isEncryptedBackup` rozpoznawało plik po początku tekstu.
 */

export const ENCRYPTED_BACKUP_FORMAT = "notki-backup-enc";
const AAD = "notki:backup:v1";

/** Szyfrogram w base64 jest o ⅓ większy od kopii, więc plik zaszyfrowany ma wyższy limit niż jawny. */
export const MAX_ENCRYPTED_FILE_SIZE = Math.ceil((MAX_IMPORT_FILE_SIZE * 4) / 3) + 4096;

interface EncryptedBackupFile {
  format: typeof ENCRYPTED_BACKUP_FORMAT;
  v: 1;
  /** Sól PBKDF2 (base64url). */
  salt: string;
  iter: number;
  data: string;
}

const HEAD = new RegExp(`^\\s*\\{\\s*"format"\\s*:\\s*"${ENCRYPTED_BACKUP_FORMAT}"`);

/** Czy tekst pliku to zaszyfrowana kopia (po początku, bez parsowania całości). */
export const isEncryptedBackup = (text: string): boolean => HEAD.test(text.slice(0, 200));

/** Nazwa pliku zaszyfrowanej kopii: ta sama co jawnej, z dopiskiem. */
export const encryptedBackupName = (plainName: string): string => plainName.replace(/\.json$/i, "") + "-szyfrowana.json";

/** Szyfruje tekst kopii hasłem; słabe hasło → `weak-password`, `iterations` poniżej progu tylko w testach. */
export async function encryptBackupText(json: string, password: string, iterations: number = KDF_ITERATIONS): Promise<string> {
  if (!passwordStrength(password).ok && iterations >= KDF_ITERATIONS) throw new Error("weak-password");
  const salt = randomBytes(SALT_BYTES);
  const key = await deriveKek(password, salt, iterations);
  const file: EncryptedBackupFile = { format: ENCRYPTED_BACKUP_FORMAT, v: 1, salt: toB64u(salt), iter: iterations, data: await encryptString(key, json, AAD) };
  return JSON.stringify(file);
}

/** Odszyfrowuje plik: zły format → `bad-format`, za mało iteracji → `weak-params`, złe hasło lub zmieniony plik → `decrypt-failed`. */
export async function decryptBackupText(text: string, password: string, minIterations: number = KDF_ITERATIONS): Promise<string> {
  let f: Partial<EncryptedBackupFile> | null;
  try { f = JSON.parse(text) as Partial<EncryptedBackupFile> | null; } catch { throw new VaultError("bad-format"); }
  if (!f || typeof f !== "object" || f.format !== ENCRYPTED_BACKUP_FORMAT || f.v !== 1 || typeof f.salt !== "string" || typeof f.data !== "string") throw new VaultError("bad-format");
  if (typeof f.iter !== "number" || !Number.isInteger(f.iter) || f.iter < minIterations || f.iter > MAX_KDF_ITERATIONS) throw new VaultError("weak-params");
  let salt: Uint8Array;
  try { salt = fromB64u(f.salt); } catch { throw new VaultError("bad-format"); }
  if (salt.length !== SALT_BYTES) throw new VaultError("bad-format");
  const key = await deriveKek(password, salt, f.iter);
  return decryptString(key, f.data, AAD);
}
