import { useSyncExternalStore } from "react";
import { PRACA } from "@/lib/storage/names";
import { jsonKey, readKey, writeKey } from "@/lib/storage/keys";
import { cleanStageTemplates, type StageTemplate } from "./stageTemplates";

/**
 * Własne szablony wpisu per etap (B2.9 planu końcowego): ustawienie tego urządzenia (`kaczy.study.stageTemplates.v1`),
 * poza synchronizacją i kopią — jak katalog kształtek. Klucz to `stageTemplateKey` etapu.
 */
const KEY = jsonKey<Record<string, StageTemplate>>(PRACA.stageTemplates, cleanStageTemplates, {});
const listeners = new Set<() => void>();
let cache: Record<string, StageTemplate> | null = null;
const get = () => (cache ??= readKey(KEY));

export function useStageTemplates(): Record<string, StageTemplate> {
  return useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, get, get);
}

/** Zapis własnego szablonu etapu; `null` — powrót do wbudowanego. */
export function setStageTemplate(key: string, tpl: StageTemplate | null): void {
  const next = { ...get() };
  if (tpl) next[key] = tpl; else delete next[key];
  cache = cleanStageTemplates(next) ?? {};
  writeKey(KEY, cache);
  listeners.forEach((l) => l());
}
