import type { jsPDF } from "jspdf";
import { bytesToDataUrl } from "@/lib/imageStore";
import { sameOriginFetch } from "@/lib/net/endpoints";

/**
 * W8.2: skala pisma dokumentów PDF (punkty) — jedna dla wyceny, faktury, protokołu, raportu, rozliczenia i eksportu
 * notatek. Stopnie odpowiadają rolom z druku przeglądarki i ekranu (`docs/typografia.md`): tytuł dokumentu ≈ `title-page`,
 * podtytuł i suma ≈ `title-section`, nagłówek sekcji ≈ `title-card`, treść ≈ tekst interfejsu, tabela i drobny
 * druk ≈ `ui-meta`. Nowy rozmiar w dokumencie = nowy stopień tutaj, nie liczba w miejscu wywołania.
 */
export const PDF_TYPE = {
  /** Nazwa dokumentu („Wycena”, „Faktura VAT”, „Protokół odbioru”). */
  title: 16,
  /** Numer dokumentu, suma do zapłaty. */
  subtitle: 12,
  /** Nagłówek sekcji („Pozycje”, „Uwagi”). */
  heading: 11,
  /** Zwykły tekst. */
  body: 10,
  /** Komórki tabel i wiersze drugorzędne. */
  table: 9,
  /** Podpisy zdjęć, stopka, skrót pliku. */
  small: 8,
} as const;

/** Margines strony A4 w milimetrach — ten sam co `@page` w druku (`styles/app/print.css`). */
export const PDF_MARGIN_MM = 15;

/** Czcionka dokumentów: Barlow Condensed (`public/fonts/protokol-*.ttf`, OFL; budowa: `scripts/build-pdf-font.mjs`) — wbudowane fonty jsPDF nie mają ą, ę, ł, ś, ż. */
export const PDF_FONT = "Protokol";

const FONT_FILES = [["protokol-regular.ttf", 400], ["protokol-bold.ttf", 700]] as const;

/** Bajty czcionki jako base64 dla jsPDF; `null`, gdy pliku nie ma albo serwer podstawił stronę zamiast niego. */
async function fontBase64(name: string): Promise<string | null> {
  try {
    const res = await sameOriginFetch(`/fonts/${name}`);
    if (!res.ok) return null;
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (bytes[0] !== 0 || bytes[1] !== 1 || bytes[2] !== 0 || bytes[3] !== 0) return null;
    return bytesToDataUrl(bytes.buffer, "font/ttf").split(",")[1];
  } catch {
    return null;
  }
}

/**
 * Rejestruje obie wagi `PDF_FONT` w dokumencie jsPDF. Pliki pobieramy sami: jsPDF robi to synchronicznym żądaniem,
 * które omija service workera, więc bez sieci PDF nie powstawał, choć czcionki leżały w pamięci telefonu.
 */
export async function addPdfFonts(doc: Pick<jsPDF, "addFont" | "addFileToVFS">): Promise<void> {
  const base = typeof location !== "undefined" ? location.origin : "http://localhost";
  const files = await Promise.all(FONT_FILES.map(([name]) => fontBase64(name)));
  FONT_FILES.forEach(([name, weight], i) => {
    const data = files[i];
    // Styl "normal" + waga 700, nie "bold" + 700: jsPDF skleja styl z wagą i zapisywał krój jako "boldbold",
    // więc `setFont(PDF_FONT, "bold")` go nie znajdował i pogrubienia szły czcionką zastępczą bez polskich znaków.
    if (data) {
      doc.addFileToVFS(name, data);
      doc.addFont(name, PDF_FONT, "normal", weight, "Identity-H");
    } else doc.addFont(new URL(`/fonts/${name}`, base), PDF_FONT, "normal", weight, "Identity-H");
  });
}
