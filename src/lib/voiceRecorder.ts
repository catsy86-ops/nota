/**
 * Notatka głosowa: nagranie z mikrofonu jako plik do załączenia. Moduł ładowany leniwie
 * (dopiero po „Nagraj”), żeby nie obciążać startu aplikacji.
 *
 * Nagranie trwa najwyżej 3 min. Przy 32 kb/s to ok. 0,7 MB, więc mieści się w limicie
 * synchronizacji załączników (`ATTACHMENT_SYNC_MAX_BYTES`, 2 MB) i trafia na inne urządzenia.
 */
import { holdAutoUpdate } from "@/lib/autoUpdate";
import { logDiag } from "@/lib/diagnostics";
import { openFragmentWriter } from "@/lib/voiceFragments";

const VOICE_MAX_MS = 3 * 60 * 1000;
const BITRATE = 32_000;

/** Formaty w kolejności: Opus w WebM (Chrome/Android), AAC w MP4 (Safari/iPhone). */
const CANDIDATES = ["audio/webm;codecs=opus", "audio/mp4", "audio/webm"];

/** Pierwszy obsługiwany format; `""` = przeglądarka wybierze sama. */
export function pickAudioType(isSupported: (type: string) => boolean): string {
  return CANDIDATES.find((t) => isSupported(t)) ?? "";
}

/** „Nagranie 2026-10-18 14-52.webm” — data i godzina w nazwie, bez dwukropków (Windows). */
export function voiceFileName(at: Date, type: string): string {
  const p = (n: number) => String(n).padStart(2, "0");
  const ext = type.startsWith("audio/mp4") ? "m4a" : type.startsWith("audio/ogg") ? "ogg" : "webm";
  return `Nagranie ${at.getFullYear()}-${p(at.getMonth() + 1)}-${p(at.getDate())} ${p(at.getHours())}-${p(at.getMinutes())}.${ext}`;
}

export interface VoiceSession {
  /** Kończy nagranie; plik przychodzi w `onDone`. */
  stop: () => void;
}

/**
 * Zaczyna nagrywanie. `onDone(file)` dostaje plik po zatrzymaniu (ręcznie albo po 3 min),
 * `null`, gdy nic się nie nagrało. Mikrofon jest zwalniany po zakończeniu.
 * Rzuca, gdy brak zgody na mikrofon albo mikrofonu (`NotAllowedError`, `NotFoundError`).
 *
 * Co sekundę fragment trafia też na dysk (`voiceFragments.ts`) i znika po `onDone`. Gdy `onDone` zwróci obietnicę,
 * fragmenty czekają na jej koniec, a po odrzuceniu zostają do odzyskania przy następnym starcie.
 * `kept()` mówi, czy na dysku jest całe nagranie (przy pełnej pamięci fragmenty też się nie zapisują).
 */
export async function startVoiceRecording(onDone: (file: File | null, kept: () => Promise<boolean>) => unknown): Promise<VoiceSession> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
  const type = pickAudioType((t) => MediaRecorder.isTypeSupported(t));
  const recorder = new MediaRecorder(stream, { ...(type ? { mimeType: type } : {}), audioBitsPerSecond: BITRATE });
  const chunks: Blob[] = [];
  const startedAt = new Date();
  const fragments = openFragmentWriter(startedAt);
  recorder.ondataavailable = (e) => {
    if (e.data.size === 0) return;
    chunks.push(e.data);
    fragments.push(e.data, recorder.mimeType || type);
  };
  recorder.onstop = () => {
    clearTimeout(limit);
    release();
    stream.getTracks().forEach((t) => t.stop());
    const mime = (recorder.mimeType || type || "audio/webm").split(";")[0];
    const blob = new Blob(chunks, { type: mime });
    const file = blob.size > 0 ? new File([blob], voiceFileName(startedAt, mime), { type: mime }) : null;
    void new Promise((resolve) => resolve(onDone(file, fragments.kept))).then(fragments.discard, (err) => {
      logDiag("error", "voice", "nagranie nieprzyjęte — fragmenty zostają do odzyskania", err);
      fragments.release();
    });
  };
  try {
    recorder.start(1000);
  } catch (err) {
    fragments.release();
    stream.getTracks().forEach((t) => t.stop());
    throw err;
  }
  // Fragmenty na dysku to ratunek po ubiciu aplikacji; nowa wersja i tak nie może przerwać nagrania przeładowaniem.
  const release = holdAutoUpdate(VOICE_MAX_MS + 10_000);
  const limit = setTimeout(() => { if (recorder.state !== "inactive") recorder.stop(); }, VOICE_MAX_MS);
  return { stop: () => { if (recorder.state !== "inactive") recorder.stop(); } };
}

/** Komunikat dla użytkownika po nieudanym starcie nagrywania. */
export function voiceErrorMessage(err: unknown): string {
  const name = (err as { name?: string } | null)?.name;
  if (name === "NotAllowedError") return "Brak zgody na mikrofon — włącz ją w ustawieniach telefonu albo przeglądarki";
  if (name === "NotFoundError") return "Nie znaleziono mikrofonu";
  return "Nie udało się zacząć nagrywania";
}
