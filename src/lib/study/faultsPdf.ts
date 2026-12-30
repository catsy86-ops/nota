import { dateDmy, dayKeyDmy } from "@/lib/dateFormat";
import { PDF_TYPE } from "@/lib/pdfType";
import { faultStageText, faultStatus, fixedFaults, openFaults } from "./faults";
import type { JournalEntry } from "./journalEntry";
import { imageStore, type StoredImage } from "@/lib/imageStore";
import { makeThumbnail } from "./photoShrink";
import { blobToDataUrl, PdfWriter, pdfFileName, type PdfPhoto } from "./pdfWriter";
import type { SiteInfo } from "./sites";

/** PR3 planu Pracy 2026-12-23: lista usterek budowy jako PDF, ze zdjęciami przed i po naprawie. */

/** Tyle zdjęć trafia do pliku (4 na „przed” i 4 na „po” przy usterce) — więcej robi PDF nie do wysłania z telefonu. */
const FAULT_PDF_PHOTOS = { each: 4, total: 80 } as const;

/** Dłuższy bok zdjęcia w pliku (D11): miniatura ma ok. 43 mm, więc 640 px to ponad 300 dpi i zapas na powiększenie. */
export const FAULT_PDF_PHOTO_MAX_SIDE = 640;

export const faultsPdfName = (site: string) => pdfFileName("Usterki", site);

interface FaultRow {
  no: number;
  title: string;
  meta: string;
  before: string[];
  after: string[];
}

/** Wiersze listy: otwarte od najstarszej, potem naprawione; numeracja wspólna. Klucze zdjęć w limicie. */
export function faultRows(journal: readonly JournalEntry[], siteId: string, today: string): { open: FaultRow[]; fixed: FaultRow[]; skipped: number } {
  let no = 0, left: number = FAULT_PDF_PHOTOS.total, skipped = 0;
  const take = (refs: readonly string[]) => {
    const got = refs.slice(0, Math.min(FAULT_PDF_PHOTOS.each, left));
    left -= got.length;
    skipped += refs.length - got.length;
    return got;
  };
  const row = (f: JournalEntry): FaultRow => ({
    no: ++no,
    title: f.text.trim().replace(/\s*\n\s*/g, " · ") || "bez opisu",
    meta: [
      `zgłoszona ${dateDmy(f.at)}`,
      f.resolved === undefined ? faultStageText(f) : `naprawiona ${dateDmy(f.resolved)}`,
      f.owner ? `odpowiedzialny: ${f.owner}` : null,
      f.due && f.resolved === undefined ? `termin: ${dayKeyDmy(f.due)}${faultStatus(f, today) === "overdue" ? " (po terminie)" : ""}` : null,
      f.solution?.trim() ? `jak: ${f.solution.trim()}` : null,
    ].filter(Boolean).join(" · "),
    before: take(f.images),
    after: take(f.after ?? []),
  });
  return { open: openFaults(journal, siteId).map(row), fixed: fixedFaults(journal, siteId).map(row), skipped };
}

type ReadImage = (ref: string) => Promise<Pick<StoredImage, "bytes" | "type"> | undefined>;

/**
 * Zdjęcia listy jako data URL, zmniejszone, po jednym naraz (80 zdjęć w pełnym rozmiarze to do 160 MB w pamięci).
 * Zdjęcie, którego nie trzeba albo nie da się zmniejszyć, idzie w oryginale; brakujące na tym urządzeniu albo nie do odczytania odpada.
 */
export async function faultPhotoUrls(
  rows: Pick<ReturnType<typeof faultRows>, "open" | "fixed">,
  read: ReadImage = (ref) => imageStore.get(ref),
  shrink: typeof makeThumbnail = makeThumbnail,
): Promise<Map<string, string>> {
  const photos = new Map<string, string>();
  for (const ref of [...rows.open, ...rows.fixed].flatMap((r) => [...r.before, ...r.after])) {
    const rec = await read(ref).catch(() => undefined);
    if (!rec) continue;
    const blob = new Blob([rec.bytes], { type: rec.type });
    photos.set(ref, await blobToDataUrl((await shrink(blob, FAULT_PDF_PHOTO_MAX_SIDE).catch(() => null)) ?? blob));
  }
  return photos;
}

/** Ile zdjęć usterek nie trafi do pliku: ponad limit albo bez bajtów na tym urządzeniu. */
export const missingFaultPhotos = (rows: ReturnType<typeof faultRows>, photos: ReadonlyMap<string, string>): number =>
  rows.skipped + [...rows.open, ...rows.fixed].flatMap((r) => [...r.before, ...r.after]).filter((ref) => !photos.has(ref)).length;

export async function buildFaultsPdf(site: Pick<SiteInfo, "name" | "address" | "investor">, rows: ReturnType<typeof faultRows>, opts: { company: string; photos: ReadonlyMap<string, string>; now: number }): Promise<Blob> {
  const w = await PdfWriter.create();
  w.header(opts.company, "Lista usterek");
  w.line(site.name, PDF_TYPE.heading, "bold");
  if (site.address) w.line(`Adres: ${site.address}`);
  if (site.investor) w.line(`Inwestor: ${site.investor}`);
  w.line(`Stan na ${dateDmy(opts.now)}: do naprawy ${rows.open.length}, naprawione ${rows.fixed.length}`);

  const missing = missingFaultPhotos(rows, opts.photos);
  if (missing > 0) w.line(`Zdjęcia, których nie ma w tym pliku: ${missing}`);

  const photos = (refs: readonly string[], label: string): PdfPhoto[] => refs.flatMap((ref) => { const dataUrl = opts.photos.get(ref); return dataUrl ? [{ dataUrl, caption: label }] : []; });
  const section = (title: string, list: readonly FaultRow[], empty: string) => {
    w.heading(title);
    if (list.length === 0) w.line(empty, PDF_TYPE.body, "normal", 2);
    for (const f of list) {
      w.line(`${f.no}. ${f.title}`, PDF_TYPE.body, "bold", 2);
      w.line(f.meta, PDF_TYPE.table, "normal", 6);
      const pics = [...photos(f.before, "przed"), ...photos(f.after, "po naprawie")];
      if (pics.length > 0) { w.gap(1); w.thumbnails(pics); }
      w.gap(1);
    }
  };
  section("Do naprawy", rows.open, "Brak otwartych usterek.");
  if (rows.fixed.length > 0) section("Naprawione", rows.fixed, "");
  return w.finish();
}
