import { del, get, set } from "idb-keyval";
import { defineKey, readKey, removeKey, writeKey } from "@/lib/storage/keys";
import { DANE } from "@/lib/storage/names";
import { createVault, isValidMeta, KDF_ITERATIONS, passwordStrength, type VaultMeta } from "@/lib/vault";

/**
 * Klucz kopii (krok 30): szyfruje każdą pełną kopię z tego urządzenia, także automatyczną, bez pytania o hasło.
 * To osobny losowy klucz, nie klucz skarbca. Hasło i kod awaryjny tylko go opakowują, a opakowanie (`meta`) jedzie
 * w nagłówku pliku, więc kopię otworzy się też na nowym telefonie. Tu leży niewyodrębnialny `CryptoKey`; hasła
 * aplikacja nie przechowuje. Klucz nie wchodzi do kopii ani synchronizacji.
 */
export interface BackupKey { meta: VaultMeta; key: CryptoKey }

/** Szyfrowanie jest włączone, a klucza nie ma (wyczyszczona baza): kopia nie może po cichu wyjść jawna. */
export class BackupKeyMissingError extends Error {
  constructor() { super("backup-key-missing"); this.name = "BackupKeyMissingError"; }
}
export const BACKUP_KEY_MISSING_NOTE = "Brakuje klucza szyfrowania na tym urządzeniu. Ustaw hasło kopii od nowa w Ustawieniach → Kopia i dane.";

const FLAG = defineKey<boolean>({ key: DANE.backupSeal, parse: (raw) => raw === "1", serialize: (v) => (v ? "1" : "0"), fallback: false });

/** Czy szyfrowanie było włączone (bez czytania bazy). */
export const backupSealFlag = (): boolean => readKey(FLAG);

/** Klucz kopii albo `null`, gdy szyfrowanie jest wyłączone. Włączone bez klucza → `BackupKeyMissingError`. */
export async function readBackupKey(): Promise<BackupKey | null> {
  let stored: Partial<BackupKey> | undefined;
  try { stored = await get<Partial<BackupKey>>(DANE.backupKey); } catch { /* baza niedostępna: rozstrzyga znacznik */ }
  if (stored?.key && isValidMeta(stored.meta)) return { meta: stored.meta, key: stored.key };
  if (stored || backupSealFlag()) throw new BackupKeyMissingError();
  return null;
}

/** Nowy klucz z hasła; jeszcze nie działa — dopiero `saveBackupKey` po zapisaniu kodu awaryjnego. */
export async function createBackupKey(password: string, iterations: number = KDF_ITERATIONS): Promise<{ backupKey: BackupKey; recoveryCode: string }> {
  if (!passwordStrength(password).ok) throw new Error("weak-password");
  const { meta, dataKey, recoveryCode } = await createVault(password, { iterations });
  const backupKey = { meta, key: dataKey };
  // Próba odczytu: hasło i kod muszą otworzyć taki plik, jaki będzie powstawał co dzień.
  const { decryptBackupText, encryptBackupWithKey } = await import("./encrypted");
  const probe = await encryptBackupWithKey("próba", backupKey);
  for (const secret of [password, recoveryCode!]) {
    if ((await decryptBackupText(probe, secret, iterations)) !== "próba") throw new Error("probe-failed");
  }
  return { backupKey, recoveryCode: recoveryCode! };
}

export async function saveBackupKey(backupKey: BackupKey): Promise<void> {
  await set(DANE.backupKey, backupKey);
  writeKey(FLAG, true);
}

export async function clearBackupKey(): Promise<void> {
  await del(DANE.backupKey);
  removeKey(FLAG);
}
