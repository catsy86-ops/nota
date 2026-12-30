/**
 * Etykiety zagnieżdżone: `budowa/łazienka` to etykieta „łazienka” wewnątrz „budowa”.
 * Model bez zmian — etykieta dalej jest napisem; hierarchię niesie separator `/`.
 *
 * Reguły: filtr po rodzicu obejmuje dzieci, zmiana nazwy gałęzi przepina całe poddrzewo,
 * a puste segmenty (`a//b`, `/a`) są usuwane przy zapisie.
 */

import { compareText } from "@/lib/locale";

export const LABEL_SEP = "/";
/** Maksymalna głębokość zagnieżdżenia — dalej drzewo w pasku bocznym zrobiłoby się nieczytelne. */
export const LABEL_MAX_DEPTH = 6;

/** Normalizuje ścieżkę etykiety: przycina segmenty, usuwa puste, ogranicza głębokość. `""` = nieprawidłowa. */
export function cleanLabelPath(raw: string): string {
  const segments = raw
    .split(LABEL_SEP)
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, LABEL_MAX_DEPTH);
  return segments.join(LABEL_SEP);
}

/** Głębokość: `budowa` = 1, `budowa/łazienka` = 2. */
export function labelDepth(label: string): number {
  return label ? label.split(LABEL_SEP).length : 0;
}

/** Rodzic etykiety albo `null` dla korzenia. */
export function parentLabel(label: string): string | null {
  const i = label.lastIndexOf(LABEL_SEP);
  return i < 0 ? null : label.slice(0, i);
}

/** Czy `label` jest `ancestor` albo leży w jego poddrzewie. */
export function isUnderLabel(label: string, ancestor: string): boolean {
  return label === ancestor || label.startsWith(ancestor + LABEL_SEP);
}

/** Filtr po etykiecie w notatce: dopasowuje ją i wszystkie dzieci filtra. */
export function noteMatchesLabel(noteLabels: readonly string[], filter: string): boolean {
  return noteLabels.some((l) => isUnderLabel(l, filter));
}

/**
 * Zmiana nazwy gałęzi: `from` i całe jego poddrzewo przechodzą na `to`.
 * Zwraca nową listę bez duplikatów; etykiety spoza gałęzi zostają.
 */
export function renameLabelBranch(labels: readonly string[], from: string, to: string): string[] {
  const target = cleanLabelPath(to);
  const out: string[] = [];
  const seen = new Set<string>();
  for (const label of labels) {
    const next = isUnderLabel(label, from) ? target + label.slice(from.length) : label;
    if (!next || seen.has(next)) continue;
    seen.add(next);
    out.push(next);
  }
  return out;
}

interface LabelRow {
  label: string;
  depth: number;
  /** Nazwa wyświetlana: ostatni segment ścieżki. */
  name: string;
  /** Ma dzieci w zbiorze — pokazuje strzałkę zwijania. */
  hasChildren: boolean;
}

/**
 * Spłaszczone drzewo do paska bocznego, w kolejności alfabetycznej z rodzicem przed dziećmi.
 * Rodzic, którego nie ma w zbiorze (`a/b` bez `a`), dostaje własny wiersz z tą samą głębokością
 * co w ścieżce — nie znika z listy.
 */
export function buildLabelRows(labels: readonly string[]): LabelRow[] {
  const all = new Set<string>();
  for (const l of labels) {
    const parts = l.split(LABEL_SEP);
    for (let i = 1; i <= parts.length; i++) all.add(parts.slice(0, i).join(LABEL_SEP));
  }
  const sorted = [...all].sort((a, b) => compareText(a, b));
  const rows: LabelRow[] = sorted.map((label) => ({
    label,
    depth: labelDepth(label),
    name: label.split(LABEL_SEP).pop() ?? label,
    hasChildren: sorted.some((other) => other !== label && other.startsWith(label + LABEL_SEP)),
  }));
  // Sortowanie leksykograficzne daje „a”, „a/b”, „a/c”, „ab”: poddrzewo zostaje obok rodzica.
  return rows.sort((x, y) => treeOrder(x.label, y.label));
}

/**
 * Wiersze drzewa etykiet do pokazania (N3 planu rozwoju): bez potomków zwiniętych gałęzi. Gałąź z aktywną etykietą
 * zostaje rozwinięta — wybrana etykieta nie znika z paska. `aligned`: w drzewie z gałęziami liście dostają miejsce
 * na chevron, żeby nazwy stały w jednej linii.
 */
export function visibleLabelRows(rows: readonly LabelRow[], isCollapsed: (label: string) => boolean, active: string | null): { row: LabelRow; open: boolean; aligned: boolean }[] {
  const anyBranch = rows.some((r) => r.hasChildren);
  // Otwarta: nie zwinięta albo aktywna etykieta leży głębiej w tej gałęzi (zwinięcie samej aktywnej ją zwija).
  const isOpen = (label: string) => !isCollapsed(label) || (!!active && active !== label && isUnderLabel(active, label));
  const visible = (label: string) => {
    const parts = label.split(LABEL_SEP);
    for (let i = 1; i < parts.length; i++) if (!isOpen(parts.slice(0, i).join(LABEL_SEP))) return false;
    return true;
  };
  return rows.filter((r) => visible(r.label)).map((row) => ({ row, open: isOpen(row.label), aligned: anyBranch && !row.hasChildren }));
}

/** Porządek drzewa: porównujemy segment po segmencie, więc dzieci nie mieszają się z rodzeństwem. */
function treeOrder(a: string, b: string): number {
  const pa = a.split(LABEL_SEP);
  const pb = b.split(LABEL_SEP);
  for (let i = 0; i < Math.min(pa.length, pb.length); i++) {
    const c = compareText(pa[i], pb[i]);
    if (c !== 0) return c;
  }
  return pa.length - pb.length;
}

interface LabelRenamePlan {
  /** Docelowa nazwa po oczyszczeniu; `null` = nic do zrobienia (pusta albo ta sama). */
  target: string | null;
  /** Docelowa etykieta już istnieje — zmiana nazwy scali obie gałęzie. */
  merge: boolean;
  /** Notatki, których etykiety się zmienią, z etykietami sprzed zmiany (do „Cofnij”). */
  affected: { id: string; labels: string[] }[];
}

/**
 * Plan zmiany nazwy etykiety (plan Notatek 3.4): ile notatek się zmieni i czy to scalenie z istniejącą etykietą.
 * Liczony przed zmianą, żeby dymek podał liczbę, a „Cofnij” przywrócił dokładne etykiety każdej notatki.
 */
export function planLabelRename(notes: readonly { id: string; labels: readonly string[] }[], allLabels: readonly string[], from: string, to: string): LabelRenamePlan {
  const target = cleanLabelPath(to);
  if (!target || target === from) return { target: null, merge: false, affected: [] };
  return {
    target,
    merge: allLabels.some((l) => l === target || isUnderLabel(l, target)) && !isUnderLabel(target, from),
    affected: notes.filter((n) => n.labels.some((l) => isUnderLabel(l, from))).map((n) => ({ id: n.id, labels: [...n.labels] })),
  };
}
