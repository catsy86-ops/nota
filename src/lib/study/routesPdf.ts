import { PDF_TYPE } from "@/lib/pdfType";
import { PdfWriter, pdfFileName } from "./pdfWriter";
import { WALL_ORDER_HINT, type RoutesDoc } from "./wallPhotos";

/** „Trasy przed zakryciem” dla klienta (E7): pomieszczenie po pomieszczeniu, ściana po ścianie. */

export const routesPdfName = (site: string) => pdfFileName("Trasy przed zakryciem", site);

export const ROUTES_NOTICE = "Zdjęcia zrobiono przed zakryciem przewodów. Przed wierceniem sprawdź miejsce wykrywaczem przewodów.";
/** Dłuższy bok zdjęcia w PDF: przy szerokości ok. 9 cm to ponad 300 punktów na cal, a pamięci starcza na słabszym telefonie. */
export const ROUTES_PHOTO_MAX_SIDE = 1200;
/** Nagłówek pomieszczenia razem z pierwszym rzędem zdjęć. */
const ROOM_BLOCK_MM = 84;

/** `images`: klucz zdjęcia → data URL; brakujące (plik na innym urządzeniu) dostają wiersz zamiast obrazu. */
export async function buildRoutesPdf(d: RoutesDoc, opts: { company: string; images: ReadonlyMap<string, string> }): Promise<Blob> {
  const w = await PdfWriter.create();
  w.header(opts.company, "Trasy przewodów przed zakryciem");
  w.line(d.site, PDF_TYPE.heading, "bold");
  if (d.address) w.line(`Adres: ${d.address}`);
  w.line(`Data dokumentu: ${d.date}`);
  w.gap(2);
  w.line(`${ROUTES_NOTICE} ${WALL_ORDER_HINT}`, PDF_TYPE.small);
  for (const r of d.rooms) {
    const photos = r.photos.flatMap((p) => { const dataUrl = opts.images.get(p.ref); return dataUrl ? [{ dataUrl, caption: p.caption }] : []; });
    const absent = r.photos.filter((p) => !opts.images.has(p.ref));
    if (photos.length > 0) w.ensure(ROOM_BLOCK_MM);
    w.heading(r.name);
    if (r.noRoutes) w.line(`Bez przewodów: ${r.noRoutes}`);
    if (r.missing) w.line(`Brak zdjęcia: ${r.missing}`);
    if (r.left) w.line(`Zdjęcia poza tym dokumentem: ${r.left}`);
    for (const p of absent) w.line(`${p.caption}: pliku zdjęcia nie ma w tym dokumencie`);
    if (photos.length > 0) { w.gap(1); w.photos(photos); }
  }
  return w.finish();
}
