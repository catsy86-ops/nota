/**
 * Etapy budowy: lista w karcie budowy, odhaczana na budowie, z postępem w raporcie dla szefa. Karta bez własnej
 * listy ma etapy z paczki swojej branży (`trades/`); pierwsza zmiana (odhaczenie, dodanie, usunięcie) zapisuje
 * całą listę w karcie (`SiteCard.stages`).
 * Czysta logika — zapis w `store.ts`, widok w `SiteStagesPanel.tsx`.
 */

import { fold } from "../fold";
import { sitePack, TRADE_IDS, tradePack } from "./trades/registry";
import type { TradeId } from "./trades/types";

export interface SiteStage {
  /** Stałe id etapu (domyślne: czytelne, własne: `s-…`). */
  id: string;
  name: string;
  /** Etap zakończony — moment odhaczenia (ms); brak = do zrobienia. */
  done?: number;
}

export const STAGE_NAME_MAX = 60;
export const STAGES_MAX = 20;

/** Etapy hydraulika — lista budowy bez branży i bez własnych etapów. */
export const DEFAULT_STAGES = tradePack().stages;

type StagesCard = { stages?: readonly SiteStage[]; trade?: string } | null | undefined;

/** Lista etapów karty: zapisana albo domyślna dla jej branży (kopia — można ją zmieniać). */
export function siteStages(card: StagesCard): SiteStage[] {
  return (card?.stages ?? sitePack(card).stages).map((s) => ({ ...s }));
}

/**
 * Lista etapów po zmianie branży budowy. Zostaje to, co już zrobiono, etapy dopisane ręcznie i te z `keep` (mają kwotę
 * w rozliczeniu); nieruszone etapy dawnej branży ustępują liście nowej. Ponad `STAGES_MAX` odpadają końcowe etapy
 * nowej listy, nigdy coś, co wpisał człowiek.
 */
export function stagesForTrade(stages: readonly SiteStage[], to: TradeId, keep: ReadonlySet<string> = new Set()): SiteStage[] {
  const builtin = new Set(TRADE_IDS.flatMap((id) => tradePack(id).stages.map((s) => s.id)));
  const next = tradePack(to).stages;
  const nextIds = new Set(next.map((s) => s.id));
  const done = stages.filter((s) => s.done !== undefined && !nextIds.has(s.id));
  const own = stages.filter((s) => s.done === undefined && !nextIds.has(s.id) && (!builtin.has(s.id) || keep.has(s.id)));
  // Etap wspólny dla obu branż („Odbiór”) zachowuje datę odhaczenia.
  const shared = next.map((s) => { const was = stages.find((x) => x.id === s.id); return was?.done !== undefined ? { ...s, done: was.done } : { ...s }; });
  // Zrobione i te z kwotą, które budowa już miała, wchodzą zawsze; reszta nowej listy, ile się zmieści.
  const had = new Set(stages.filter((s) => s.done !== undefined || keep.has(s.id)).map((s) => s.id));
  let free = STAGES_MAX - done.length - own.length - shared.filter((s) => had.has(s.id)).length;
  const fits = shared.filter((s) => had.has(s.id) || free-- > 0);
  return [...done, ...fits, ...own].map((s) => ({ ...s }));
}

/** Etapy innej branży, których budowa jeszcze nie ma — do dołożenia przy większym remoncie. */
export function missingStages(stages: readonly SiteStage[], trade: TradeId): SiteStage[] {
  const have = new Set(stages.map((s) => s.id));
  const names = new Set(stages.map((s) => fold(s.name)));
  return tradePack(trade).stages.filter((s) => !have.has(s.id) && !names.has(fold(s.name))).map((s) => ({ ...s }));
}

/** Dowolne wejście z dokumentu → lista etapów; `undefined` = karta bez własnej listy. */
export function cleanStages(raw: unknown): SiteStage[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out: SiteStage[] = [];
  const seen = new Set<string>();
  for (const v of raw) {
    if (!v || typeof v !== "object") continue;
    const s = v as Partial<SiteStage>;
    if (typeof s.id !== "string" || !s.id || s.id.length > 40 || seen.has(s.id)) continue;
    const name = typeof s.name === "string" ? s.name.trim().slice(0, STAGE_NAME_MAX) : "";
    if (!name) continue;
    seen.add(s.id);
    out.push({ id: s.id, name, ...(typeof s.done === "number" && Number.isFinite(s.done) ? { done: s.done } : {}) });
    if (out.length >= STAGES_MAX) break;
  }
  return out;
}

interface StageProgress {
  done: number;
  total: number;
  /** Pierwszy nieodhaczony etap w kolejności listy; `null` = wszystko zrobione albo pusta lista. */
  next: SiteStage | null;
}

export function stageProgress(stages: readonly SiteStage[]): StageProgress {
  return {
    done: stages.filter((s) => s.done !== undefined).length,
    total: stages.length,
    next: stages.find((s) => s.done === undefined) ?? null,
  };
}

/** Odhacza albo cofa etap; data odhaczenia — `now`. */
export function toggleStage(stages: readonly SiteStage[], id: string, now: number): SiteStage[] {
  return stages.map((s) => {
    if (s.id !== id) return { ...s };
    if (s.done !== undefined) return { id: s.id, name: s.name };
    return { ...s, done: now };
  });
}

const newId = () => `s-${Math.random().toString(36).slice(2, 10)}`;

/** Dodaje własny etap na koniec; pusta nazwa, duplikat nazwy albo limit → lista bez zmian. */
export function addStage(stages: readonly SiteStage[], name: string, makeId: () => string = newId): SiteStage[] {
  const n = name.trim().replace(/\s+/g, " ").slice(0, STAGE_NAME_MAX);
  const list = stages.map((s) => ({ ...s }));
  if (!n || list.length >= STAGES_MAX) return list;
  if (list.some((s) => s.name.toLocaleLowerCase("pl") === n.toLocaleLowerCase("pl"))) return list;
  let id = makeId();
  while (list.some((s) => s.id === id)) id = makeId();
  return [...list, { id, name: n }];
}

export function removeStage(stages: readonly SiteStage[], id: string): SiteStage[] {
  return stages.filter((s) => s.id !== id).map((s) => ({ ...s }));
}

const foldStage = (s: string) => fold(s).replace(/\s+/g, " ").trim();

/**
 * Etap z wypowiedzianej nazwy („próba szczelności”, „biały montaż”, „kanalizacja”): najpierw dokładnie,
 * potem początek nazwy, potem wszystkie słowa wypowiedzi w nazwie etapu. Niejednoznaczne (kilka etapów
 * pasuje tak samo) albo nic — `null`.
 */
export function matchStage(stages: readonly SiteStage[], phrase: string): SiteStage | null {
  const p = foldStage(phrase);
  if (!p) return null;
  const names = stages.map((s) => ({ s, n: foldStage(s.name) }));
  const exact = names.filter((x) => x.n === p);
  if (exact.length === 1) return exact[0].s;
  const prefix = names.filter((x) => x.n.startsWith(p));
  if (prefix.length === 1) return prefix[0].s;
  const words = p.split(" ");
  const all = names.filter((x) => words.every((w) => x.n.split(" ").some((nw) => nw.startsWith(w))));
  return all.length === 1 ? all[0].s : null;
}

/** Nazwa etapu, do którego przypięto wpis (`entry.stage`); lista domyślna, gdy karta nie ma własnej. `null` = etap usunięty albo brak. */
export function stageName(card: StagesCard, id: string | null | undefined): string | null {
  if (!id) return null;
  return siteStages(card).find((s) => s.id === id)?.name ?? null;
}
