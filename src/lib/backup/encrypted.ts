import { deriveKek, decryptString, encryptString, fromB64u, isValidMeta, KDF_ITERATIONS, MAX_KDF_ITERATIONS, passwordStrength, randomBytes, SALT_BYTES, toB64u, unlockWithPassword, unlockWithRecovery, VaultError, type VaultMeta } from "@/lib/vault";
import type { BackupKey } from "./backupKey";
import { ENCRYPTED_BACKUP_FORMAT } from "./parse";

export { ENCRYPTED_BACKUP_FORMAT, isEncryptedBackup } from "./parse";

/**
 * Kopia pełna zaszyfrowana hasłem (Fala 2.6 planu dopracowania). Plik to JSON z polami jawnymi (format, wersja, sól,
 * liczba iteracji) i jednym szyfrogramem całej kopii: PBKDF2-SHA-256 (sól 16 B, 600 000 iteracji) → AES-256-GCM, jak
 * w eksporcie faktur i Skarbcu. AAD wiąże szyfrogram z tym rodzajem pliku, więc nie da się go podstawić jako faktur
 * ani notatki. `v: 2` (krok 30) szyfruje kluczem kopii z `backupKey.ts`, a w `key` niesie jego opakowanie hasłem i kodem
 * awaryjnym, więc kopia automatyczna nie pyta o hasło. Pole `format` stoi pierwsze, żeby `isEncryptedBackup` rozpoznawało plik po początku tekstu.
 */

const AAD = "notki:backup:v1";

interface EncryptedBackupFile {
  format: typeof ENCRYPTED_BACKUP_FORMAT;
  v: 1;
  /** Sól PBKDF2 (base64url). */
  salt: string;
  iter: number;
  data: string;
}

const AAD_V2 = "notki:backup:v2";

interface KeyedBackupFile {
  format: typeof ENCRYPTED_BACKUP_FORMAT;
  v: 2;
  key: VaultMeta;
  data: string;
}

/** Szyfruje tekst kopii kluczem kopii z tego urządzenia, bez hasła. */
export async function encryptBackupWithKey(json: string, { meta, key }: BackupKey): Promise<string> {
  const file: KeyedBackupFile = { format: ENCRYPTED_BACKUP_FORMAT, v: 2, key: meta, data: await encryptString(key, json, AAD_V2) };
  return JSON.stringify(file);
}

/** Klucz z nagłówka pliku: najpierw hasło, potem ten sam tekst jako kod awaryjny. */
async function unlockHeader(meta: VaultMeta, secret: string, minIterations: number): Promise<CryptoKey> {
  try { return await unlockWithPassword(meta, secret, minIterations); } catch (err) {
    if (!(err instanceof VaultError) || err.code !== "bad-password") throw err;
  }
  try { return await unlockWithRecovery(meta, secret); } catch { throw new VaultError("decrypt-failed"); }
}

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

/** Odszyfrowuje plik hasłem (`v: 2` także kodem awaryjnym): zły format → `bad-format`, za mało iteracji → `weak-params`, złe hasło lub zmieniony plik → `decrypt-failed`. */
export async function decryptBackupText(text: string, password: string, minIterations: number = KDF_ITERATIONS): Promise<string> {
  let raw: Partial<EncryptedBackupFile> | Partial<KeyedBackupFile> | null;
  try { raw = JSON.parse(text) as typeof raw; } catch { throw new VaultError("bad-format"); }
  if (raw && typeof raw === "object" && raw.format === ENCRYPTED_BACKUP_FORMAT && raw.v === 2) {
    if (!isValidMeta(raw.key) || typeof raw.data !== "string") throw new VaultError("bad-format");
    return decryptString(await unlockHeader(raw.key, password, minIterations), raw.data, AAD_V2);
  }
  const f = raw as Partial<EncryptedBackupFile> | null;
  if (!f || typeof f !== "object" || f.format !== ENCRYPTED_BACKUP_FORMAT || f.v !== 1 || typeof f.salt !== "string" || typeof f.data !== "string") throw new VaultError("bad-format");
  if (typeof f.iter !== "number" || !Number.isInteger(f.iter) || f.iter < minIterations || f.iter > MAX_KDF_ITERATIONS) throw new VaultError("weak-params");
  let salt: Uint8Array;
  try { salt = fromB64u(f.salt); } catch { throw new VaultError("bad-format"); }
  if (salt.length !== SALT_BYTES) throw new VaultError("bad-format");
  const key = await deriveKek(password, salt, f.iter);
  return decryptString(key, f.data, AAD);
}
