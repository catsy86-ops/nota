import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { buttonVariants } from "@/components/ui/button-variants";
import { Dialog, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ResponsiveDialogContent } from "@/components/ui/responsive-dialog";
import { BlobAudio } from "@/components/VoiceAttachmentParts";
import { useNotesContext } from "@/hooks/NotesProvider";
import { dateTimePl } from "@/lib/dateFormat";
import { logDiag } from "@/lib/diagnostics";
import { pluralPl } from "@/lib/plural";
import { findAbandonedRecordings, readAbandonedRecording, type AbandonedRecording } from "@/lib/voiceFragments";
import { deleteRecording, keepRecording } from "@/lib/voiceRecovery";

/** Fragmenty należą do nagrania, które (jeszcze) trwa: po tylu ms sprawdzamy znowu. */
const RECHECK_MS = 15_000;
const TOAST_ID = "voice-recovery";

function lengthText(ms: number): string {
  const s = Math.max(1, Math.round(ms / 1000));
  if (s < 60) return `${s} s`;
  return s % 60 === 0 ? `${s / 60} min` : `${Math.floor(s / 60)} min ${s % 60} s`;
}

/**
 * Nagrania przerwane zamknięciem aplikacji: dymek, a po „Pokaż” okno z odsłuchem i wyborem. Bez decyzji nic nie
 * znika — propozycja wraca przy następnym starcie. „Zachowaj” tworzy nową notatkę z nagraniem w załączniku.
 */
export function VoiceRecovery({ onOpenNote }: { onOpenNote: (id: string) => void }) {
  const { addNote, notes } = useNotesContext();
  const [found, setFound] = useState<AbandonedRecording[]>([]);
  const [open, setOpen] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [toDelete, setToDelete] = useState<AbandonedRecording | null>(null);
  const offered = useRef("");

  useEffect(() => {
    let alive = true;
    let timer: number | undefined;
    const check = async () => {
      const { recordings, busy } = await findAbandonedRecordings();
      if (!alive) return;
      setFound(recordings);
      if (busy) timer = window.setTimeout(run, RECHECK_MS);
      // Ponowne sprawdzenie nie pokazuje zamkniętego dymka drugi raz dla tych samych nagrań.
      const ids = recordings.map((r) => r.id).join();
      if (recordings.length === 0 || ids === offered.current) return;
      offered.current = ids;
      const n = recordings.length;
      toast(n === 1 ? "Znaleziono przerwane nagranie" : `Znaleziono ${n} ${pluralPl(n, ["przerwane nagranie", "przerwane nagrania", "przerwanych nagrań"])}`, {
        id: TOAST_ID,
        description: n === 1 ? `${dateTimePl(recordings[0].startedAt)}, ${lengthText(recordings[0].durationMs)}` : "Aplikacja zamknęła się w trakcie nagrywania.",
        duration: Infinity,
        action: { label: "Pokaż", onClick: () => setOpen(true) },
      });
    };
    const run = () => { check().catch((err) => logDiag("warn", "voice", "nie odczytano fragmentów nagrań", err)); };
    run();
    return () => { alive = false; window.clearTimeout(timer); };
  }, []);

  const settled = (id: string) => {
    const left = found.filter((r) => r.id !== id);
    setFound(left);
    if (left.length === 0) { setOpen(false); toast.dismiss(TOAST_ID); }
  };

  async function keep(rec: AbandonedRecording) {
    setBusyId(rec.id);
    try {
      const result = await keepRecording(rec, {
        addNote: (title, recording) => addNote(title, "", undefined, [], null, [], [], undefined, null, [recording]),
        findNote: (hash) => notes.find((n) => n.attachments?.some((a) => a.hash === hash))?.id,
      });
      if (result.status === "kept") {
        const { noteId } = result;
        settled(rec.id);
        toast.success("Nagranie jest w nowej notatce", { action: { label: "Otwórz", onClick: () => onOpenNote(noteId) } });
      } else if (result.status === "gone") {
        settled(rec.id);
        toast.info("Tego nagrania już tu nie ma", { description: "Zostało zachowane albo usunięte w innej karcie." });
      } else if (result.status === "busy") toast.info("Nagraniem zajmuje się inna karta");
      else toast.error("Nie zachowano nagrania", { description: result.message, duration: 9000 });
    } catch (err) {
      logDiag("error", "voice", "nie zachowano nagrania", err);
      toast.error("Nie zachowano nagrania", { description: "Nagranie nadal czeka. Spróbuj jeszcze raz." });
    } finally {
      setBusyId(null);
    }
  }

  async function remove(rec: AbandonedRecording) {
    setBusyId(rec.id);
    try {
      if (await deleteRecording(rec.id)) { settled(rec.id); toast("Usunięto nagranie"); }
      else toast.info("Nagraniem zajmuje się inna karta");
    } catch (err) {
      logDiag("error", "voice", "nie usunięto nagrania", err);
      toast.error("Nie usunięto nagrania", { description: "Spróbuj jeszcze raz." });
    } finally {
      setBusyId(null);
    }
  }

  return (
    <>
      <Dialog open={open && found.length > 0} onOpenChange={setOpen}>
        <ResponsiveDialogContent className="max-w-md" data-testid="voice-recovery">
          <DialogHeader>
            <DialogTitle>Przerwane nagrania</DialogTitle>
            <DialogDescription>Aplikacja zamknęła się w trakcie nagrywania. Zachowane nagranie trafi do nowej notatki.</DialogDescription>
          </DialogHeader>
          <ul className="space-y-3">
            {found.map((rec) => {
              const when = dateTimePl(rec.startedAt);
              return (
                <li key={rec.id} className="space-y-2 rounded-field border border-border px-3 py-2.5">
                  <div className="flex items-baseline justify-between gap-2 text-sm">
                    <span className="font-medium">{when}</span>
                    <span className="shrink-0 font-mono text-xs tabular-nums text-muted-foreground">{lengthText(rec.durationMs)}</span>
                  </div>
                  <BlobAudio id={rec.id} load={() => readAbandonedRecording(rec.id)} name={`nagranie z ${when}`} />
                  <div className="flex justify-end gap-2">
                    <Button type="button" variant="ghost" size="sm" className="coarse:h-11" disabled={busyId !== null}
                      aria-label={`Usuń nagranie z ${when}`} onClick={() => setToDelete(rec)}>Usuń</Button>
                    <Button type="button" size="sm" className="coarse:h-11" disabled={busyId !== null} loading={busyId === rec.id}
                      aria-label={`Zachowaj nagranie z ${when}`} onClick={() => void keep(rec)}>Zachowaj</Button>
                  </div>
                </li>
              );
            })}
          </ul>
        </ResponsiveDialogContent>
      </Dialog>
      <AlertDialog open={toDelete !== null} onOpenChange={(o) => { if (!o) setToDelete(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Usunąć nagranie?</AlertDialogTitle>
            <AlertDialogDescription>Usuniętego nagrania nie da się odzyskać.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Anuluj</AlertDialogCancel>
            <AlertDialogAction className={buttonVariants({ variant: "destructive" })} onClick={() => { if (toDelete) void remove(toDelete); }}>Usuń nagranie</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
