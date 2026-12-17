import type { ChecklistItem } from "@/lib/types/note";

/**
 * Przeciągnięcie pozycji listy (nowy plan 5.2): `activeId` ląduje na miejscu `overId`
 * wśród nieodhaczonych. Odhaczone zostają na swoich indeksach w tablicy — przeciągamy
 * tylko otwartą część listy, tak jak Alt+↑/↓. Brak zmiany → ta sama tablica.
 */
export function moveOpenItem(items: ChecklistItem[], activeId: string, overId: string): ChecklistItem[] {
  if (activeId === overId) return items;
  const open = items.filter((i) => !i.checked);
  const from = open.findIndex((i) => i.id === activeId);
  const to = open.findIndex((i) => i.id === overId);
  if (from === -1 || to === -1) return items;
  const reordered = open[from].indent === 1 ? moveSingle(open, from, to) : moveBlock(open, from, to);
  if (reordered === open) return items;
  let k = 0;
  return items.map((i) => (i.checked ? i : reordered[k++]));
}

/** Pojedyncza pozycja (podzadanie) — jak dawniej. */
function moveSingle(open: ChecklistItem[], from: number, to: number): ChecklistItem[] {
  const reordered = [...open];
  const [moved] = reordered.splice(from, 1);
  reordered.splice(to, 0, moved);
  return reordered;
}

/**
 * B2.3 planu końcowego: pozycja główna jedzie razem ze swoimi (otwartymi) podzadaniami i ląduje przed blokiem, na
 * który ją upuszczono (w górę), albo za nim (w dół) — nigdy w środku cudzych podzadań.
 */
function moveBlock(open: ChecklistItem[], from: number, to: number): ChecklistItem[] {
  const blockEnd = (start: number) => { let e = start + 1; while (e < open.length && open[e].indent === 1) e++; return e; };
  const blockStart = (i: number) => { let b = i; while (b > 0 && open[b].indent === 1) b--; return b; };
  const end = blockEnd(from);
  const tStart = blockStart(to);
  if (tStart === from) return open;
  const block = open.slice(from, end);
  const rest = [...open.slice(0, from), ...open.slice(end)];
  const down = tStart > from;
  // Pozycja celu w `rest`: przed jego blokiem (w górę) albo za nim (w dół).
  const targetStart = down ? tStart - block.length : tStart;
  let at = targetStart;
  if (down) { at = targetStart + 1; while (at < rest.length && rest[at].indent === 1) at++; }
  return [...rest.slice(0, at), ...block, ...rest.slice(at)];
}

