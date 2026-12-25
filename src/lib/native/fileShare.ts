import { Directory, Filesystem } from "@capacitor/filesystem";
import { Share } from "@capacitor/share";
import { logDiag } from "@/lib/diagnostics";
import { toast } from "@/lib/notify";
import type { SaveOutcome } from "@/lib/downloadBlob";

/**
 * Pliki w powłoce Androida (Z-13.4, F1.4). WebView nie ma `navigator.share` ani pobierania przez `<a download>`,
 * więc plik trafia do katalogu pamięci podręcznej aplikacji (`Directory.Cache`, udostępniany przez FileProvider —
 * `cache-path` w `res/xml/file_paths.xml`) i otwiera systemowy arkusz udostępniania; stamtąd „Zapisz w plikach”,
 * Dysk, poczta itd. Moduł ładuje się dynamicznie tylko w powłoce (`isNativeShell`) — PWA go nie pobiera.
 */

const OUT_DIR = "out";
/**
 * Po tylu ms od zamknięcia arkusza pliki udostępnienia są kasowane: aplikacja docelowa czyta adres asynchronicznie,
 * ale kopia danych czy eksport skarbca w postaci jawnej nie może leżeć w pamięci podręcznej do następnego startu.
 */
export const SHARE_CLEANUP_MS = 60_000;

/** Nazwa pliku bez ukośników i znaków sterujących (trafia do ścieżki w katalogu aplikacji). */
export function safeFileName(name: string): string {
  // eslint-disable-next-line no-control-regex -- znaki sterujące są celem usunięcia
  const clean = name.replace(/[\u0000-\u001f\u007f/\\:*?"<>|]+/g, "_").replace(/^\.+/, "").trim().slice(0, 120);
  return clean || "plik";
}

/**
 * Base64 przez `readAsDataURL` (część po przecinku): kodowanie robi przeglądarka w jednym przejściu, do JS trafia
 * tylko wynik — bez bufora bajtów i napisu binarnego po drodze. `FileReader`, bo starsze WebView nie mają `blob.arrayBuffer()`.
 */
export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => {
      const url = r.result as string;
      resolve(url.slice(url.indexOf(",") + 1));
    };
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

/**
 * Porcja zapisu w bajtach (1.14). Wielokrotność 3 — base64 każdej porcji jest pełny, bez `=` w środku pliku.
 * Wtyczka dostaje ~4 MB tekstu na wywołanie zamiast całej kopii naraz (100 MB ≈ 133 MB base64 w pamięci WebView).
 */
export const WRITE_CHUNK_BYTES = 3 * 1024 * 1024;

/** Zapis do pamięci podręcznej porcjami (`writeFile`, potem `appendFile`); zwraca adres `file://` dla wtyczki udostępniania. */
async function writeCacheFile(dir: string, blob: Blob, name: string, index: number): Promise<string> {
  // Podkatalog na plik: dwie rzeczy o tej samej nazwie w jednym udostępnieniu się nie nadpisują.
  const path = `${dir}/${index}/${safeFileName(name)}`;
  const { uri } = await Filesystem.writeFile({
    path,
    data: await blobToBase64(blob.slice(0, WRITE_CHUNK_BYTES)),
    directory: Directory.Cache,
    recursive: true,
  });
  for (let at = WRITE_CHUNK_BYTES; at < blob.size; at += WRITE_CHUNK_BYTES) {
    await Filesystem.appendFile({ path, data: await blobToBase64(blob.slice(at, at + WRITE_CHUNK_BYTES)), directory: Directory.Cache });
  }
  return uri;
}

/** Anulowanie arkusza ma wyglądać jak w przeglądarce (`AbortError`) — wywołujący już to obsługują. */
function asWebError(err: unknown): unknown {
  const msg = err instanceof Error ? err.message : String(err);
  return /cancel/i.test(msg) ? new DOMException("Udostępnianie anulowane", "AbortError") : err;
}

/** Tylko adres http(s): obcy `file://` albo `content://` nie może trafić do intencji udostępniania. */
function webUrl(url: string | undefined): string | undefined {
  if (!url) return undefined;
  try {
    const u = new URL(url);
    return u.protocol === "https:" || u.protocol === "http:" ? u.href : undefined;
  } catch {
    return undefined;
  }
}

let shareSeq = 0;

async function nativeShare(data: ShareData): Promise<void> {
  const files = data.files ?? [];
  const dir = `${OUT_DIR}/${Date.now()}-${++shareSeq}`;
  try {
    // Po kolei, nie `Promise.all`: w pamięci naraz jest porcja jednego pliku, nie po porcji każdego.
    const uris: string[] = [];
    for (const [i, f] of files.entries()) uris.push(await writeCacheFile(dir, f, f.name, i));
    await Share.share({
      title: data.title,
      text: data.text,
      url: webUrl(data.url),
      ...(uris.length ? { files: uris } : {}),
      dialogTitle: data.title,
    });
  } catch (err) {
    throw asWebError(err);
  } finally {
    if (files.length) {
      setTimeout(() => { void Filesystem.rmdir({ path: dir, directory: Directory.Cache, recursive: true }).catch(() => undefined); }, SHARE_CLEANUP_MS);
    }
  }
}

/** Jak w przeglądarce: coś do udostępnienia musi być. */
function canShareData(d?: ShareData): boolean {
  return !!d && !!(d.title || d.text || webUrl(d.url) || d.files?.length);
}

/** Odpowiednik `downloadBlob` w powłoce: arkusz udostępniania z jednym plikiem. Błąd kończy się komunikatem, nie wyjątkiem. Wynik: czy plik wyszedł. */
export async function saveBlob(blob: Blob, filename: string): Promise<SaveOutcome> {
  try {
    await nativeShare({ title: filename, files: [new File([blob], filename, { type: blob.type })] });
    return "saved";
  } catch (err) {
    if ((err as { name?: string })?.name === "AbortError") return "unsure";
    logDiag("error", "fileShare", "nie udało się zapisać pliku", err);
    toast.error("Nie udało się zapisać pliku", { description: "Brakuje miejsca albo system odmówił udostępnienia." });
    return "failed";
  }
}

/**
 * Zakłada `navigator.share`/`canShare` na wtyczce — wszystkie miejsca udostępniania działają bez zmian. Przy starcie
 * czyści pliki z poprzednich sesji (pamięć podręczna i tak bywa czyszczona przez system).
 */
export function installShareShim(nav: Navigator = navigator): void {
  const n = nav as Navigator & { share?: (d: ShareData) => Promise<void>; canShare?: (d?: ShareData) => boolean };
  n.share = (d: ShareData) => nativeShare(d);
  n.canShare = (d?: ShareData) => canShareData(d);
  void Filesystem.rmdir({ path: OUT_DIR, directory: Directory.Cache, recursive: true }).catch(() => undefined);
}
