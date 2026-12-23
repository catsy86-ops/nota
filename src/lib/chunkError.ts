/** Nie wczytał się plik aplikacji (brak sieci albo nowa wersja podmieniła pliki). Dane są całe — wystarczy odświeżyć. */
export function isChunkError(message: string): boolean {
  return /dynamically imported module|Importing a module script failed|Loading chunk/i.test(message);
}
