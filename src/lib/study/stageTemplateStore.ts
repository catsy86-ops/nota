import { PRACA } from "@/lib/storage/names";
import { createPersistedStore } from "@/lib/persistedStore";
import { cleanStageTemplates, type StageTemplate } from "./stageTemplates";

/**
 * Własne szablony wpisu per etap (B2.9 planu końcowego): ustawienie tego urządzenia (`kaczy.study.stageTemplates.v1`),
 * poza synchronizacją, ale w pełnej kopii. Klucz to `stageTemplateKey` etapu.
 */
const store = createPersistedStore<Record<string, StageTemplate>>(PRACA.stageTemplates, {}, { merge: (_d, stored) => cleanStageTemplates(stored) ?? {} });

export const useStageTemplates = (): Record<string, StageTemplate> => store.use();

/** Zapis własnego szablonu etapu; `null` — powrót do wbudowanego. */
export function setStageTemplate(key: string, tpl: StageTemplate | null): void {
  const next = { ...store.get() };
  if (tpl) next[key] = tpl; else delete next[key];
  store.set(cleanStageTemplates(next) ?? {});
}
