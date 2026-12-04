import { writeFormatAllowed } from "@/lib/formatSchema";
import { encryptNoteStringV2, encryptNoteStringV3, encryptString, noteAad } from "@/lib/vault";
import { hasVaultFiles } from "@/lib/vaultBlobRefs";

/** Najniższy numer formatu, który wymaga zapisu v2 (V-3): dopiero gdy wszystkie widziane urządzenia go znają. */
export const NOTE_FORMAT_V2_SCHEMA = 2;

/**
 * Czy treść ma pliki skarbca — wtedy żeton v3 (K6.3, §4.5). Decyduje treść, nie wywołujący, więc każda ścieżka zapisu
 * (edycja, duplikat, kopia, zmiana hasła) zachowuje prefiks. `"files":` poza kluczem najwyższego poziomu w JSON-ie
 * jest w napisie ze znakiem ucieczki, więc szybki test tylko odsiewa notatki bez plików.
 */
function jsonHasVaultFiles(json: string): boolean {
  if (!/"files"\s*:/.test(json)) return false;
  try { return hasVaultFiles((JSON.parse(json) as { files?: unknown }).files); } catch { return false; }
}

/** Zapis notatki skarbca: v3 przy plikach; v2 (z epoką w AAD), gdy bramka wersji na to pozwala; inaczej v1 dla starszych urządzeń. */
export function encryptNoteWrite(key: CryptoKey, json: string, id: string, epoch: number): Promise<string> {
  if (jsonHasVaultFiles(json)) return encryptNoteStringV3(key, json, id, epoch);
  return writeFormatAllowed(NOTE_FORMAT_V2_SCHEMA) ? encryptNoteStringV2(key, json, id, epoch) : encryptString(key, json, noteAad(id));
}
