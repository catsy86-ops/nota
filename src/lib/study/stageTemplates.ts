import { foldName } from "./siteKey";
import type { SiteStage } from "./stages";
import { tradePack } from "./trades/registry";

/**
 * P2.9 Szablony wpisu per etap: lista kontrolna i podpowiedzi zdjęć, np. przy próbie szczelności
 * „ciśnienie, czas, wynik” i „manometr na początku / po próbie”. Wbudowane dla etapów
 * domyślnych, z paczki branży (`trades/`); etap własny dostaje szablon po słowie w nazwie („próba”, „zakrycie”…),
 * inaczej — żadnego.
 */

export interface StageTemplate {
  /** Punkty do potwierdzenia w opisie wpisu. */
  checklist: string[];
  /** Co sfotografować na tym etapie. */
  photos: string[];
}

const { stageTemplates: TEMPLATES, stageWords: BY_WORD } = tradePack();

/**
 * Klucz szablonu etapu (B2.9 planu końcowego): id szablonu wbudowanego (też po słowie w nazwie etapu własnego), a dla
 * etapu bez dopasowania — `name:<nazwa bez ogonków>`, żeby własną listę dało się ustawić i dla niego.
 */
export function stageTemplateKey(stage: Pick<SiteStage, "id" | "name">): string {
  if (TEMPLATES[stage.id]) return stage.id;
  const name = foldName(stage.name);
  for (const [word, id] of BY_WORD) if (name.includes(word)) return id;
  return `name:${name}`;
}

/** Szablon etapu: własny z ustawień urządzenia (`overrides`) ma pierwszeństwo przed wbudowanym. */
export function stageTemplate(stage: Pick<SiteStage, "id" | "name">, overrides: Readonly<Record<string, StageTemplate>> = {}): StageTemplate | null {
  const key = stageTemplateKey(stage);
  return overrides[key] ?? TEMPLATES[key] ?? null;
}

/** Wbudowany szablon pod kluczem (do „Przywróć domyślne”). */
export const builtinStageTemplate = (key: string): StageTemplate | null => TEMPLATES[key] ?? null;

export const STAGE_TEMPLATE_ITEMS_MAX = 20;
const ITEM_MAX = 120;
const OVERRIDES_MAX = 100;

/** Własne szablony z `localStorage` (niezaufane): klucz ≤ 200 znaków, do 20 pozycji po 120 znaków w każdej liście. */
export function cleanStageTemplates(raw: unknown): Record<string, StageTemplate> | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const lines = (v: unknown) => (Array.isArray(v) ? v : []).filter((x): x is string => typeof x === "string").map((x) => x.replace(/\s+/g, " ").trim().slice(0, ITEM_MAX)).filter(Boolean).slice(0, STAGE_TEMPLATE_ITEMS_MAX);
  const out: Record<string, StageTemplate> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>).slice(0, OVERRIDES_MAX)) {
    if (!k || k.length > 200 || k === "__proto__" || !v || typeof v !== "object") continue;
    const t = v as { checklist?: unknown; photos?: unknown };
    out[k] = { checklist: lines(t.checklist), photos: lines(t.photos) };
  }
  return out;
}

/**
 * P3.3 Lista kontrolna przed odbiorem do protokołu: pozycje szablonu etapu „Odbiór” (etap wbudowany albo własny
 * z „odbiór” w nazwie), odhaczone, gdy którykolwiek wpis przypięty do tego etapu ma linię „✓ pozycja”.
 * `null` — budowa bez etapu odbioru.
 */
export function acceptanceChecklist(
  stages: readonly Pick<SiteStage, "id" | "name">[],
  entries: readonly { stage?: string; text: string }[],
): { item: string; done: boolean }[] | null {
  const ids = new Set(stages.filter((s) => stageTemplate(s) === TEMPLATES.odbior).map((s) => s.id));
  if (ids.size === 0) return null;
  const texts = entries.filter((e) => e.stage && ids.has(e.stage)).map((e) => e.text);
  return TEMPLATES.odbior.checklist.map((item) => ({ item, done: texts.some((t) => hasCheckLine(t, item)) }));
}

/** Linia punktu w opisie wpisu. */
const checkLine = (item: string) => `✓ ${item}`;

/** Dopisuje punkt jako osobną linię albo go usuwa, gdy już jest (przełącznik). */
export function toggleCheckLine(text: string, item: string): string {
  const line = checkLine(item);
  const lines = text.split("\n");
  if (lines.includes(line)) return lines.filter((l) => l !== line).join("\n").replace(/\n+$/, "");
  return text.trim() ? `${text.replace(/\n+$/, "")}\n${line}` : line;
}

export const hasCheckLine = (text: string, item: string) => text.split("\n").includes(checkLine(item));
