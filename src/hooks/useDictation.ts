import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { CONSENT_KEY, hasDictationConsent } from "@/lib/dictationConsent";
import { localSpeechReady, setLocalSpeechReady, speechRecognitionCtor as getCtor, type SpeechRecognitionLike } from "@/lib/localSpeech";
import { useLatestRef } from "@/hooks/useLatestRef";

export { hasDictationConsent, withdrawDictationConsent } from "@/lib/dictationConsent";

const ERRORS: Record<string, string> = {
  "not-allowed": "Brak zgody na mikrofon. Zezwól na nią w ustawieniach telefonu albo przeglądarki.",
  "service-not-allowed": "Przeglądarka zablokowała rozpoznawanie mowy.",
  "no-speech": "Nic nie słychać — spróbuj jeszcze raz.",
  "audio-capture": "Nie znaleziono mikrofonu.",
  network: "Rozpoznawanie mowy wymaga połączenia z internetem.",
  "language-not-supported": "Polski nie jest już na urządzeniu — dyktuj z internetem albo pobierz go w Ustawienia → Ogólne.",
};

/** Dymek z „Nagraj zamiast tego”; formularz zdejmuje go przy zamknięciu. */
export const RECORD_INSTEAD_TOAST = "dictation-record-instead";

/**
 * Dyktowanie przez Web Speech API. W Chrome nagranie jest wysyłane do usługi
 * rozpoznawania mowy Google, więc przy pierwszym użyciu pokazujemy to wprost
 * i zapamiętujemy zgodę na tym urządzeniu. H6.1: gdy polski jest potwierdzony na urządzeniu
 * (flaga z Ustawień, `localSpeech.ts`), dyktowanie idzie lokalnie — bez internetu i bez zgody na usługę.
 * `onRecord` (1.6): formularz umie dołączyć nagranie, więc gdy nie ma sieci, komunikat proponuje „Nagraj zamiast tego”.
 */
export function useDictation(onText: (text: string) => void, onRecord?: () => void) {
  const supported = getCtor() !== null;
  const [listening, setListening] = useState(false);
  const recRef = useRef<SpeechRecognitionLike | null>(null);
  const onTextRef = useLatestRef(onText);
  const onRecordRef = useLatestRef(onRecord);
  const recordInstead = useCallback(
    () => (onRecordRef.current ? { id: RECORD_INSTEAD_TOAST, action: { label: "Nagraj zamiast tego", onClick: () => onRecordRef.current?.() }, duration: 12000 } : {}),
    [onRecordRef],
  );

  const stop = useCallback(() => { recRef.current?.stop(); }, []);
  /** Kończy od razu, bez czekania na ostatnie zdanie — gdy usługa nie odpowiada po `stop`. */
  const abort = useCallback(() => {
    const rec = recRef.current;
    if (!rec) return;
    recRef.current = null;
    rec.onresult = null;
    rec.abort();
    setListening(false);
  }, []);

  const begin = useCallback((local: boolean) => {
    const Ctor = getCtor();
    if (!Ctor) return;
    const rec = new Ctor();
    rec.lang = "pl-PL";
    if (local) rec.processLocally = true;
    rec.continuous = true;
    rec.interimResults = false;
    rec.onresult = (e) => {
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) onTextRef.current(r[0].transcript.trim());
      }
    };
    rec.onerror = (e) => {
      // Lokalne rozpoznawanie zawiodło (np. model usunięty) — następne dyktowanie przez usługę przeglądarki.
      if (local && e.error !== "aborted" && e.error !== "no-speech") setLocalSpeechReady(false);
      if (e.error !== "aborted") toast.error(ERRORS[e.error] ?? "Dyktowanie nie powiodło się", e.error === "network" ? recordInstead() : undefined);
    };
    // Stary obiekt może zakończyć się po starcie nowego — wtedy nie wolno zgubić referencji do aktywnego nasłuchu.
    rec.onend = () => { setListening(false); if (recRef.current === rec) recRef.current = null; };
    recRef.current = rec;
    try { rec.start(); setListening(true); } catch { setListening(false); }
  }, [onTextRef, recordInstead]);

  const toggle = useCallback(() => {
    if (recRef.current) { stop(); return; }
    if (localSpeechReady()) { begin(true); return; }
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      toast.error("Bez internetu dyktowanie wymaga pobranego polskiego", {
        description: "Ustawienia → Ogólne → Dyktowanie głosem: „Sprawdź i pobierz polski”, gdy będziesz w sieci.",
        ...recordInstead(),
      });
      return;
    }
    if (!hasDictationConsent()) {
      toast("Dyktowanie używa usługi przeglądarki", {
        description: "W Chrome nagranie głosu jest wysyłane do rozpoznawania mowy Google. Notatki zostają na urządzeniu.",
        duration: 12000,
        action: {
          label: "Rozumiem, dyktuj",
          onClick: () => {
            try { localStorage.setItem(CONSENT_KEY, "1"); } catch { /* ignore */ }
            begin(false);
          },
        },
      });
      return;
    }
    begin(false);
  }, [begin, stop, recordInstead]);

  useEffect(() => () => { recRef.current?.abort(); }, []);

  return { supported, listening, toggle, stop, abort };
}
