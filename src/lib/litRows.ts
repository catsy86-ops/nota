/** Ile trwa podświetlenie; ten sam czas ma `row-lit` w `motion.css`. */
const LIT_MS = 1400;
/** Wiersz wraca dopiero po zapisie i renderze, a termin może jeszcze zmienić grupę, więc szukamy przez kilkanaście klatek. */
const LOOK_FRAMES = 15;
/** Kafel notatki, wiersz tabeli i każda inna lista, która chce podświetlenia (`data-row-id`). */
const ROWS = "[data-note-id-wrap], [data-note-row], [data-row-id]";

/**
 * Krótko podświetla wiersze albo kafle o podanych id: rzeczy oddane przez „Cofnij” (3.8) i nowy wpis w Dzienniku.
 * Znacznik `data-lit` trafia wprost na element, więc lista nie przerysowuje się i nie trzyma stanu, a fokus zostaje na miejscu.
 * Rzeczy, której nie ma na ekranie (inny widok, dalej na liście), nie szukamy dłużej.
 */
export function lightRows(ids: readonly string[]): void {
  if (!ids.length) return;
  const wanted = new Set(ids);
  let left = LOOK_FRAMES;
  const look = () => {
    for (const el of document.querySelectorAll<HTMLElement>(ROWS)) {
      const { noteIdWrap, noteRow, rowId, lit } = el.dataset;
      if (lit !== undefined || !wanted.has(noteIdWrap ?? noteRow ?? rowId ?? "")) continue;
      el.dataset.lit = "";
      setTimeout(() => { delete el.dataset.lit; }, LIT_MS);
    }
    if (--left) requestAnimationFrame(look);
  };
  requestAnimationFrame(look);
}
