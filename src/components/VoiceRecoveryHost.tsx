import { Suspense, useState } from "react";
import { lazyOptional } from "@/lib/lazyOptional";
import { voicePending } from "@/lib/voicePendingMark";

const VoiceRecovery = lazyOptional(() => import("./VoiceRecovery").then((m) => ({ default: m.VoiceRecovery })));

/** Odzyskiwanie przerwanego nagrania: przy starcie tylko znacznik, reszta ładuje się, gdy na dysku są fragmenty. */
export function VoiceRecoveryHost({ onOpenNote }: { onOpenNote: (id: string) => void }) {
  const [pending] = useState(voicePending);
  if (!pending) return null;
  return <Suspense fallback={null}><VoiceRecovery onOpenNote={onOpenNote} /></Suspense>;
}
