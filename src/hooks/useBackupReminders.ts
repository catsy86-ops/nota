import { useEffect, useState } from "react";
import { toast } from "sonner";
import { whenNotesReady, type Note } from "@/hooks/useNotes";
/** Eksport poza paczką startową (Plan-nowy 1.5) — ładowany dopiero, gdy kopia jest potrzebna. */
const loadExport = async () => {
  const [{ exportFullBackup }, { describeSkippedAttachments }, { BACKUP_OVERSIZE_NOTE }] = await Promise.all([
    import("@/lib/backup/download"), import("@/lib/backup/build"), import("@/lib/backup/parse"),
  ]);
  return { exportFullBackup, describeSkippedAttachments, BACKUP_OVERSIZE_NOTE };
};
import { AUTO_BACKUP_LOCK, withLockIfFree } from "@/lib/tabLock";
import { isBackupDue, markBackup, daysSinceBackup, getLastBackup, oldestCreatedAt, FILE_BACKUP_DAYS } from "@/lib/backupReminder";
import { hasBackupFile, readLastFileWrite } from "@/lib/backupFileHandle";
import { countContent, hasOtherContent, looksLost, oldestWorkAt } from "@/lib/contentCount";
import { yjsStore } from "@/lib/yjsStore";
import { isNativeShell } from "@/lib/native/platform";
import { useLatestRef } from "@/hooks/useLatestRef";
import { DANE } from "@/lib/storage/names";

interface BackupReminderPrefs {
  autoExportDays: number;
  backupReminderDays: number;
}

/** Najstarsza notatka albo wpis z budowy: samej Pracy też należy się przypomnienie o kopii. */
function oldestContentAt(notes: Note[], archivedNotes: Note[]): number | null {
  const all = [oldestCreatedAt(notes, archivedNotes), oldestWorkAt(yjsStore.doc)].filter((x) => x !== null);
  return all.length > 0 ? Math.min(...all) : null;
}

/** Zapis bez pytania nie może zastąpić dobrego pliku pustym stanem ani stanem po utracie danych. */
function autoWriteState(): "ok" | "empty" | "lost" | "unloaded" {
  // Milcząca baza: dokument nie ma danych z dysku, więc nie mówi nic o tym, co użytkownik ma.
  if (!yjsStore.loadedFromDisk()) return "unloaded";
  const now = countContent(yjsStore.doc);
  const before = readLastFileWrite()?.items;
  if (before && looksLost(before, now)) return "lost";
  // Sam Grafik czy trening to też dane. Gdy poprzedni zapis miał policzoną treść, o utracie rozstrzyga `looksLost` wyżej.
  return now.total === 0 && !before && !hasOtherContent(yjsStore.doc) ? "empty" : "ok";
}

/** Auto-backup download + "time to back up" nudge, each firing at most once per session. */
export function useBackupReminders(prefs: BackupReminderPrefs, notes: Note[], archivedNotes: Note[]) {
  // Auto-backup. QL-2: z wybranym plikiem (File System Access) zapis bez pytania raz dziennie — przy otwarciu i przy
  // schowaniu aplikacji; bez pliku jak dotąd: po interwale `autoExportDays` prośba o jedno kliknięcie „Pobierz”.
  // `autoExportDays === 0` wyłącza oba.
  const latest = useLatestRef({ prefs, notes, archivedNotes });
  useEffect(() => {
    if (prefs.autoExportDays === 0) return;
    const oldest = () => oldestContentAt(latest.current.notes, latest.current.archivedNotes);
    const due = async () => isBackupDue(prefs.autoExportDays, oldest()) || ((await hasBackupFile()) && isBackupDue(FILE_BACKUP_DAYS, oldest()));
    const t = setTimeout(async () => {
      // Notatki muszą być wczytane — od najstarszej liczy się zaległość pierwszej kopii.
      await whenNotesReady();
      if (sessionStorage.getItem(DANE.autoBackupDone) === "1" || !(await due())) return;
      const last = getLastBackup();
      // Z-7.3: jedna karta naraz; zajęte = inna karta właśnie robi kopię, ta pomija przebieg.
      void withLockIfFree(AUTO_BACKUP_LOCK, async () => {
        // Po wejściu w blokadę sprawdzamy od nowa: inna karta mogła przed chwilą zapisać kopię.
        if (!(await due())) return;
        const state = autoWriteState();
        // Bez znacznika sesji: skoro kopii nie będzie, zwykłe przypomnienie ma prawo się pokazać.
        if (state === "empty" || state === "unloaded") return;
        sessionStorage.setItem(DANE.autoBackupDone, "1");
        if (state === "lost" && (await hasBackupFile())) {
          toast.warning("Kopia automatyczna wstrzymana", {
            id: "auto-backup",
            description: "Danych jest dużo mniej niż w ostatnim pliku kopii. Jeśli to Twoje porządki, zapisz mimo to. Jeśli nie, najpierw przywróć kopię.",
            duration: 30000,
            action: {
              label: "Zapisz mimo to",
              onClick: async () => {
                try {
                  const res = await (await loadExport()).exportFullBackup();
                  if (res.cancelled) return;
                  markBackup();
                  toast.success(res.savedToFile ? "Kopia zapisana" : "Kopia pobrana", { description: res.filename });
                } catch {
                  toast.error("Nie udało się zrobić kopii");
                }
              },
            },
          });
          return;
        }
        try {
          // Bez gestu użytkownika działa tylko zapis do wybranego pliku
          // (File System Access). Inaczej nie udajemy pobrania „w tle” —
          // prosimy o jedno kliknięcie, a backup liczy się dopiero wtedy.
          const { exportFullBackup, describeSkippedAttachments, BACKUP_OVERSIZE_NOTE } = await loadExport();
          const { filename, size, savedToFile, attachments, oversize } = await exportFullBackup(undefined, { allowDownload: false });
          const count = latest.current.notes.length + latest.current.archivedNotes.length;
          if (savedToFile) {
            markBackup();
            const kb = Math.max(1, Math.round(size / 1024));
            const skipped = describeSkippedAttachments(attachments);
            // Codzienny zapis do pliku jest cichy — komunikat tylko, gdy kopia pominęła załączniki.
            if (skipped) toast.success("Kopia automatyczna zapisana", { description: `${filename} • ${kb} KB • ${count} notatek — ${skipped}`, duration: 14000 });
            return;
          }
          // Za duża do wczytania: dobry plik z poprzedniego dnia zostaje, a kopii nie zaliczamy.
          if (oversize && (await hasBackupFile())) {
            toast.warning("Kopia automatyczna wstrzymana", { id: "auto-backup", description: `Poprzedni plik kopii zostaje bez zmian. ${BACKUP_OVERSIZE_NOTE}`, duration: 30000 });
            return;
          }
          // Plik wybrany, ale przeglądarka cofnęła zgodę na zapis (wymaga kliknięcia) — prośba jak bez pliku.
          if (!isBackupDue(latest.current.prefs.autoExportDays, oldest())) return;
          const what = count === 0 ? "Pobierz plik z danymi z Pracy." : `Pobierz plik z ${count} ${count === 1 ? "notatką" : "notatkami"}.`;
          toast("Czas na kopię", {
            id: "auto-backup",
            description: last
              ? `Minęło ${latest.current.prefs.autoExportDays} dni od ostatniego. ${what}`
              : `Nie masz jeszcze kopii zapasowej. ${what}`,
            // Nie wisi bez końca nad notatkami — wróci przy następnym otwarciu.
            duration: 20000,
            action: {
              label: "Pobierz",
              onClick: async () => {
                try {
                  const res = await exportFullBackup();
                  if (res.cancelled) return;
                  markBackup();
                  toast.success(res.savedToFile ? "Kopia zapisana" : "Kopia pobrana", { description: res.filename });
                } catch {
                  toast.error("Nie udało się zrobić kopii");
                }
              },
            },
          });
        } catch (err) {
          // Bez importu modułu klucza: ten hook jest w paczce startowej.
          toast.error("Kopia automatyczna nie powiodła się", (err as Error | null)?.message === "backup-key-missing"
            ? { description: "Brakuje klucza szyfrowania. Ustaw hasło kopii od nowa w Ustawieniach → Kopia i dane.", duration: 30000 } : undefined);
        }
      });
    }, 2500);

    // QL-2: schowanie aplikacji (koniec sesji) — cichy zapis do wybranego pliku, gdy od ostatniej kopii minął dzień.
    const onHide = () => {
      // APK: telefon usypia schowaną aplikację w połowie zapisu, więc tam kopia robi się tylko przy otwarciu.
      if (document.visibilityState !== "hidden" || isNativeShell()) return;
      void withLockIfFree(AUTO_BACKUP_LOCK, async () => {
        if (!(await hasBackupFile()) || !isBackupDue(FILE_BACKUP_DAYS, oldest()) || autoWriteState() !== "ok") return;
        try {
          const { exportFullBackup } = await loadExport();
          if ((await exportFullBackup(undefined, { allowDownload: false })).savedToFile) markBackup();
        } catch { /* następna próba przy kolejnym schowaniu albo otwarciu */ }
      });
    };
    document.addEventListener("visibilitychange", onHide);
    return () => { clearTimeout(t); document.removeEventListener("visibilitychange", onHide); };
  }, [prefs.autoExportDays, latest]);

  // Bez notatek lista się nie zmienia po wczytaniu, więc sam wpis z budowy nie uruchomiłby efektu niżej.
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let on = true;
    void whenNotesReady().then(() => { if (on) setReady(true); });
    return () => { on = false; };
  }, []);

  // Backup reminder: nudge if last backup is older than reminderDays
  useEffect(() => {
    // Pusta baza (np. pierwsze uruchomienie) nie ma czego backupować.
    if (!ready || !isBackupDue(prefs.backupReminderDays, oldestContentAt(notes, archivedNotes))) return;
    if (sessionStorage.getItem(DANE.backupNudge) === "1") return;
    // Auto-backup w tej sesji już o to poprosił — drugi toast o tym samym to szum.
    if (sessionStorage.getItem(DANE.autoBackupDone) === "1") return;
    sessionStorage.setItem(DANE.backupNudge, "1");
    const t = setTimeout(() => {
      // Moduł z wyprzedzeniem: „Zrób kopię” ma ruszyć od razu, w geście użytkownika.
      void loadExport();
      const days = daysSinceBackup();
      const desc = days === null
        ? "Nie masz jeszcze żadnej kopii zapasowej."
        : `Ostatnia kopia: ${days === 0 ? "dziś" : `${days} dni temu`}.`;
      toast("💾 Czas na kopię", {
        description: desc,
        duration: 12000,
        action: {
          label: "Zrób kopię",
          onClick: async () => {
            try {
              const { savedToFile, cancelled } = await (await loadExport()).exportFullBackup();
              if (cancelled) return;
              markBackup();
              toast.success(savedToFile ? "Kopia zapisana 💾" : "Kopia pobrana 💾");
            } catch {
              toast.error("Nie udało się zrobić kopii");
            }
          },
        },
      });
    }, 3500);
    return () => clearTimeout(t);
  }, [prefs.backupReminderDays, notes, archivedNotes, ready]);
}
