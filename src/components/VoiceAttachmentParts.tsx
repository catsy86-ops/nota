import { useEffect, useRef, useState } from "react";
import { Captions, Square } from "lucide-react";
import { toast } from "sonner";
import { readAttachment, type Attachment } from "@/lib/attachments";
import { startVoiceRecording, voiceErrorMessage, type VoiceSession } from "@/lib/voiceRecorder";
import { liveTextWanted, setLiveTextWanted, startTranscript, transcriptMode } from "@/lib/liveTranscript";
import { useLatestRef } from "@/hooks/useLatestRef";

/**
 * Części notatki głosowej ładowane leniwie (poza główną paczką): odtwarzacz nagrania
 * na liście załączników i pasek trwającego nagrywania w panelu.
 */

/** Odtwarzacz nagrania; adres `blob:` zwalniany przy odmontowaniu. `load` czytane tylko przy zmianie `id`. */
export function BlobAudio({ id, load, name }: { id: string; load: () => Promise<Blob | null>; name: string }) {
  const [url, setUrl] = useState<string | null>(null);
  const loadRef = useLatestRef(load);
  useEffect(() => {
    let alive = true;
    let made: string | null = null;
    void loadRef.current().then((blob) => {
      if (!alive || !blob) return;
      made = URL.createObjectURL(blob);
      setUrl(made);
    }).catch(() => {});
    return () => { alive = false; if (made) URL.revokeObjectURL(made); };
  }, [id, loadRef]);
  if (!url) return null;
  return <audio controls preload="metadata" src={url} className="mt-1.5 h-9 w-full" data-testid="attachment-audio" aria-label={`Odtwórz ${name}`} />;
}

/** Odtwarzacz załącznika: bajty z magazynu plików. */
export function AudioPreview({ attachment }: { attachment: Attachment }) {
  const load = async () => {
    const bytes = await readAttachment(attachment.hash);
    return bytes ? new Blob([bytes], { type: attachment.type || "audio/webm" }) : null;
  };
  return <BlobAudio id={attachment.hash} load={load} name={attachment.name} />;
}

const clock = (ms: number) => `${Math.floor(ms / 60000)}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, "0")}`;

/**
 * H6.2 Tekst na żywo obok nagrania (`liveTranscript.ts`): przełącznik pamiętany na urządzeniu,
 * domyślnie wyłączony. Błąd rozpoznawania wyłącza go i mówi o tym; nagranie trwa dalej.
 */
function useLiveText(onTranscript: ((text: string) => void) | undefined) {
  const available = !!onTranscript && transcriptMode() !== null;
  const [on, setOn] = useState(() => available && liveTextWanted());
  const cbRef = useLatestRef(onTranscript);
  useEffect(() => {
    if (!on) return;
    const t = startTranscript((text) => cbRef.current?.(text), () => {
      setOn(false);
      setLiveTextWanted(false);
      toast.error("Tekst na żywo nie działa razem z nagraniem na tym urządzeniu", { description: "Nagranie trwa dalej. Tekst podyktujesz po nagraniu." });
    });
    if (!t) { setOn(false); return; }
    return () => t.stop();
  }, [on, cbRef]);
  const toggle = () => { setLiveTextWanted(!on); setOn(!on); };
  return { available, on, toggle };
}

/** Pasek trwającego nagrywania: czas od startu z limitem 3 min i „Zatrzymaj”. */
function RecordingBar({ since, onStop, onTranscript }: { since: number; onStop: () => void; onTranscript?: (text: string) => void }) {
  const live = useLiveText(onTranscript);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(id);
  }, []);
  return (
    <div role="status" data-testid="voice-recording" className="flex items-center gap-2 rounded-field border border-destructive/40 px-2.5 py-1.5 text-xs">
      <span className="size-2 shrink-0 animate-pulse rounded-full bg-destructive" aria-hidden />
      <span className="flex-1 font-mono tabular-nums">Nagrywanie {clock(Math.max(0, now - since))} / 3:00</span>
      {live.available && (
        <button type="button" onClick={live.toggle} aria-pressed={live.on} data-testid="voice-live-text"
          title="Rozpoznaje mowę podczas nagrania i dopisuje tekst do wpisu"
          className={`pressable inline-flex items-center gap-1 rounded-control px-2 py-1 coarse:min-h-11 ${live.on ? "bg-primary/10 font-medium text-primary-ink" : "text-muted-foreground hover:bg-muted"}`}>
          <Captions className="size-3.5" aria-hidden />Tekst na żywo
        </button>
      )}
      <button type="button" onClick={onStop} className="pressable inline-flex items-center gap-1 rounded-control px-2 py-1 font-medium text-destructive-ink hover:bg-destructive/10 coarse:min-h-11">
        <Square className="size-3.5 fill-current" aria-hidden /> Zatrzymaj
      </button>
    </div>
  );
}

/**
 * Nagrywanie od zamontowania do „Zatrzymaj”, limitu 3 min albo odmontowania (np. zamknięcie edytora).
 * Nagrany plik idzie do `onFile`; po zakończeniu albo błędzie zawsze `onClose`. Obietnica z `onFile` = zapis pliku:
 * do jej końca fragmenty nagrania zostają na dysku.
 */
export function VoiceRecorder({ onFile, onClose, onTranscript }: { onFile: (file: File, kept: () => Promise<boolean>) => void | Promise<unknown>; onClose: () => void; onTranscript?: (text: string) => void }) {
  const [since, setSince] = useState<number | null>(null);
  const sessionRef = useRef<VoiceSession | null>(null);
  const cbRef = useLatestRef({ onFile, onClose });
  useEffect(() => {
    let cancelled = false;
    startVoiceRecording((file, kept) => {
      sessionRef.current = null;
      // Anulowana pusta sesja (podwójny efekt w trybie deweloperskim) — bez komunikatu i bez zamykania.
      if (cancelled && !file) return;
      const saved = file ? cbRef.current.onFile(file, kept) : undefined;
      if (!file) toast.error("Nic się nie nagrało — sprawdź mikrofon");
      cbRef.current.onClose();
      return saved;
    })
      .then((session) => {
        if (cancelled) { session.stop(); return; }
        sessionRef.current = session;
        setSince(Date.now());
      })
      .catch((err) => { toast.error(voiceErrorMessage(err)); cbRef.current.onClose(); });
    return () => { cancelled = true; sessionRef.current?.stop(); };
  }, [cbRef]);
  if (since === null) return null;
  return <RecordingBar since={since} onStop={() => sessionRef.current?.stop()} onTranscript={onTranscript} />;
}
