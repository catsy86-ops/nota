import { embedLineTarget, embedLineTargets } from "@/lib/embedLines";
import { IMAGES_MARKER } from "@/lib/exportZip";
import { ATTACH_DIR, galleryImages, IMAGE_EXT_BY_TYPE, imageEmbedRef, inlineImageRefs } from "@/lib/imageEmbeds";

/**
 * DA3 planu dopracowania: zdjęcia w plikach `.md` eksportu ZIP. Zapis i odczyt w jednym miejscu, bo import odtwarza
 * dokładnie tę samą treść: obraz wraca w swoje miejsce, a porównanie duplikatów widzi treść jak w aplikacji.
 *
 * W aplikacji (i w folderze na dysku, F-1) obraz to `![[_zalaczniki/<sha256>.<ext>]]`, ścieżka od korzenia. W ZIP-ie to
 * zwykły odnośnik Markdown względem pliku (`![obraz](../_zalaczniki/…)`), więc działa w każdym programie. Nazwa pliku to
 * skrót treści: bez znaków zakazanych, bez kolizji, a to samo zdjęcie z kilku notatek jest jednym plikiem.
 */

/** Typy zapisywane do paczki. SVG i nieznane zostają poza nią (jak w folderze na dysku): plik SVG może nieść skrypt. */
export const ZIP_IMAGE_EXT: Readonly<Record<string, string>> = {
  ...IMAGE_EXT_BY_TYPE, "image/jpg": "jpg", "image/avif": "avif", "image/bmp": "bmp", "image/heic": "heic", "image/heif": "heif",
};

/** Zdjęcie w paczce (nazwa pliku) albo powód, dla którego go w niej nie ma. */
export type ZipImage = { file: string } | { skipped: string };

/** Klucze wszystkich zdjęć notatki: z treści i z galerii, bez powtórzeń. */
export function noteImageRefs(images: readonly string[], content: string): string[] {
  return [...new Set([...inlineImageRefs(content), ...images])];
}

/** Część celu po `|` (rozmiar w Obsidianie) razem z kreską albo `""`. */
const sizeOf = (target: string) => (target.includes("|") ? target.slice(target.indexOf("|")) : "");

/**
 * Treść do pliku `.md` leżącego `depth` katalogów pod korzeniem paczki: osadzenia w treści jako odnośniki względne,
 * a zdjęcia z galerii po {@link IMAGES_MARKER} na końcu. Zdjęcie spoza paczki zostawia linię z powodem i nazwą.
 */
export function withZipImages(content: string, images: readonly string[], depth: number, imageOf: (ref: string) => ZipImage): string {
  const line = (ref: string, size: string, name: string) => {
    const img = imageOf(ref);
    if ("file" in img) return `![obraz${size}](${"../".repeat(depth)}${ATTACH_DIR}/${img.file})`;
    return `*Pominięte zdjęcie (${img.skipped}): ${name}${size}*`;
  };
  const lines = content.split("\n");
  const targets = embedLineTargets(lines);
  const body = lines.map((l, i) => {
    const target = targets[i];
    const ref = target === null ? null : imageEmbedRef(target);
    if (target === null || !ref) return l;
    return line(ref, sizeOf(target), target.split("|")[0].trim().slice(ATTACH_DIR.length + 1));
  }).join("\n").trim();
  const gallery = [...new Set(galleryImages(images, content).map((g) => g.ref))];
  if (!gallery.length) return body;
  const section = [IMAGES_MARKER, gallery.map((ref) => line(ref, "", /^[\w-]{1,64}$/.test(ref) ? ref : "nieznany plik")).join("\n\n")].join("\n");
  return body ? `${body}\n\n${section}` : section;
}

const EXTS = [...Object.values(ZIP_IMAGE_EXT), "jpeg"].join("|");
/** Opis obrazu może być dowolny (poprawiony w innym programie); znaczenie ma tylko rozmiar po `|`. */
const LINK_RE = new RegExp(`^\\s*!\\[([^\\]\\n]*)\\]\\((?:\\.\\.?/)*${ATTACH_DIR}/([0-9a-f]{64}\\.(?:${EXTS}))\\)\\s*$`, "i");
const SKIPPED_MARK = "*Pominięte zdjęcie (";
const SKIPPED_RE = /^\s*\*Pominięte zdjęcie \([^)\n]*\): (.+)\*\s*$/;

/** Linia zapisana przez {@link withZipImages} → osadzenie z aplikacji i nazwa pliku w paczce; `null` — zwykły tekst. */
function readLine(line: string): { embed: string; file: string | null } | null {
  const link = LINK_RE.exec(line);
  if (link) return { embed: `![[${ATTACH_DIR}/${link[2]}${sizeOf(link[1])}]]`, file: link[2] };
  const skipped = SKIPPED_RE.exec(line);
  if (skipped) return { embed: `![[${ATTACH_DIR}/${skipped[1]}]]`, file: null };
  const target = embedLineTarget(line);
  // Osadzenie w postaci z aplikacji: plik z folderu na dysku (F-1).
  if (target !== null && imageEmbedRef(target)) return { embed: line, file: target.split("|")[0].trim().slice(ATTACH_DIR.length + 1) };
  return null;
}

/**
 * Odwrotność {@link withZipImages}: treść jak w aplikacji i nazwy plików zdjęć do dołączenia do notatki. Sekcja galerii
 * znika z treści tylko wtedy, gdy po znaczniku nie ma nic poza zdjęciami. Bloki kodu zostają nietknięte.
 */
export function restoreZipImages(content: string): { content: string; files: string[] } {
  if (![ATTACH_DIR, IMAGES_MARKER, SKIPPED_MARK].some((mark) => content.includes(mark))) return { content, files: [] };
  let lines = content.split("\n");
  const files = new Set<string>();

  let gallery: ReturnType<typeof readLine>[] = [];
  const at = lines.map((l) => l.trim()).lastIndexOf(IMAGES_MARKER);
  if (at >= 0) {
    const tail = lines.slice(at + 1).filter((l) => l.trim() !== "").map(readLine);
    if (tail.length && tail.every((r) => r !== null)) { gallery = tail; lines = lines.slice(0, at); }
  }

  const read = lines.map(readLine);
  // Te same bloki kodu co w aplikacji: linia liczy się tylko tam, gdzie czytnik uznałby ją za osadzenie obrazu.
  const targets = embedLineTargets(lines.map((l, i) => read[i]?.embed ?? l));
  const body = lines.map((l, i) => {
    const r = read[i];
    const target = targets[i];
    if (!r || target === null || !imageEmbedRef(target)) return l;
    if (r.file) files.add(r.file);
    return r.embed;
  }).join("\n").trim();
  for (const r of gallery) if (r?.file) files.add(r.file);
  return { content: body, files: [...files] };
}
