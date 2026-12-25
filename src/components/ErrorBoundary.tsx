import { cardVariant } from "@/components/ui/card";
import { AI_CACHE_PREFIX } from "@/lib/ai/modelEvents";
import { IDB_RESET } from "@/lib/storage/names";
import { cn } from "@/lib/utils";
import { isChunkError } from "@/lib/chunkError";
import { logDiag } from "@/lib/diagnostics";
import { pluralPl } from "@/lib/plural";
import { Component, useState, type ErrorInfo, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { ChevronDown, Download, FileDown, TriangleAlert, RotateCcw, Trash } from "lucide-react";

interface Props {
  children: ReactNode;
}

interface State {
  error: Error | null;
}

/** Po tylu ms bez odpowiedzi bazy mówimy, że to trwa — kopia dalej się robi. */
const SLOW_BACKUP_MS = 15_000;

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
 * Kopia z ekranu awarii. Zawsze nowy plik: `exportFullBackup` nadpisałby zapamiętany plik kopii, a gdy baza nie działa,
 * dokument bywa pusty i dobra kopia przepadłaby. Moduły ładują się dopiero po naciśnięciu. Zwraca zdanie na ekran.
 */
async function saveCrashBackup(): Promise<{ text: string; ok: boolean }> {
  const [{ buildFullBackupWithReport, describeSkippedAttachments }, { BACKUP_OVERSIZE_NOTE, isBackupOversize }, { downloadBlob }] =
    await Promise.all([import("@/lib/backup/build"), import("@/lib/backup/parse"), import("@/lib/downloadBlob")]);
  const { backup, attachments } = await buildFullBackupWithReport();
  const blob = new Blob([JSON.stringify(backup)], { type: "application/json" });
  downloadBlob(blob, `notki-kopia-awaria-${new Date().toISOString().slice(0, 16).replace(/[T:]/g, "-")}.json`);
  const n = backup.notes.length;
  // `yjsStore.ready()` po 8 s idzie dalej na pustej pamięci, więc „udana” kopia może nie mieć danych.
  if (n === 0 && !hasSiteWork(backup.study)) return { ok: false, text: "W kopii nie ma żadnych notatek ani budów. Jeśli były w aplikacji, baza nie odpowiada: nie usuwaj danych, odśwież stronę i spróbuj ponownie." };
  const extra = [describeSkippedAttachments(attachments), isBackupOversize(blob.size) ? BACKUP_OVERSIZE_NOTE : null].filter(Boolean).join(" ");
  return { ok: !extra, text: `Kopia gotowa, ${n} ${pluralPl(n, ["notatka", "notatki", "notatek"])}. Sprawdź, czy plik się zapisał.${extra ? ` ${extra}` : ""}` };
}

/** Wyjścia z awarii, które nie niszczą danych, a kasowanie dopiero pod „Nic nie pomogło?”. */
function CrashExits({ onClear }: { onClear: () => void }) {
  const [busy, setBusy] = useState<"backup" | "report" | null>(null);
  const [note, setNote] = useState<{ text: string; ok: boolean } | null>(null);
  const [lastResort, setLastResort] = useState(false);

  const backup = async () => {
    setBusy("backup");
    setNote(null);
    const slow = setTimeout(() => setNote({ ok: true, text: "To trwa dłużej niż zwykle. Zostaw ten ekran otwarty." }), SLOW_BACKUP_MS);
    try {
      setNote(await saveCrashBackup());
    } catch (err) {
      logDiag("error", "backup", "kopia z ekranu awarii", err);
      setNote({ ok: false, text: "Nie udało się zrobić kopii. Nie usuwaj danych: odśwież stronę i spróbuj ponownie." });
    } finally {
      clearTimeout(slow);
      setBusy(null);
    }
  };
  const report = async () => {
    setBusy("report");
    setNote(null);
    try {
      // `downloadBlob`, nie `downloadDiagReport`: w aplikacji na Androida zwykły link niczego nie pobiera.
      const [{ collectDiagReport }, { downloadBlob }] = await Promise.all([import("@/lib/diagnosticsReport"), import("@/lib/downloadBlob")]);
      downloadBlob(new Blob([await collectDiagReport()], { type: "text/plain;charset=utf-8" }), `notatnik-diagnostyka-${new Date().toISOString().slice(0, 10)}.txt`);
      setNote({ ok: true, text: "Raport gotowy. Nie ma w nim treści notatek." });
    } catch (err) {
      logDiag("error", "diagnostics", "raport z ekranu awarii", err);
      setNote({ ok: false, text: "Nie udało się przygotować raportu. Odśwież stronę i spróbuj ponownie." });
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <Button onClick={() => void backup()} disabled={busy !== null} variant="outline" className="gap-2 coarse:h-11">
        <Download className="size-4" aria-hidden /> {busy === "backup" ? "Robię kopię…" : "Pobierz kopię"}
      </Button>
      <Button onClick={() => void report()} disabled={busy !== null} variant="outline" className="gap-2 coarse:h-11">
        <FileDown className="size-4" aria-hidden /> {busy === "report" ? "Przygotowuję raport…" : "Pobierz raport"}
      </Button>
      <p role="status" className={cn("text-sm empty:hidden", note && !note.ok ? "text-destructive-ink" : "text-muted-foreground")}>{note?.text}</p>
      <Button onClick={() => setLastResort((v) => !v)} aria-expanded={lastResort} variant="ghost" size="sm" className="gap-2 text-muted-foreground coarse:h-11">
        Nic nie pomogło? <ChevronDown className={cn("size-3.5", lastResort && "rotate-180")} aria-hidden />
      </Button>
      {lastResort && (
        <div className="space-y-2 rounded-field border border-destructive/40 p-3 text-left">
          <p className="text-sm">To usunie z tego urządzenia wszystkie notatki, budowy, zdjęcia i ustawienia. Najpierw pobierz kopię i sprawdź, czy plik się zapisał.</p>
          <Button onClick={onClear} disabled={busy !== null} variant="destructive" size="sm" className="w-full gap-2 coarse:h-11">
            <Trash className="size-3.5" aria-hidden /> Usuń dane z tego urządzenia
          </Button>
        </div>
      )}
    </>
  );
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("ErrorBoundary caught:", error, info);
    logDiag("error", "app", info.componentStack?.split("\n")[1]?.trim() ?? "", error);
  }

  private handleReset = () => {
    this.setState({ error: null });
  };

  private handleReload = () => {
    window.location.reload();
  };

  private handleClearAndReload = () => {
    if (!confirm("Usunąć z tego urządzenia wszystkie notatki, budowy, zdjęcia i ustawienia? Bez pobranej kopii nie da się ich odzyskać.")) return;
    try {
      Object.keys(localStorage)
        .filter((k) => k.startsWith("kaczy") || k.startsWith("dash-notes"))
        .forEach((k) => localStorage.removeItem(k));
    } catch {
      /* ignore */
    }
    // Notes themselves live in IndexedDB (Yjs doc, image bytes, idb-keyval's "keyval-store" for older data), not
    // localStorage — a corrupted IndexedDB state is the most likely real crash cause, so the "nuclear reset" has to
    // actually remove those databases or it fixes nothing. Names come from `names.ts`, not from the modules that
    // own them, so this file does not open a DB by importing its store.
    const deleteDb = (name: string) =>
      new Promise<void>((resolve) => {
        const req = indexedDB.deleteDatabase(name);
        req.onsuccess = () => resolve();
        req.onerror = () => resolve();
        req.onblocked = () => resolve();
      });
    Promise.all([...IDB_RESET.map(deleteDb),
      // Faza 9: model (~150 MB) w Cache Storage.
      typeof caches === "undefined" ? Promise.resolve() : caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith(AI_CACHE_PREFIX)).map((k) => caches.delete(k)))).then(() => undefined)])
      .catch(() => { /* ignore */ })
      .finally(() => window.location.reload());
  };

  render() {
    if (!this.state.error) return this.props.children;
    // Ponowienie nic nie da (React pamięta nieudane `lazy`), a kasowanie danych byłoby tu czystą stratą.
    const chunk = isChunkError(this.state.error.message);

    return (
      <div className="min-h-screen flex items-center justify-center p-6 bg-background">
        <div className={cn(cardVariant("raised"), "max-w-md w-full p-6 text-center space-y-4")}>
          <div className="mx-auto size-14 rounded-full bg-destructive/10 flex items-center justify-center">
            <TriangleAlert className="size-7 text-destructive-ink" />
          </div>
          <div className="space-y-1">
            <h1 className="text-xl font-display font-bold">{chunk ? "Nie wczytała się część aplikacji" : "Coś poszło nie tak"}</h1>
            <p className="text-sm text-muted-foreground">
              {chunk
                ? "Sprawdź internet i odśwież stronę. Zapisane notatki są bezpieczne."
                : "Aplikacja napotkała nieoczekiwany błąd. Spróbuj ponownie lub odśwież stronę."}
            </p>
          </div>
          {!chunk && this.state.error.message && (
            <pre className="text-left text-xs bg-muted/50 rounded-control p-2 overflow-auto max-h-32 text-muted-foreground">
              {this.state.error.message}
            </pre>
          )}
          <div className="flex flex-col gap-2">
            {!chunk && (
              <Button onClick={this.handleReset} className="gap-2">
                <RotateCcw className="size-4" /> Spróbuj ponownie
              </Button>
            )}
            <Button onClick={this.handleReload} variant={chunk ? "default" : "outline"} className="gap-2">
              <RotateCcw className="size-4" /> Odśwież stronę
            </Button>
            {!chunk && <CrashExits onClear={this.handleClearAndReload} />}
          </div>
        </div>
      </div>
    );
  }
}
