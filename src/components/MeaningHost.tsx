import { useEffect, useMemo, useState } from "react";
import { useFeatureFlags } from "@/lib/featureFlags";
import { useNotesContext } from "@/hooks/NotesProvider";
import { AI_MODEL_EVENT } from "@/lib/ai/modelEvents";
import { setMeaningRanker } from "@/lib/searchNotes";

type MeaningModule = typeof import("@/lib/ai/meaningIndex");

/**
 * Faza 9: uruchamia silnik znaczeniowy przy włączonej fladze `meaningSearch` i pobranym modelu. Moduł AI
 * (i Worker z ONNX Runtime) ładuje się leniwie, więc paczka startowa nie rośnie (zasada przekrojowa 1).
 */
export function MeaningHost() {
  const on = useFeatureFlags().meaningSearch;
  const { notes, archivedNotes } = useNotesContext();
  const [mod, setMod] = useState<MeaningModule | null>(null);
  const all = useMemo(() => [...notes, ...archivedNotes], [notes, archivedNotes]);

  useEffect(() => {
    if (!on) {
      // Wyłączona funkcja nie zostawia osadzeń (da się je częściowo odwrócić do tekstu — też notatek, które później
      // stały się prywatne). Model zostaje; usuwa go przycisk w Ustawieniach.
      void import("@/lib/ai/modelCache").then(async (m) => { if (await m.hasEmbeddings()) await m.deleteEmbeddings(); }).catch(() => undefined);
      return;
    }
    let cancelled = false;
    let started: MeaningModule | null = null;
    async function check() {
      const { isModelReady } = await import("@/lib/ai/modelCache");
      const ready = await isModelReady();
      if (cancelled) return;
      if (!ready) { started?.stopMeaning(); setMod(null); return; }
      const m = await import("@/lib/ai/meaningIndex");
      if (cancelled) return;
      started = m;
      setMeaningRanker({ lookup: m.lookupMeaning, subscribe: m.subscribeMeaningQueries });
      setMod(m);
      await m.startMeaning().catch(() => undefined);
    }
    void check();
    const onModel = () => void check();
    window.addEventListener(AI_MODEL_EVENT, onModel);
    return () => {
      cancelled = true;
      window.removeEventListener(AI_MODEL_EVENT, onModel);
      setMeaningRanker(null);
      started?.stopMeaning();
      setMod(null);
    };
  }, [on]);

  useEffect(() => { mod?.syncMeaning(all); }, [mod, all]);
  return null;
}
