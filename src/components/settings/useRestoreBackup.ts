import { useState } from "react";
import { toast } from "sonner";
import { buildFullBackup } from "@/lib/backup/build";
import { restoreFullBackup, RestoreCheckError, type RestoreOptions } from "@/lib/backup/merge";
import { download, pickFullBackup } from "@/lib/backup/download";
import { dayKey } from "@/lib/dayKey";
import { inSyncGroup, saveCurrentLocally } from "@/lib/docReplace";
import { pluralPl } from "@/lib/plural";
import { viewLabel } from "@/lib/viewMeta";
import { PRACA } from "@/lib/storage/names";
import type { FullBackup } from "@/lib/noteSchema";

export type RestoreSectionKey = Exclude<keyof RestoreOptions, "skip">;

/** Domyślnie przywracane są wszystkie sekcje obecne w pliku. */
export const ALL_SECTIONS: Record<RestoreSectionKey, boolean> = { versions: true, settings: true, achievements: true, shifts: true, study: true };

/** Sekcje kopii poza notatkami: etykieta i czy plik je w ogóle ma. */
export function restoreSections(backup: FullBackup): { key: RestoreSectionKey; label: string; present: boolean }[] {
  return [
    { key: "versions", label: `Historia wersji (${backup.versions?.length ?? 0})`, present: backup.versions !== undefined },
    { key: "settings", label: "Ustawienia (wygląd, styl, efekty, potwierdzenia)", present: backup.settings !== undefined },
    { key: "achievements", label: "Odznaki i passa", present: backup.achievements !== undefined },
    { key: "shifts", label: viewLabel("shifts"), present: backup.shifts !== undefined },
    { key: "study", label: "Praca i dziennik z budowy", present: backup.study !== undefined || backup.settings?.[PRACA.store] !== undefined },
  ];
}

/**
 * Komunikat po przywróceniu. Błąd sekcji to nie „Przywrócono”: ostrzeżenie zamiast sukcesu (W8). Przy pominiętych
 * danych dłuższy czas przed odświeżeniem, żeby dało się przeczytać opis.
 */
/**
 * B2.6 planu końcowego: pliki, których nie było w samej kopii (raport `skipped` zapisany przy jej tworzeniu) — zdjęcia
 * i dokumenty ponad budżet, brakujące na urządzeniu, nagrania, obrazy planów, pliki skarbca. `0`, gdy wszystko weszło.
 */
export function skippedInBackup(s: { tooLarge?: number; missing?: number; journalPhotos?: number; siteDocs?: number; recordings?: number; plans?: number; vaultFiles?: number; signatures?: number } | undefined): number {
  if (!s) return 0;
  const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);
  // `tooLarge` i `missing` to przyczyny tych samych plików co kategorie — liczymy kategorie, a bez nich przyczyny.
  const byKind = n(s.journalPhotos) + n(s.siteDocs) + n(s.recordings) + n(s.plans) + n(s.vaultFiles) + n(s.signatures);
  return byKind || n(s.tooLarge) + n(s.missing);
}

export function restoreSummary(noteCount: number, res: { studyDropped: number; schedulesSkipped: number; failed: string[]; withheld?: number }, skippedFiles = 0): {
  level: "success" | "warning"; title: string; description?: string; reloadMs: number;
} {
  const notes: string[] = [];
  if (res.studyDropped > 0) notes.push(`Pominięto ${res.studyDropped} ${pluralPl(res.studyDropped, ["wpis Nauki", "wpisy Nauki", "wpisów Nauki"])} o nieznanym kształcie`);
  if (res.schedulesSkipped > 0) notes.push(`Nie przywrócono ${res.schedulesSkipped} ${pluralPl(res.schedulesSkipped, ["grafiku", "grafików", "grafików"])} (limit albo zły plik)`);
  if (res.failed.length > 0) notes.push(`Nie udało się przywrócić: ${res.failed.join(", ")}`);
  if (skippedFiles > 0) notes.push(`W kopii brakowało ${skippedFiles} ${pluralPl(skippedFiles, ["pliku", "plików", "plików"])} (zdjęcia, dokumenty lub podpisy ponad limit kopii albo nieobecne przy jej tworzeniu) — zostają tam, gdzie były`);
  const failed = res.failed.length > 0;
  return {
    level: failed ? "warning" : "success",
    title: `${failed ? "Przywrócono kopię z błędami" : "Przywrócono kopię"} — ${noteCount} ${pluralPl(noteCount, ["notatka", "notatki", "notatek"])}, odświeżam stronę…`,
    description: notes.length ? `${notes.join(". ")} — ślad jest w diagnostyce.` : undefined,
    reloadMs: notes.length ? 6000 : 1200,
  };
}

/**
 * Przywracanie pełnej kopii (DA-2): wybór pliku, sekcje, potwierdzenia i postęp. Kolejność kroków:
 * 1. sparowane urządzenia — osobne potwierdzenie (D-A1), zanim cokolwiek się zmieni;
 * 2. kopia tego, co jest teraz — raz na plik: OPFS sprawdzony po zapisie, do tego pobrany plik; bez OPFS pytanie,
 *    czy plik się zapisał (P5 audytu 2, Z-18.3);
 * 3. `restoreFullBackup` z postępem i „Przerwij” (Z-16.2); uszkodzone części → pytanie „bez nich” (Z-18.1).
 */
export function useRestoreBackup(reload: () => void = () => window.location.reload()) {
  const [backup, setBackup] = useState<FullBackup | null>(null);
  const [opts, setOpts] = useState<RestoreOptions>(ALL_SECTIONS);
  const [busy, setBusy] = useState(false);
  const [broken, setBroken] = useState<string[] | null>(null);
  const [savedCurrent, setSavedCurrent] = useState(false);
  const [askSaved, setAskSaved] = useState<string[] | null>(null);
  const [syncAsk, setSyncAsk] = useState<string[] | null>(null);
  const [syncOk, setSyncOk] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [abort, setAbort] = useState<AbortController | null>(null);

  /** `password` — tylko dla kopii zaszyfrowanej hasłem (Fala 2.6); jawna go nie potrzebuje. */
  async function pick(password?: string) {
    try {
      setBackup(await pickFullBackup(password || undefined));
      setOpts(ALL_SECTIONS);
      setSavedCurrent(false);
      setSyncOk(false);
      setBroken(null);
    } catch (err) {
      if (err instanceof Error && err.message !== "Nie wybrano pliku") {
        toast.error("Nie udało się wczytać kopii: " + err.message);
      }
    }
  }

  async function restore(skip: string[] = [], { fileConfirmed = false, syncConfirmed = syncOk } = {}) {
    if (!backup) return;
    setBroken(null);
    if (!syncConfirmed && inSyncGroup()) { setSyncAsk(skip); return; }
    setBusy(true);
    try {
      if (!savedCurrent && !fileConfirmed) {
        let local = false;
        try { await saveCurrentLocally(); local = true; } catch { /* bez OPFS albo błąd zapisu — plik i pytanie */ }
        try {
          const current = await buildFullBackup();
          download(JSON.stringify(current), `notki-przed-przywroceniem-${dayKey()}.json`, "application/json");
        } catch (err) {
          if (!local) {
            setBusy(false);
            toast.error("Kopia sprzed przywrócenia się nie zapisała, więc przywracanie wstrzymane" + (err instanceof Error ? ": " + err.message : ""));
            return;
          }
        }
        if (!local) { setBusy(false); setAskSaved(skip); return; }
        setSavedCurrent(true);
      }
      if (fileConfirmed) setSavedCurrent(true);
      const ctrl = new AbortController();
      setAbort(ctrl);
      const res = await restoreFullBackup(backup, { ...opts, skip }, {
        signal: ctrl.signal,
        onProgress: (done, total) => setProgress({ done, total }),
      });
      const s = restoreSummary(backup.notes.length - (res.withheld ?? 0), res, skippedInBackup(backup.skipped));
      toast[s.level](s.title, s.description ? { description: s.description, duration: 8000 } : undefined);
      setTimeout(reload, s.reloadMs);
    } catch (err) {
      setBusy(false);
      setProgress(null);
      setAbort(null);
      if (err instanceof DOMException && err.name === "AbortError") {
        toast.info("Przerwano. Twoje notatki są takie jak przed przywracaniem, a nowe z kopii, które zdążyły wejść, zostają.");
        setBackup(null);
        return;
      }
      // Nic jeszcze nie zapisano — pytamy, czy przywrócić bez uszkodzonych części.
      if (err instanceof RestoreCheckError) { setBroken(err.sections); return; }
      toast.error("Nie udało się przywrócić kopii" + (err instanceof Error ? ": " + err.message : ""));
    }
  }

  return {
    backup, opts, busy, broken, askSaved, syncAsk, progress, abort,
    pick,
    restore: () => restore(),
    setSection: (key: RestoreSectionKey, on: boolean) => setOpts((o) => ({ ...o, [key]: on })),
    /** Zamknięcie okna kopii — nie w trakcie przywracania. */
    dismiss: () => { if (!busy) setBackup(null); },
    confirmSync: () => { const skip = syncAsk ?? []; setSyncAsk(null); setSyncOk(true); void restore(skip, { syncConfirmed: true }); },
    dismissSync: () => setSyncAsk(null),
    confirmSaved: () => { const skip = askSaved ?? []; setAskSaved(null); void restore(skip, { fileConfirmed: true, syncConfirmed: true }); },
    dismissSaved: () => setAskSaved(null),
    restoreWithoutBroken: () => void restore(broken ?? [], { fileConfirmed: savedCurrent }),
    dismissBroken: () => setBroken(null),
  };
}
