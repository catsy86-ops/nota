import type { ChecklistItem } from "@/lib/types/note";

const same = (a: ChecklistItem, b: ChecklistItem) => a.text === b.text && a.checked === b.checked && (a.indent === 1) === (b.indent === 1);
/** Czy listy mają te same pozycje w tej samej kolejności. */
export const sameChecklist = (a: readonly ChecklistItem[], b: readonly ChecklistItem[]) =>
  a === b || (a.length === b.length && a.every((x, i) => x.id === b[i].id && same(x, b[i])));

/**
 * Scalenie trójstronne listy zadań: `base` to stan, od którego zaczął edytor, `draft` jego szkic, `current` dokument
 * (mógł go zmienić drugi telefon). Pole pozycji bierze się ze szkicu tylko wtedy, gdy zmieniono je tutaj. Pozycja dopisana
 * gdzie indziej zostaje, usunięta gdzie indziej znika, chyba że tutaj ją poprawiono. Kolejność według szkicu.
 */
export function mergeChecklist(base: readonly ChecklistItem[], draft: readonly ChecklistItem[], current: readonly ChecklistItem[]): ChecklistItem[] {
  const baseById = new Map(base.map((i) => [i.id, i]));
  const currentById = new Map(current.map((i) => [i.id, i]));
  const draftIds = new Set(draft.map((i) => i.id));
  const out: ChecklistItem[] = [];
  for (const d of draft) {
    const b = baseById.get(d.id);
    const c = currentById.get(d.id);
    if (!b) out.push(d);
    else if (!c) { if (!same(b, d)) out.push(d); }
    else {
      const { indent: _i, ...rest } = c;
      const indent = (d.indent === 1) !== (b.indent === 1) ? d.indent : c.indent;
      out.push({ ...rest, text: d.text !== b.text ? d.text : c.text, checked: d.checked !== b.checked ? d.checked : c.checked, ...(indent === 1 ? { indent } : {}) });
    }
  }
  // Pozycje dopisane gdzie indziej: za tą samą sąsiadką co w dokumencie (na początek, gdy jej nie ma).
  current.forEach((c, i) => {
    if (baseById.has(c.id) || draftIds.has(c.id)) return;
    let at = -1;
    for (let k = i - 1; k >= 0 && at < 0; k--) at = out.findIndex((x) => x.id === current[k].id);
    out.splice(at + 1, 0, c);
  });
  return out;
}
