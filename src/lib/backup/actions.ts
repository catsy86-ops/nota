import { toast } from "@/lib/notify";
import { describeSkippedAttachments, type BackupAttachmentReport } from "@/lib/backup/build";
import { BACKUP_OVERSIZE_NOTE } from "@/lib/backup/parse";
import { exportFullBackup, shareFullBackup } from "@/lib/backup/download";
import { BACKUP_KEY_MISSING_NOTE, BackupKeyMissingError } from "@/lib/backup/backupKey";
import { isNativeShell } from "@/lib/native/platform";
import { LAST_AUTO_EXPORT_KEY } from "@/lib/backupReminder";

export { canShareBackupFile } from "./canShare";

/**
 * „Pobierz pełną kopię teraz” i „Wyślij kopię” z komunikatami — wspólne dla Ustawień → Kopia i dane i palety
 * (Powłoka 2.5). Wydzielone z `BackupSettings.tsx` bez zmian zachowania.
 */

/** D3: pytanie, gdy kopia pominie załączniki. Zwraca `true`, gdy użytkownik chce zapisać mimo to. */
export type SkipConfirm = (report: BackupAttachmentReport) => Promise<boolean>;

/** Dopisek do błędu, gdy powodem jest brak klucza kopii. */
const keyHint = (err: unknown) => (err instanceof BackupKeyMissingError ? { description: BACKUP_KEY_MISSING_NOTE, duration: 15000 } : undefined);

/** `password` (Fala 2.6): kopia szyfrowana hasłem, tylko pobranie — bez zapisu do zapamiętanego pliku. */
/** `true`, gdy kopia została zapisana (nie anulowana i bez błędu). */
export async function exportNow(confirm: SkipConfirm, password?: string): Promise<boolean> {
  try {
    const res = await exportFullBackup(undefined, { confirm, password });
    if (res.cancelled) return false;
    const { savedToFile, attachments, encrypted } = res;
    try { localStorage.setItem(LAST_AUTO_EXPORT_KEY, String(Date.now())); } catch { /* ignore */ }
    const skipped = describeSkippedAttachments(attachments);
    if (res.oversize) toast.warning("Kopia pobrana, ale jest za duża do wczytania", { description: BACKUP_OVERSIZE_NOTE, duration: 15000 });
    else toast.success(savedToFile ? (encrypted ? "Kopia zaszyfrowana i zapisana 🔒" : "Kopia zapisana 💾") : encrypted ? "Kopia zaszyfrowana i pobrana 🔒" : "Kopia pobrana 💾", skipped ? { description: skipped, duration: 12000 } : savedToFile && isNativeShell() ? { description: `Plik ${res.filename} jest w wybranym folderze.` } : undefined);
  } catch (err) {
    toast.error("Nie udało się zrobić kopii", keyHint(err));
    return false;
  }
  return true;
}

/** `true`, gdy kopia została wysłana (nie anulowana, nie „unsupported” i bez błędu). */
export async function shareNow(confirm: SkipConfirm, password?: string): Promise<boolean> {
  try {
    const res = await shareFullBackup(confirm, password);
    if (res === "unsupported") toast.error("Ta przeglądarka nie udostępnia plików — pobierz kopię");
    else if (res === "shared") toast.success("Wysłano kopię");
    return res === "shared";
  } catch (err) {
    toast.error("Nie udało się wysłać kopii", keyHint(err));
    return false;
  }
}
