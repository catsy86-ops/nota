import { toast } from "@/lib/notify";
import { describeSkippedAttachments, type BackupAttachmentReport } from "@/lib/backup/build";
import { exportFullBackup, shareFullBackup, unusableBackupNote } from "@/lib/backup/download";
import { BACKUP_KEY_MISSING_NOTE, BackupKeyMissingError } from "@/lib/backup/backupKey";
import { isNativeShell } from "@/lib/native/platform";
import { markBackup } from "@/lib/backupReminder";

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
/** `true`, gdy powstała pełna kopia, którą da się wczytać (nie anulowana i bez błędu). */
export async function exportNow(confirm: SkipConfirm, password?: string): Promise<boolean> {
  try {
    const res = await exportFullBackup(undefined, { confirm, password });
    if (res.cancelled) return false;
    const { savedToFile, attachments, encrypted } = res;
    const bad = unusableBackupNote(res);
    if (bad) {
      toast.warning(res.oversize ? "Kopia pobrana, ale jest za duża do wczytania" : "Kopia pobrana, ale może być niepełna", { description: bad, duration: 15000 });
      return false;
    }
    markBackup();
    const skipped = describeSkippedAttachments(attachments);
    toast.success(savedToFile ? (encrypted ? "Kopia zaszyfrowana i zapisana 🔒" : "Kopia zapisana 💾") : encrypted ? "Kopia zaszyfrowana i pobrana 🔒" : "Kopia pobrana 💾", skipped ? { description: skipped, duration: 12000 } : savedToFile && isNativeShell() ? { description: `Plik ${res.filename} jest w wybranym folderze.` } : undefined);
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
    else if (res === "unusable") toast.warning("Kopia wysłana, ale nie wystarczy", { description: "Jest za duża do wczytania albo niepełna. Zrób kopię w Ustawieniach → Kopia i dane.", duration: 15000 });
    else if (res === "shared") toast.success("Wysłano kopię");
    return res === "shared";
  } catch (err) {
    toast.error("Nie udało się wysłać kopii", keyHint(err));
    return false;
  }
}
