import { stripImageMetadata } from "@/lib/imageMetadata";
import { bytesToDataUrl, imageStore } from "@/lib/imageStore";
import { safeLine } from "@/lib/safeText";
import { getCompanyLogo } from "./companyLogo";
import { addPdfFonts, PDF_FONT, PDF_MARGIN_MM, PDF_TYPE } from "@/lib/pdfType";

/**
 * Wspólny zapis PDF dla protokołu i raportu (P2.5): jsPDF ładowany leniwie, polskie znaki z czcionki
 * Barlow Condensed (`public/fonts/protokol-*.ttf`, OFL — wbudowane fonty jsPDF ich nie mają),
 * łamanie wierszy, numery stron, siatka zdjęć 2×3 i pola na podpisy.
 */

const PAGE_W = 210;
const PAGE_H = 297;
const MARGIN = PDF_MARGIN_MM;
const CONTENT_W = PAGE_W - MARGIN * 2;
const BOTTOM = PAGE_H - 18;
const FONT_ID = PDF_FONT;
/** Odstęp między nazwą firmy a tytułem: `line` przesuwa o własny rozmiar pisma, a tytuł jest prawie dwa razy wyższy. */
const HEADER_GAP = 2.5;
/** Największe logo firmy na górze dokumentu (mm). */
const LOGO_W = 50;
const LOGO_H = 16;
/** Zdjęcia na stronie: 2 w rzędzie, 3 rzędy. */
export const PDF_PHOTOS_PER_PAGE = 6;

/**
 * Znaki, które ma czcionka dokumentów (obie wagi `public/fonts/protokol-*.ttf`), jako zakresy [od, do]. Zgodność z plikami
 * pilnuje `pdfWriter.test.ts`; po przebudowie czcionki popraw listę.
 */
export const PDF_FONT_RANGES: readonly (readonly [number, number])[] = [
  [0x20, 0x7e], [0xa0, 0x113], [0x116, 0x12b], [0x12d, 0x131], [0x133, 0x137], [0x139, 0x13e], [0x140, 0x148], [0x14a, 0x14d],
  [0x14f, 0x17e], [0x18f, 0x18f], [0x192, 0x192], [0x1a0, 0x1a1], [0x1af, 0x1b0], [0x1cd, 0x1ce], [0x1d4, 0x1d4], [0x1e5, 0x1e5],
  [0x1e7, 0x1e7], [0x1e9, 0x1e9], [0x1ef, 0x1ef], [0x1ff, 0x1ff], [0x218, 0x21b], [0x21f, 0x21f], [0x228, 0x229], [0x237, 0x237],
  [0x259, 0x259], [0x292, 0x292], [0x2bb, 0x2bc], [0x2c6, 0x2c7], [0x2c9, 0x2c9], [0x2da, 0x2da], [0x2dc, 0x2dd], [0x300, 0x301],
  [0x303, 0x304], [0x308, 0x309], [0x323, 0x323], [0x1e80, 0x1e85], [0x1ef2, 0x1ef9], [0x2013, 0x2014], [0x2018, 0x201a],
  [0x201c, 0x201e], [0x2020, 0x2020], [0x2022, 0x2022], [0x2026, 0x2026], [0x2032, 0x2033], [0x2039, 0x203a], [0x2044, 0x2044],
  [0x20a3, 0x20a3], [0x20ac, 0x20ac], [0x20ba, 0x20ba], [0x20bd, 0x20bd], [0x2113, 0x2113], [0x2122, 0x2122], [0x2212, 0x2212],
  [0x2215, 0x2215],
];

/** Znak do wydruku bez zamiany; koniec wiersza zostaje, bo dzieli na nim jsPDF. */
const printable = (ch: string): boolean => {
  if (ch === "\n" || ch === "\r") return true;
  const code = ch.codePointAt(0) ?? 0;
  return PDF_FONT_RANGES.some(([from, to]) => code >= from && code <= to);
};

/** Odpowiedniki o tym samym znaczeniu: „≤” to nadal „mniejsze lub równe”, „✓” wygląda jak odhaczona pozycja protokołu odbioru. */
const PDF_REPLACEMENTS: ReadonlyMap<string, string> = new Map([
  ...[..."→⟶➔➜➡"].map((ch) => [ch, "->"] as const), ["←", "<-"], ["↔", "<->"], ["⇒", "=>"], ["⇔", "<=>"], ["↑", "(w górę)"], ["↓", "(w dół)"],
  ...[..."✓✔✅☑☒"].map((ch) => [ch, "[x]"] as const), ...[..."✗✘❌"].map((ch) => [ch, "[nie]"] as const), ["☐", "[ ]"], ["⚠", "(!)"],
  ["≤", "<="], ["≥", ">="], ["≠", "=/="], ...[..."≈≃≅∼"].map((ch) => [ch, "~"] as const), ["‰", "/1000"], ["∞", "nieskończoność"], ["√", "pierwiastek z "],
  ["⌀", "Ø"], ["∅", "Ø"], ["㎡", "m²"], ["㎥", "m³"], ["№", "nr"],
  ["Ω", "om"], ["Δ", "d"], ["∆", "d"], ["μ", "µ"], ["Σ", "suma "], ["∑", "suma "], ["α", "alfa"], ["β", "beta"], ["γ", "gamma"], ["δ", "delta"],
  ["η", "eta"], ["θ", "teta"], ["λ", "lambda"], ["π", "pi"], ["ρ", "ro"], ["φ", "fi"], ["ϕ", "fi"], ["Φ", "fi"], ["ω", "omega"],
  ...[..."‐‑‒"].map((ch) => [ch, "-"] as const), ["―", "—"], ...[..."⋅∙‧"].map((ch) => [ch, "·"] as const), ...[..."●▪■"].map((ch) => [ch, "•"] as const),
  // Spacja nierozdzielająca (też wąska, np. w kwotach) ma nadal nie łamać wiersza.
  ["\u202f", "\u00a0"], ["\u2007", "\u00a0"],
]);

const OHM_PREFIX: Readonly<Record<string, string>> = { k: "kilo", K: "kilo", M: "mega", G: "giga", m: "mili", "µ": "mikro", "μ": "mikro" };

function replaceUnprintable(ch: string): string {
  const known = PDF_REPLACEMENTS.get(ch);
  if (known !== undefined) return known;
  if (/[\p{Cc}\p{Z}]/u.test(ch)) return " ";
  // Niewidoczne (łączniki, kierunek tekstu, znaki łączące) i ozdobne (emoji).
  if (/[\p{Cf}\p{M}\p{Extended_Pictographic}\p{Emoji_Modifier}\p{Regional_Indicator}]/u.test(ch)) return "";
  // „₂” → „2”, „ﬁ” → „fi”; litera z nieznanym akcentem → bez akcentu.
  const plain = ch.normalize("NFKD");
  const parts = [...(/\p{L}/u.test(ch) ? plain.replace(/\p{M}/gu, "") : plain)];
  return parts.length > 0 && parts.every(printable) ? parts.join("") : "?";
}

/**
 * Tekst do PDF: znaki spoza czcionki zamienione na czytelne odpowiedniki, reszta bez zmian. jsPDF ucina napis na pierwszym
 * znaku bez glifu („6 bar → 5,9 bar” dawało „6 bar ”), więc „?” zamiast nieznanej litery ratuje też resztę wiersza.
 */
export function pdfText(text: string): string {
  const s = text.normalize("NFC");
  if ([...s].every(printable)) return s;
  const prepared = s
    // „5kΩ” → „5 kiloom”, „Ωm” → „om·m”: samo „kom” i „omm” nie byłyby jednostką.
    .replace(/(^|[^\p{L}])([kKMGmµμ]?)Ω(m?)/gu, (_, before: string, prefix: string, metre: string) =>
      `${before}${/\d/.test(before) ? " " : ""}${prefix ? OHM_PREFIX[prefix] : ""}om${metre ? "·m" : ""}`)
    // „10⁻³” → „10^−3”, „2⅜” → „2 3⁄8”: bez znaku i odstępu wyszłaby inna liczba.
    .replace(/[⁰¹²³⁴-⁹⁺⁻]+/g, (run) => ([...run].every(printable) ? run : `^${run.normalize("NFKD")}`))
    .replace(/(\d)(?=[\u2150-\u215e])/g, "$1 ");
  return [...prepared].map((ch) => (printable(ch) ? ch : replaceUnprintable(ch))).join("");
}

export interface PdfColumn {
  header: string;
  /** Szerokość względna kolumny (skalowana do szerokości treści). */
  width: number;
  align?: "left" | "right";
}

export interface PdfPhoto {
  dataUrl: string;
  caption: string;
}

/** Ile zdjęć przypada na kolejne strony: po `PDF_PHOTOS_PER_PAGE`, reszta na ostatniej. */
export function photoPages(count: number): number[] {
  const pages: number[] = [];
  for (let left = count; left > 0; left -= PDF_PHOTOS_PER_PAGE) pages.push(Math.min(PDF_PHOTOS_PER_PAGE, left));
  return pages;
}

/** Nazwa pliku PDF: bez znaków, które źle znoszą systemy plików, z ograniczeniem długości. */
export function pdfFileName(prefix: string, subject: string): string {
  const clean = safeLine(subject.replace(/[\\/:*?"<>|]+/g, " ")).slice(0, 60) || "budowa";
  return `${prefix} - ${clean}.pdf`;
}

/**
 * B2.6 planu końcowego: dopisek do komunikatu po PDF, gdy część zdjęć nie weszła — brak pliku na tym urządzeniu (zdjęcie
 * ponad 2 MB zostaje na telefonie, który je zrobił) albo limit zdjęć w PDF. `undefined` — nic nie pominięto.
 */
export function skippedPhotosNote(missing: number, overLimit: number): string | undefined {
  const parts = [
    ...(missing > 0 ? [`${missing} ${missing === 1 ? "zdjęcia nie ma" : "zdjęć nie ma"} na tym urządzeniu`] : []),
    ...(overLimit > 0 ? [`${overLimit} ponad limit PDF (są w paczce ZIP)`] : []),
  ];
  return parts.length ? `Pominięto: ${parts.join(", ")}.` : undefined;
}

/** Bajty z magazynu jako data URL (do `addImage`), bez metadanych: jsPDF osadza JPEG bajt w bajt, razem z GPS aparatu. */
export const blobToDataUrl = (blob: Blob) => new Promise<string>((resolve, reject) => {
  const r = new FileReader();
  r.onload = () => resolve(bytesToDataUrl(stripImageMetadata(new Uint8Array(r.result as ArrayBuffer)).buffer, blob.type));
  r.onerror = () => reject(r.error);
  r.readAsArrayBuffer(blob);
});

/**
 * P2.4/H3.5: obraz podpisu klienta z magazynu jako data URL — tylko PNG/JPEG (klucz z innego urządzenia
 * może wskazywać dowolne bajty). `undefined` = brak podpisu albo obraz jeszcze nie dotarł na to urządzenie.
 */
export async function signatureDataUrl(sig: { image: string } | null | undefined): Promise<string | undefined> {
  const rec = sig ? await imageStore.get(sig.image) : undefined;
  const type = rec ? signatureImageType(new Uint8Array(rec.bytes)) : null;
  return rec && type ? blobToDataUrl(new Blob([rec.bytes], { type })) : undefined;
}

/** Podpis z pola to mały PNG; większe pliki i obrazy ponad 4000 px (bomba dekompresji) odpadają. */
const SIGNATURE_MAX_BYTES = 2 * 1024 * 1024;
const SIGNATURE_MAX_PX = 4000;

/**
 * Rodzaj obrazu podpisu z bajtów, nie z zapisanego typu (ten przychodzi z innego urządzenia) — przegląd
 * bezpieczeństwa H3.5 L3. PNG: wymiary z nagłówka IHDR; JPEG trafia do PDF bez dekodowania.
 */
export function signatureImageType(b: Uint8Array): "image/png" | "image/jpeg" | null {
  if (b.byteLength > SIGNATURE_MAX_BYTES || b.byteLength < 24) return null;
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b[0] !== 0x89 || b[1] !== 0x50 || b[2] !== 0x4e || b[3] !== 0x47) return null;
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const w = dv.getUint32(16), h = dv.getUint32(20);
  return w > 0 && h > 0 && w <= SIGNATURE_MAX_PX && h <= SIGNATURE_MAX_PX ? "image/png" : null;
}

type JsPdf = InstanceType<typeof import("jspdf").default>;

/** Napisy, które dokłada sam zapis PDF; inny język dokumentu podaje `docPdfWords` (`docLang.ts`). */
interface PdfWords { signedBy: string; date: string; page: string; of: string; photoFailed: string }
const PL_WORDS: PdfWords = { signedBy: "Podpisał", date: "Data", page: "Strona", of: "z", photoFailed: "zdjęcia nie udało się wczytać" };

export class PdfWriter {
  readonly doc: JsPdf;
  y = MARGIN;

  private constructor(doc: JsPdf, private readonly words: PdfWords) {
    this.doc = doc;
  }

  /** Nowy dokument A4 z obiema wagami czcionki. */
  static async create(words: PdfWords = PL_WORDS): Promise<PdfWriter> {
    const { default: jsPDF } = await import("jspdf");
    const doc = new jsPDF({ unit: "mm", format: "a4" });
    await addPdfFonts(doc);
    return new PdfWriter(doc, words);
  }

  ensure(h: number) {
    if (this.y + h > BOTTOM) { this.doc.addPage(); this.y = MARGIN; }
  }

  /** Każdy napis na stronie idzie tędy: `doc.text` wołany wprost urywa go na pierwszym znaku spoza czcionki. */
  private put(text: string, x: number, y: number, align?: "right") {
    this.doc.text(pdfText(text), x, y, align ? { align } : undefined);
  }

  /** Łamie to, co naprawdę trafi na stronę: odpowiednik bywa szerszy od znaku („Ω” → „om”). */
  private wrap(text: string, width: number): string[] {
    return this.doc.splitTextToSize(pdfText(text), width) as string[];
  }

  /** Logo firmy przy lewym marginesie, nad nazwą; bez logo albo przy uszkodzonym obrazie nic się nie przesuwa. */
  private logo() {
    const url = getCompanyLogo();
    if (!url) return;
    try {
      const { width, height } = this.doc.getImageProperties(url);
      const k = Math.min(LOGO_W / width, LOGO_H / height);
      // `y` to linia pierwszego wiersza pisma, więc obraz zaczyna się trochę wyżej.
      const top = this.y - 5;
      this.doc.addImage(url, MARGIN, top, width * k, height * k);
      this.y = top + height * k + 9;
    } catch {
      // Dokument bez logo jest lepszy niż brak dokumentu.
    }
  }

  /** Początek dokumentu: logo, nazwa firmy (pusta = bez niej), pod nią wiersze danych z `companyHeader`, odstęp i tytuł. */
  header(company: string, title: string) {
    this.logo();
    const [name, ...rest] = company.trim().split("\n");
    if (name) {
      this.line(name, PDF_TYPE.table, "bold");
      for (const l of rest) { this.gap(0.5); this.line(l, PDF_TYPE.small); }
      if (rest.length > 0) this.gap(3);
      this.gap(HEADER_GAP);
    }
    this.line(title, PDF_TYPE.title, "bold");
  }

  line(text: string, size: number = PDF_TYPE.body, style: "normal" | "bold" = "normal", indent = 0) {
    const { doc } = this;
    doc.setFont(FONT_ID, style);
    doc.setFontSize(size);
    const lines = this.wrap(text, CONTENT_W - indent);
    for (const l of lines) {
      this.ensure(size * 0.45);
      this.put(l, MARGIN + indent, this.y);
      this.y += size * 0.45;
    }
  }

  gap(mm = 3) { this.y += mm; }

  heading(text: string) {
    this.gap(3);
    this.ensure(10);
    this.line(text, PDF_TYPE.heading, "bold");
    this.gap(1);
  }

  /**
   * Tabela (wycena, plan wycen i klientów 3.4): kolumny o szerokościach względnych (rozciągane na całą szerokość treści),
   * nagłówek pogrubiony z linią, długie komórki łamane na kilka wierszy, cienka linia pod każdym wierszem. Po przejściu
   * na nową stronę nagłówek jest powtarzany; wiersz nigdy nie jest dzielony między strony.
   */
  table(cols: PdfColumn[], rows: string[][], size: number = PDF_TYPE.table) {
    const { doc } = this;
    const sum = cols.reduce((a, c) => a + c.width, 0) || 1;
    const widths = cols.map((c) => (c.width / sum) * CONTENT_W);
    const lh = size * 0.45;
    const draw = (cells: string[], bold: boolean) => {
      doc.setFont(FONT_ID, bold ? "bold" : "normal");
      doc.setFontSize(size);
      const wrapped = cells.map((t, i) => this.wrap(t, widths[i] - 2));
      const height = Math.max(1, ...wrapped.map((l) => l.length)) * lh;
      if (this.y + height + 2 > BOTTOM) {
        doc.addPage();
        this.y = MARGIN;
        if (!bold) { draw(cols.map((c) => c.header), true); doc.setFont(FONT_ID, "normal"); doc.setFontSize(size); }
      }
      let x = MARGIN;
      wrapped.forEach((lines, i) => {
        const right = cols[i].align === "right";
        lines.forEach((l, k) => this.put(l, right ? x + widths[i] - 1 : x + 1, this.y + k * lh, right ? "right" : undefined));
        x += widths[i];
      });
      // `y` to linia pisma: kreska tuż pod ostatnim wierszem komórki, a następna linia pisma o wiersz niżej — inaczej
      // kreska przecinała tekst kolejnego wiersza.
      this.y += height - lh + 1.6;
      doc.setDrawColor(bold ? 60 : 200);
      doc.setLineWidth(bold ? 0.3 : 0.1);
      doc.line(MARGIN, this.y, MARGIN + CONTENT_W, this.y);
      this.y += lh + 0.9;
    };
    draw(cols.map((c) => c.header), true);
    for (const r of rows) draw(r, false);
  }

  /** Wiersz „etykieta ... kwota”: etykieta przy lewym marginesie, wartość wyrównana do prawego (podsumowanie wyceny). */
  keyValue(label: string, value: string, size: number = PDF_TYPE.body, style: "normal" | "bold" = "normal") {
    const { doc } = this;
    this.ensure(size * 0.45 + 1);
    doc.setFont(FONT_ID, style);
    doc.setFontSize(size);
    this.put(label, MARGIN, this.y);
    this.put(value, PAGE_W - MARGIN, this.y, "right");
    this.y += size * 0.45 + 0.8;
  }

  /**
   * Strony umowy obok siebie: wykonawca po lewej, klient po prawej. Pierwszy wiersz kolumny to nazwa (pogrubiona);
   * pusta kolumna znika, a druga zajmuje jej miejsce.
   */
  parties(columns: { label: string; lines: string[] }[]) {
    const shown = columns.filter((c) => c.lines.length > 0);
    if (shown.length === 0) return;
    const { doc } = this;
    const gapX = 8;
    const colW = (CONTENT_W - gapX) / 2;
    const lh = PDF_TYPE.body * 0.45;
    const wrapped = shown.map((c) => c.lines.flatMap((l, i) => {
      doc.setFont(FONT_ID, i === 0 ? "bold" : "normal");
      doc.setFontSize(PDF_TYPE.body);
      return this.wrap(l, colW).map((text) => ({ text, bold: i === 0 }));
    }));
    const height = lh * (1 + Math.max(...wrapped.map((c) => c.length)));
    this.gap(3);
    this.ensure(height);
    shown.forEach((c, k) => {
      const x = MARGIN + k * (colW + gapX);
      doc.setFont(FONT_ID, "normal");
      doc.setFontSize(PDF_TYPE.small);
      this.put(c.label, x, this.y);
      doc.setFontSize(PDF_TYPE.body);
      wrapped[k].forEach((l, i) => {
        doc.setFont(FONT_ID, l.bold ? "bold" : "normal");
        this.put(l.text, x, this.y + (i + 1) * lh);
      });
    });
    this.y += height + 3;
  }

  /** Kwota, której szuka klient: gruba kreska, etykieta i wartość największym pismem dokumentu. */
  total(label: string, value: string) {
    const { doc } = this;
    this.ensure(14);
    this.gap(1);
    doc.setDrawColor(60);
    doc.setLineWidth(0.6);
    doc.line(MARGIN, this.y, MARGIN + CONTENT_W, this.y);
    this.y += PDF_TYPE.title * 0.45;
    doc.setFont(FONT_ID, "bold");
    doc.setFontSize(PDF_TYPE.subtitle);
    this.put(label, MARGIN, this.y);
    doc.setFontSize(PDF_TYPE.title);
    this.put(value, PAGE_W - MARGIN, this.y, "right");
    this.y += PDF_TYPE.title * 0.45;
  }

  /** Zdjęcia 2×3 z podpisami; kolejna strona co `PDF_PHOTOS_PER_PAGE`. */
  photos(list: PdfPhoto[]) {
    const { doc } = this;
    const colW = (CONTENT_W - 6) / 2;
    const cellH = 62;
    let slot = 0;
    for (const p of list) {
      const col = slot % 2;
      if (col === 0) {
        if (slot > 0 && slot % PDF_PHOTOS_PER_PAGE === 0) { doc.addPage(); this.y = MARGIN; }
        else this.ensure(cellH + 6);
      }
      const x = MARGIN + col * (colW + 6);
      try {
        const props = doc.getImageProperties(p.dataUrl);
        const ratio = props.height / props.width;
        let w = colW, h = colW * ratio;
        if (h > cellH - 8) { h = cellH - 8; w = h / ratio; }
        doc.addImage(p.dataUrl, x, this.y, w, h);
      } catch {
        doc.setFont(FONT_ID, "normal");
        doc.setFontSize(PDF_TYPE.small);
        this.put(`(${this.words.photoFailed})`, x, this.y + 5);
      }
      doc.setFont(FONT_ID, "normal");
      doc.setFontSize(PDF_TYPE.small);
      this.put(this.wrap(p.caption, colW)[0], x, this.y + cellH - 3);
      slot += 1;
      if (col === 1) this.y += cellH + 4;
    }
    if (slot % 2 === 1) this.y += cellH + 4;
  }

  /** Miniatury 4 w rzędzie z krótkim podpisem (P2.4 dziennik budowy); rząd nie dzieli się między strony. */
  thumbnails(list: PdfPhoto[]) {
    const { doc } = this;
    const cols = 4, gapX = 3;
    const colW = (CONTENT_W - gapX * (cols - 1)) / cols;
    const imgH = colW * 0.75, cellH = imgH + 5;
    list.forEach((p, i) => {
      const col = i % cols;
      if (col === 0) this.ensure(cellH + 1);
      const x = MARGIN + col * (colW + gapX);
      try {
        const props = doc.getImageProperties(p.dataUrl);
        const ratio = props.height / props.width;
        let w = colW, h = colW * ratio;
        if (h > imgH) { h = imgH; w = h / ratio; }
        doc.addImage(p.dataUrl, x, this.y, w, h);
      } catch {
        doc.setFont(FONT_ID, "normal");
        doc.setFontSize(PDF_TYPE.small);
        this.put("(brak zdjęcia)", x, this.y + 4);
      }
      doc.setFont(FONT_ID, "normal");
      doc.setFontSize(PDF_TYPE.small);
      if (p.caption) this.put(this.wrap(p.caption, colW)[0], x, this.y + imgH + 3.5);
      if (col === cols - 1 || i === list.length - 1) this.y += cellH + 1;
    });
  }

  /**
   * Pola na podpisy na końcu dokumentu. `signed` (P2.4) wstawia obraz podpisu nad drugą linią
   * z imieniem i datą pod spodem; bez niego obie linie zostają puste do podpisu długopisem.
   */
  signatures(labels: [string, string], signed?: { dataUrl?: string; caption: string }) {
    const { doc } = this;
    const blank = "____________________________";
    const first = `${labels[0]}: ${blank}          ${labels[1]}: `;
    this.ensure(signed ? 56 : 40);
    this.gap(8);
    if (signed?.dataUrl) {
      const boxW = 60, boxH = 24;
      // Obraz zaczyna się tam, gdzie linia drugiego podpisu (ta sama czcionka co `line` niżej).
      doc.setFont(FONT_ID, "normal");
      doc.setFontSize(PDF_TYPE.body);
      const x = Math.min(MARGIN + doc.getTextWidth(pdfText(first)), MARGIN + CONTENT_W - boxW);
      try {
        const props = doc.getImageProperties(signed.dataUrl);
        const ratio = props.height / props.width;
        let w = boxW, h = boxW * ratio;
        if (h > boxH) { h = boxH; w = h / ratio; }
        doc.addImage(signed.dataUrl, x, this.y + boxH - h, w, h);
      } catch {
        // Uszkodzony obraz: zostaje pusta linia, imię i data niżej i tak są.
      }
      this.y += boxH + 1;
    }
    this.line(`${first}${blank}`, 10);
    this.gap(2);
    this.line(signed ? `${this.words.signedBy}: ${signed.caption}` : `${this.words.date}: ____________________`, 10);
  }

  /** Numery stron, opcjonalna stopka po lewej (np. odcisk dokumentu) i zwrot pliku. */
  finish(footer?: string): Blob {
    const { doc } = this;
    const total = doc.getNumberOfPages();
    for (let p = 1; p <= total; p++) {
      doc.setPage(p);
      doc.setFont(FONT_ID, "normal");
      doc.setFontSize(PDF_TYPE.small);
      this.put(`${this.words.page} ${p} ${this.words.of} ${total}`, PAGE_W - MARGIN, PAGE_H - 8, "right");
      if (footer) this.put(footer, MARGIN, PAGE_H - 8);
    }
    return doc.output("blob");
  }
}

/** Udostępnia plik przez systemowy arkusz (Web Share), a bez niego pobiera. */
export async function sharePdf(blob: Blob, name: string): Promise<"shared" | "downloaded" | "cancelled"> {
  const file = new File([blob], name, { type: "application/pdf" });
  const nav = typeof navigator !== "undefined" ? navigator : undefined;
  if (nav?.canShare?.({ files: [file] }) && nav.share) {
    try {
      await nav.share({ files: [file], title: name });
      return "shared";
    } catch (e) {
      if ((e as Error).name === "AbortError") return "cancelled";
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return "downloaded";
}
