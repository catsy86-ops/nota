import { isNativeShell } from "@/lib/native/platform";

/** Po tylu ms zwalniamy adres `blob:` — przeglądarka musi zdążyć zacząć pobieranie. */
export const DOWNLOAD_REVOKE_MS = 10_000;

/** `unsure`: Android zgłosił anulowanie, ale robi to też wtedy, gdy aplikacja docelowa pokazała tylko okienko i plik przyjęła. `cancelled`: rezygnacja w oknie „Zapisz jako”. */
export type SaveOutcome = "saved" | "unsure" | "failed" | "cancelled";

/**
 * Pobranie pliku przez ukryty link. Adres zwalniamy z opóźnieniem, nie od razu po `click()`:
 * Safari i część Androidów czyta blob asynchronicznie, a wczesne `revokeObjectURL` urywa pobieranie.
 * Wynik mówi, co się stało w APK (`SaveOutcome`). Przeglądarka tego nie zdradza, więc tam zawsze `saved`.
 */
export function downloadBlob(blob: Blob, filename: string): Promise<SaveOutcome> {
  // Z-13.4: WebView w APK nie pobiera przez `<a download>` — plik idzie do arkusza udostępniania.
  if (isNativeShell()) {
    return import("@/lib/native/fileShare").then((m) => m.saveBlob(blob, filename)).catch(() => "failed" as const);
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.rel = "noopener";
  a.style.display = "none";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), DOWNLOAD_REVOKE_MS);
  return Promise.resolve("saved");
}

/** Kopia danych: w APK okno „Zapisz jako” zamiast udostępniania, żeby plik został w telefonie. W przeglądarce zwykłe pobranie. */
export function saveBackupBlob(blob: Blob, filename: string): Promise<SaveOutcome> {
  if (!isNativeShell()) return downloadBlob(blob, filename);
  return import("@/lib/native/backupFolder").then((m) => m.saveBlobAs(blob, filename)).catch(() => "failed" as const);
}

/** Pobranie tekstu jako pliku. Tu, nie w `backup/download`, żeby drobne pobrania (kalendarz, Grafik, sync z pliku) nie wciągały eksportu do startu. */
export function download(content: string, filename: string, type: string): void {
  void downloadBlob(new Blob([content], { type }), filename);
}
