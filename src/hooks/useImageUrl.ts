import { useEffect, useState } from "react";
import { imageStore, isDataUrl, type ThumbSize } from "@/lib/imageStore";

/**
 * Adres do `<img src>` dla klucza z `imageStore` (współdzielony object URL,
 * zwalniany przy odmontowaniu). `null` — obrazu jeszcze nie ma na tym
 * urządzeniu; hook sam podmieni adres, gdy dotrze (P2P, plik sync).
 * `undefined` — trwa wczytywanie. `thumb`: miniatura (siatki, paski, listy) zamiast pełnego obrazu.
 */
export function useImageUrl(imageRef: string, thumb: ThumbSize | false = false): string | null | undefined {
  const [url, setUrl] = useState<string | null | undefined>(() => (isDataUrl(imageRef) ? imageRef : undefined));
  // Nowy obraz: stan startowy ustawiony w renderze (poprzedni klucz w stanie), nie w efekcie.
  const key = `${thumb}|${imageRef}`;
  const [shownKey, setShownKey] = useState(key);
  if (shownKey !== key) {
    setShownKey(key);
    setUrl(isDataUrl(imageRef) ? imageRef : undefined);
  }

  useEffect(() => (isDataUrl(imageRef) ? undefined : imageStore.watchUrl(imageRef, setUrl, thumb)), [imageRef, thumb]);

  return url;
}
