import { registerPlugin } from "@capacitor/core";
import { logDiag } from "@/lib/diagnostics";
import { toast } from "@/lib/notify";
import type { SaveOutcome } from "@/lib/downloadBlob";
import { saveBlob, withCacheFile } from "./fileShare";

/** `chosen` bez `ready`: folder był wybrany, ale telefon cofnął dostęp albo folder zniknął. */
export interface BackupFolderState { chosen: boolean; ready: boolean; name: string }

/** Wtyczka z `android/app/src/main/java/pl/kaczy/notki/BackupFolderPlugin.java`. Moduł wczytywany tylko w powłoce. */
const BackupFolder = registerPlugin<{
  status(): Promise<BackupFolderState>;
  pick(): Promise<BackupFolderState>;
  forget(): Promise<void>;
  save(options: { uri: string; name: string }): Promise<void>;
  saveAs(options: { uri: string; name: string; type: string }): Promise<{ saved: boolean }>;
}>("BackupFolder");

export const backupFolderStatus = (): Promise<BackupFolderState> => BackupFolder.status();
export const pickBackupFolder = (): Promise<BackupFolderState> => BackupFolder.pick();
export const forgetBackupFolder = (): Promise<void> => BackupFolder.forget();

/** Nowy plik w folderze; sprawdzenie zapisu i usunięcie najstarszych robi wtyczka. `false` = kopii nie ma. */
export async function saveToBackupFolder(content: string, name: string): Promise<boolean> {
  try {
    if (!(await BackupFolder.status()).ready) return false;
    await withCacheFile(new Blob([content], { type: "application/json" }), name, (uri) => BackupFolder.save({ uri, name }));
    return true;
  } catch (err) {
    logDiag("error", "backupFolder", "kopia do folderu nie zapisała się", err);
    return false;
  }
}

/** Systemowe „Zapisz jako”. Telefon bez takiego okna dostaje arkusz udostępniania. */
export async function saveBlobAs(blob: Blob, name: string): Promise<SaveOutcome> {
  let saved = false;
  try {
    await withCacheFile(blob, name, async (uri) => { saved = (await BackupFolder.saveAs({ uri, name, type: blob.type || "application/octet-stream" })).saved; });
    return saved ? "saved" : "cancelled";
  } catch (err) {
    logDiag("error", "backupFolder", "„Zapisz jako” nie powiodło się", err);
    if (/brak okna zapisu/.test(err instanceof Error ? err.message : "")) return saveBlob(blob, name);
    toast.error("Nie udało się zapisać pliku", { description: "Brakuje miejsca albo telefon odmówił zapisu. Wybierz inny folder." });
    return "failed";
  }
}
