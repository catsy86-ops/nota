import { useEffect, useState, type ComponentProps } from "react";
import { toast } from "sonner";
import { useLatestRef } from "@/hooks/useLatestRef";
import { loadVoiceParts } from "@/lib/voiceSupport";

type Recorder = typeof import("@/components/VoiceAttachmentParts").VoiceRecorder;

/**
 * Rejestrator doczytywany przy „Nagraj”. Nie `lazyPart`: `React.lazy` zapamiętuje nieudane pobranie do odświeżenia strony,
 * a tu po powrocie zasięgu następne „Nagraj” ma zadziałać, więc błąd zamyka nagrywanie i pozwala spróbować znowu.
 */
export function VoiceRecorderPart(props: ComponentProps<Recorder>) {
  const [part, setPart] = useState<{ Recorder: Recorder } | null>(null);
  const closeRef = useLatestRef(props.onClose);
  useEffect(() => {
    let alive = true;
    loadVoiceParts().then((m) => { if (alive) setPart({ Recorder: m.VoiceRecorder }); }).catch(() => {
      if (!alive) return;
      toast.error("Nagrywanie się nie wczytało", { id: "voice-part-missing", description: "Sprawdź połączenie i naciśnij „Nagraj” jeszcze raz." });
      closeRef.current();
    });
    return () => { alive = false; };
  }, [closeRef]);
  return part && <part.Recorder {...props} />;
}
