/**
 * Przejście pod adres w aplikacji z wnętrza Ustawień (C4: wiersz historii powiadomień). Ustawienia słuchają
 * zdarzenia, zamykają okno i przechodzą tą samą drogą co kliknięcie w powiadomienie (`open-url`, `useViewRoute`).
 */
const EVENT = "notki:settings-open-path";
const isAppPath = (u: string) => /^\/(?![/\\])/.test(u);

export function requestSettingsOpenPath(url: string): void {
  if (isAppPath(url)) window.dispatchEvent(new CustomEvent(EVENT, { detail: url }));
}

export function onSettingsOpenPath(fn: (url: string) => void): () => void {
  const h = (e: Event) => { const u = (e as CustomEvent<unknown>).detail; if (typeof u === "string" && isAppPath(u)) fn(u); };
  window.addEventListener(EVENT, h);
  return () => window.removeEventListener(EVENT, h);
}

/** Jak kliknięcie w powiadomienie przy otwartej karcie; bez kontenera workera — zwykłe przejście. */
export function openAppPath(url: string): void {
  const sw = typeof navigator !== "undefined" ? navigator.serviceWorker : undefined;
  if (sw) sw.dispatchEvent(new MessageEvent("message", { data: { type: "open-url", url } }));
  else window.location.assign(url);
}
