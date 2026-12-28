/** Najdłuższe czekanie dymku terminu: dłużej alarm byłby spóźniony. */
const MAX_WAIT_MS = 2 * 60_000;
/** Po tylu pokazany dymek sam zniknął (`duration` 30 s) — nie ma czego pilnować. */
const WATCH_MS = 30_000;
type Entry = { show: () => void; hide?: () => boolean; until: number };
const waiting = new Map<string, Entry>();
const shown = new Map<string, Entry>();
let timer: ReturnType<typeof setInterval> | undefined;

/** Okna Radix oraz pełnoekranowa nowa notatka na telefonie (`AddNoteBar`), która `data-state` nie ma. */
const dialogOpen = () => !!document.querySelector('[role="dialog"][data-state="open"],[role="alertdialog"][data-state="open"],[role="dialog"][data-composer-open]');

/** Otwarte okno albo otwarta klawiatura (`data-typing`; samo pole z fokusem po schowaniu klawiatury nie przeszkadza): dymek u góry telefonu zasłoniłby pole, w którym ktoś właśnie pisze. */
function busy(): boolean {
  return dialogOpen() || document.documentElement.hasAttribute("data-typing");
}

function present(id: string, w: Entry) {
  w.show();
  if (w.hide) shown.set(id, { ...w, until: Date.now() + WATCH_MS });
}

function flush() {
  const free = !busy();
  const now = Date.now();
  for (const [id, w] of waiting) {
    if (free) { waiting.delete(id); present(id, w); }
    else if (now >= w.until) { waiting.delete(id); w.show(); }
  }
  // Okno otwarte pod widocznym dymkiem: dymek ustępuje (zasłaniał „Zamknij”) i wraca po zamknięciu okna.
  for (const [id, s] of shown) {
    if (now >= s.until) shown.delete(id);
    else if (dialogOpen()) { shown.delete(id); if (s.hide!()) waiting.set(id, { ...s, until: now + MAX_WAIT_MS }); }
  }
  if (!waiting.size && !shown.size) { clearInterval(timer); timer = undefined; }
}

/**
 * Pokazuje dymek od razu, a przy otwartym oknie albo klawiaturze — po ich zamknięciu, najpóźniej po dwóch minutach.
 * `hide` chowa dymek, gdy okno otworzy się później; zwraca `false`, gdy dymku już nie ma (wtedy nie wraca).
 */
export function showWhenFree(id: string, show: () => void, hide?: () => boolean): void {
  const entry = { show, hide, until: Date.now() + MAX_WAIT_MS };
  if (busy()) waiting.set(id, entry); else present(id, entry);
  if (waiting.size || shown.size) timer ??= setInterval(flush, 250);
}

export const cancelWaiting = (id: string) => { waiting.delete(id); shown.delete(id); };
