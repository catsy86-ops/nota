import { dayKey } from "@/lib/dayKey";
import { pluralPl } from "@/lib/plural";

/** Kto używa samej Pracy, nie ma notatek, a kopia jest dobra: wystarczy wpis albo karta budowy. */
function hasSiteWork(study: string | undefined): boolean {
  try {
    const d = JSON.parse(study ?? "{}") as { journal?: unknown[]; sites?: object };
    return (d.journal?.length ?? 0) > 0 || Object.keys(d.sites ?? {}).length > 0;
  } catch {
    return false;
  }
}

/**
 * Kopia ratunkowa: ekran awarii i baner „Zmiany się nie zapisują”. Zawsze nowy plik: `exportFullBackup` nadpisałby zapamiętany plik kopii, a gdy baza nie działa,
 * dokument bywa pusty i dobra kopia przepadłaby. Moduły ładują się dopiero po naciśnięciu. Zwraca zdanie na ekran.
 */
export async function saveEmergencyBackup(): Promise<{ text: string; ok: boolean }> {
  const [{ buildFullBackupWithReport, describeSkippedAttachments }, { BACKUP_OVERSIZE_NOTE, isBackupOversize }, { saveBackupBlob }] =
    await Promise.all([import("@/lib/backup/build"), import("@/lib/backup/parse"), import("@/lib/downloadBlob")]);
  const { backup, attachments } = await buildFullBackupWithReport();
  const blob = new Blob([JSON.stringify(backup)], { type: "application/json" });
  // Dzień i godzina lokalne (`toTimeString`), nie UTC.
  const now = new Date();
  const outcome = await saveBackupBlob(blob, `notki-kopia-awaria-${dayKey(now)}-${now.toTimeString().slice(0, 5).replace(":", "-")}.json`);
  if (outcome === "failed") return { ok: false, text: "Plik kopii się nie zapisał. Spróbuj jeszcze raz." };
  if (outcome === "cancelled") return { ok: false, text: "Kopia nie jest zapisana. Spróbuj jeszcze raz i wybierz folder." };
  const n = backup.notes.length;
  // `yjsStore.ready()` po 8 s idzie dalej na pustej pamięci, więc „udana” kopia może nie mieć danych.
  if (n === 0 && !hasSiteWork(backup.study)) return { ok: false, text: "W kopii nie ma żadnych notatek ani budów. Jeśli były w aplikacji, baza nie odpowiada: nie usuwaj danych, odśwież stronę i spróbuj ponownie." };
  const extra = [describeSkippedAttachments(attachments), isBackupOversize(blob.size) ? BACKUP_OVERSIZE_NOTE : null].filter(Boolean).join(" ");
  return { ok: !extra, text: `Kopia gotowa, ${n} ${pluralPl(n, ["notatka", "notatki", "notatek"])}. Sprawdź, czy plik się zapisał.${extra ? ` ${extra}` : ""}` };
}
