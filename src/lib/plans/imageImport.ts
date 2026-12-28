import { imageStore } from "@/lib/imageStore";
import { fitWithin } from "@/lib/imagePrepare";
import { PLAN_PDF_BYTES_MAX, PLAN_PDF_PAGES_MAX, type PlanImage } from "./model";
import { sniffVector, VECTOR_HEAD_BYTES, type VectorKind } from "./vectorSniff";
import { sniffImage } from "@/lib/imageHeader";
import { checkPlanFile, IMPORT_ERROR_TEXT, type ImportError } from "./imageSniff";
import { PLAN_SYNC_MAX_BYTES } from "./planRefs";
import { PAPER } from "@/lib/paint/colors";

/**
 * Import zrzutu planu (przeglądarka: `createImageBitmap`, płótno). Oryginał zapisujemy bez zmian —
 * pomiary są w jego układzie. Kopia robocza powstaje, gdy oryginał ma ponad 2 MB albo dłuższy bok
 * ponad 4096 px: mieści się w limitach płótna telefonów i jedzie do innych urządzeń (D3). Nie przez
 * `prepareImage` — ten zawsze koduje do JPEG, a JPEG rozmywa cienkie linie i drobny tekst planu.
 */

/** Dłuższy bok kopii roboczej i limit pikseli (płótno na iOS/Androidzie ok. 16 MP). */
const WORK_SIDE_MAX = 4096;
const WORK_PIXELS_MAX = 16_000_000;
/** Ile bajtów nagłówka czytamy przed dekodowaniem (JPEG z dużym EXIF ma wymiary dalej). */
const HEAD_BYTES = 64 * 1024;

export interface ImportedPlan {
  image: PlanImage;
  work?: PlanImage;
  /** Adres podglądu (obiekt URL) — wołający zwalnia go `URL.revokeObjectURL`. */
  previewUrl: string;
}

/** Kod błędu importu: obraz (`imageSniff`), zapis, rysunek, którego nie otwieramy (DWG, DXF), i PDF (P3 planu końcowego). */
export type PlanImportCode = ImportError | "decode" | "storage" | Exclude<VectorKind, "pdf">
  | "pdf-size" | "pdf-pages" | "pdf-webview" | "dxf-size" | "dxf-invalid" | "dxf-empty" | "pdf-password" | "pdf-invalid" | "pdf-engine" | "pdf-timeout" | "pdf-render";

const PDF_EXPORT_HINT = "wyeksportuj z DWG FastView tylko potrzebne arkusze";

/** Jeden tekst na kod — dialog pokazuje `message` tylko tego błędu (nigdy surowego błędu przeglądarki, np. po angielsku). */
export const PLAN_IMPORT_TEXT: Record<PlanImportCode, string> = {
  ...IMPORT_ERROR_TEXT,
  decode: "Nie udało się odczytać obrazu — plik może być uszkodzony.",
  storage: "Brak miejsca na urządzeniu — usuń stare analizy albo zdjęcia i spróbuj ponownie.",
  dwg: "To plik DWG — NOTKI go nie otwierają. Zapisz go jako PDF w DWG FastView (Eksport → PDF) albo przekonwertuj na DXF w ODA File Converter i dodaj ten plik.",
  dxf: "DXF otwiera się bezpośrednio — ten komunikat nie powinien się pojawić.",
  "dxf-size": "Plik DXF jest większy niż 80 MB — zapisz w nim tylko potrzebne arkusze albo wyeksportuj PDF.",
  "dxf-invalid": "To nie jest poprawny DXF tekstowy albo plik jest uszkodzony.",
  "dxf-empty": "W pliku DXF nie ma rysunku w modelu (może jest tylko w arkuszu papieru) — wyeksportuj PDF w DWG FastView.",
  "dxf-binary": "To binarny DXF — zapisz rysunek jako DXF tekstowy (ASCII) albo wyeksportuj go do PDF.",
  "pdf-size": `PDF jest większy niż ${PLAN_PDF_BYTES_MAX / 1024 / 1024} MB — ${PDF_EXPORT_HINT}.`,
  "pdf-pages": `PDF ma więcej niż ${PLAN_PDF_PAGES_MAX} stron — ${PDF_EXPORT_HINT}.`,
  "pdf-webview": "Ta wersja przeglądarki systemu (Android WebView) jest za stara na PDF — zaktualizuj „Android System WebView” w Sklepie Play albo wyeksportuj plan z DWG FastView jako PNG.",
  "pdf-password": "PDF jest chroniony hasłem. Zapisz go bez hasła (np. Drukuj → Zapisz jako PDF) i dodaj ponownie.",
  "pdf-invalid": "To nie jest poprawny PDF albo plik jest uszkodzony.",
  "pdf-engine": "Nie udało się uruchomić czytnika PDF — sprawdź połączenie przy pierwszym użyciu i spróbuj ponownie.",
  "pdf-timeout": `Ten PDF jest zbyt złożony do otwarcia na tym urządzeniu — ${PDF_EXPORT_HINT} albo zapisz PDF ponownie.`,
  "pdf-render": "Nie udało się wyrenderować strony — za mało pamięci na urządzeniu.",
};

export class PlanImportError extends Error {
  constructor(readonly code: PlanImportCode) {
    super(PLAN_IMPORT_TEXT[code]);
  }
}

function canvasBlob(canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

/** Kopia robocza ≤ 2 MB: PNG (ostre linie), potem WebP, potem JPEG; przy dużym rysunku mniejszy bok. */
async function workCopy(bitmap: ImageBitmap): Promise<Blob | null> {
  let side = WORK_SIDE_MAX;
  const ratio = bitmap.width * bitmap.height / Math.max(bitmap.width, bitmap.height) ** 2;
  while (side * side * ratio > WORK_PIXELS_MAX) side = Math.floor(side * 0.9);
  for (let attempt = 0; attempt < 5; attempt++) {
    const { width, height } = fitWithin(bitmap.width, bitmap.height, side);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.fillStyle = PAPER;
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(bitmap, 0, 0, width, height);
    for (const [type, q] of [["image/png"], ["image/webp", 0.92], ["image/jpeg", 0.9]] as [string, number?][]) {
      const blob = await canvasBlob(canvas, type, q);
      // Przeglądarka bez kodera WebP zwraca PNG — wtedy typ się nie zgadza i próbujemy dalej.
      if (blob && blob.type === type && blob.size <= PLAN_SYNC_MAX_BYTES) return blob;
    }
    side = Math.floor(side * 0.75);
  }
  return null;
}

/**
 * Rodzaj pliku planu po bajtach. Obraz ma pierwszeństwo — PNG z metadanymi XMP może mieć „%PDF-” w treści; nieznany plik
 * idzie ścieżką obrazu, która zgłosi błąd `type`.
 */
export async function planFileKind(file: File): Promise<"image" | VectorKind> {
  const head = new Uint8Array(await file.slice(0, HEAD_BYTES).arrayBuffer());
  if (sniffImage(head)) return "image";
  return sniffVector(head.subarray(0, VECTOR_HEAD_BYTES)) ?? "image";
}

export async function importPlanFile(file: File): Promise<ImportedPlan> {
  const head = new Uint8Array(await file.slice(0, HEAD_BYTES).arrayBuffer());
  const checked = checkPlanFile(file.size, head);
  if ("error" in checked) throw new PlanImportError(checked.error);
  const { type } = checked.ok;
  // Bajty jako Blob o typie z sygnatury (nie z `file.type`), dopiero potem dekodowanie.
  return storePlanRaster(new Blob([await file.arrayBuffer()], { type }), type);
}

/**
 * Zapis sprawdzonego rastra planu: oryginał bez zmian i — przy dużym — kopia robocza. Wspólne dla zrzutu ekranu
 * i strony PDF wyrenderowanej do PNG (P3 planu końcowego).
 */
export async function storePlanRaster(bytes: Blob, type: PlanImage["type"]): Promise<ImportedPlan> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(bytes);
  } catch {
    throw new PlanImportError("decode");
  }
  try {
    // Wymiary z dekodowania (to, co widać) — zrzuty ekranu nie mają EXIF, ale zdjęcie z telefonu może mieć obrót.
    const w = bitmap.width, h = bitmap.height;
    let work: PlanImage | undefined;
    let ref: string;
    try {
      ref = await imageStore.putBlob(bytes);
      if (bytes.size > PLAN_SYNC_MAX_BYTES || Math.max(w, h) > WORK_SIDE_MAX) {
        const blob = await workCopy(bitmap);
        if (blob) {
          const dims = fitWithin(w, h, WORK_SIDE_MAX);
          const wb = await createImageBitmap(blob).catch(() => null);
          work = { ref: await imageStore.putBlob(blob), type: blob.type as PlanImage["type"], size: blob.size, w: wb?.width ?? dims.width, h: wb?.height ?? dims.height };
          wb?.close();
        }
      }
    } catch {
      throw new PlanImportError("storage");
    }
    return { image: { ref, type, size: bytes.size, w, h }, ...(work ? { work } : {}), previewUrl: URL.createObjectURL(bytes) };
  } finally {
    bitmap.close();
  }
}
