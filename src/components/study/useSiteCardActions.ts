import { getJobs } from "@/lib/study/jobsStore";
import { dateLocal } from "@/lib/dateFormat";
import { useState } from "react";
import { toast } from "sonner";
import { shareOrCopy } from "@/lib/shareOrCopy";
import { haptic } from "@/lib/haptics";
import { pluralPl } from "@/lib/plural";
import { topicTitle } from "@/lib/study/content";
import { setSiteArchived, useSiteDirectory, type JournalEntry } from "@/lib/study/store";
import type { SiteInfo } from "@/lib/study/sites";
import { buildJournalReport, dayKeyOf } from "@/lib/study/report";
import { reportGeoStore } from "@/lib/study/reportPrefs";
import { downloadSiteZip } from "@/lib/study/siteZip";
import { PDF_PHOTO_SIDE, photoForPdf, shrinkSitePhotos } from "@/lib/study/photoShrink";
import { buildHandover, handoverText } from "@/lib/study/handover";
import { docDate, docLangOf, docName, docT } from "@/lib/study/docLang";
import { getSitePoints } from "@/lib/study/pointsStore";
import type { HandoverPdfPhoto } from "@/lib/study/handoverPdf";
import { dimensionsLine } from "@/lib/study/dimensions";
import { ensureCompany } from "@/lib/study/company";
import { imageStore } from "@/lib/imageStore";
import { useShifts } from "@/lib/shifts";
import { pdfFailed } from "@/lib/study/pdfOffline";
import { copyFailed, failToast } from "@/lib/study/failToast";

type Dir = ReturnType<typeof useSiteDirectory>;

/**
 * Akcje z karty budowy, które nie są formularzem (P6.2): paczka ZIP, protokół,
 * archiwizacja z pytaniem i zmniejszaniem zdjęć. Zapis niezapisanych zmian robi
 * okno (`persistDirty`), a po archiwizacji zamyka je `onArchived`.
 */
export function useSiteCardActions({
  site, journal, dir, shifts, persistDirty, onArchived,
}: {
  site: SiteInfo | null;
  journal: readonly JournalEntry[];
  dir: Dir;
  shifts: ReturnType<typeof useShifts>;
  persistDirty: () => boolean;
  onArchived: () => void;
}) {
  const [zipping, setZipping] = useState(false);
  const [pdfBusy, setPdfBusy] = useState(false);
  // P-4 (plan Pracy 3.3): archiwizacja pyta; „zapisz ZIP i zmniejsz zdjęcia” jest domyślnie wyłączone.
  const [archiveAsk, setArchiveAsk] = useState(false);
  const [shrinkWithZip, setShrinkWithZip] = useState(false);
  const [archiving, setArchiving] = useState(false);

  /** Cała budowa (od pierwszego do ostatniego wpisu) w jednym ZIP: raport.md i zdjęcia. */
  async function zip(): Promise<boolean> {
    if (!site || site.first == null || site.last == null) return false;
    setZipping(true);
    try {
      const report = buildJournalReport(journal, {
        siteId: site.id,
        siteCard: site,
        sites: Object.fromEntries(dir.map((x) => [x.id, x])),
        from: dayKeyOf(site.first),
        to: dayKeyOf(site.last),
        shifts,
        topicTitle,
        geo: reportGeoStore.get(),
      });
      const res = await downloadSiteZip(report, site.docs ?? []);
      haptic("success");
      const photos = `${res.photos} ${pluralPl(res.photos, ["zdjęcie", "zdjęcia", "zdjęć"])}`;
      const docs = res.docs > 0 ? `, ${res.docs} ${pluralPl(res.docs, ["dokument", "dokumenty", "dokumentów"])}` : "";
      const audio = res.recordings > 0 ? `, ${res.recordings} ${pluralPl(res.recordings, ["nagranie", "nagrania", "nagrań"])}` : "";
      const missing = res.missingPhotos + res.missingDocs + res.missingRecordings;
      toast.success(
        missing > 0
          ? `Paczka gotowa: raport i ${photos}${docs}${audio}. ${missing} bez bajtów na tym urządzeniu — pominięte.`
          : `Paczka gotowa: raport i ${photos}${docs}${audio}`,
      );
      return true;
    } catch (err) {
      failToast("Nie udało się przygotować paczki", err);
      return false;
    } finally {
      setZipping(false);
    }
  }

  /** Tekst protokołu (bez zdjęć): udostępnianie z telefonu, a bez niego — schowek. */
  /** P3.4: `scope` — id pomieszczeń odbioru częściowego; pusty = cała budowa. */
  async function shareHandover(scope: readonly string[] = []) {
    if (!site) return;
    const text = handoverText(buildHandover(journal, site, Date.now(), getSitePoints(site.id), scope, docLangOf(site), getJobs().get(site.id)));
    const outcome = await shareOrCopy({ title: `${docT(docLangOf(site), "Protokół odbioru")} — ${site.name}`, text });
    if (outcome === "copied") toast.success("Skopiowano tekst protokołu");
    else if (outcome === "failed") copyFailed();
  }

  /** P2.5: protokół jako PDF — zdjęcia z magazynu, podpis z wpisu, nazwa firmy z Ustawień; udostępnia albo pobiera. */
  async function pdfHandover(scope: readonly string[] = []) {
    if (!site) return;
    setPdfBusy(true);
    try {
      const lang = docLangOf(site);
      const photoDate = (at: number) => (lang === "pl" ? dateLocal(new Date(at)) : docDate(lang, at));
      const h = buildHandover(journal, site, Date.now(), getSitePoints(site.id), scope, lang, getJobs().get(site.id));
      // Leniwie jak generator niżej; czyści też metadane zdjęć (GPS).
      const { blobToDataUrl, skippedPhotosNote } = await import("@/lib/study/pdfWriter");
      // Zdjęcia bez pliku na tym telefonie (nie dojechały z innego urządzenia); zbiór, bo zdjęcie z pary bywa też w zwykłych.
      const missing = new Set<string>();
      const photos: HandoverPdfPhoto[] = [];
      for (const ref of h.photos) {
        const rec = await imageStore.get(ref);
        if (!rec) { missing.add(ref); continue; }
        const entry = journal.find((e) => e.images.includes(ref));
        const dataUrl = await blobToDataUrl(await photoForPdf(rec, PDF_PHOTO_SIDE.photo));
        const base = docName(lang, entry?.captions?.[ref] ?? "") || (entry ? photoDate(entry.at) : "");
        // B3.3: wymiary zdjęcia trafiają do podpisu w protokole („… · wymiary: 35 cm, 120 cm”).
        const dims = dimensionsLine(entry?.dimensions?.[ref]);
        photos.push({ dataUrl, caption: dims ? `${base}${base ? " · " : ""}${docT(lang, "wymiary")}: ${dims}` : base });
      }
      // P2.5: pary punktów (przed zakryciem → po montażu) — kolejno, po dwa zdjęcia na rząd.
      const pairPhotos: HandoverPdfPhoto[] = [];
      for (const room of h.rooms ?? []) for (const p of room.points) {
        if (!p.pair) continue;
        const [b, a] = await Promise.all([imageStore.get(p.pair.before.ref), imageStore.get(p.pair.after.ref)]);
        if (!b) missing.add(p.pair.before.ref);
        if (!a) missing.add(p.pair.after.ref);
        if (!b || !a) continue;
        const label = `${room.name} — ${p.label}`;
        pairPhotos.push(
          { dataUrl: await blobToDataUrl(await photoForPdf(b, PDF_PHOTO_SIDE.photo)), caption: `${label}: ${docT(lang, "przed zakryciem")}, ${photoDate(p.pair.before.at)}` },
          { dataUrl: await blobToDataUrl(await photoForPdf(a, PDF_PHOTO_SIDE.photo)), caption: `${label}: ${docT(lang, "po montażu")}, ${photoDate(p.pair.after.at)}` },
        );
      }
      // Generator PDF leniwie: rzadko używany, poza precache (jak sam jsPDF).
      const { buildHandoverPdf, handoverPdfName, sharePdf, signatureDataUrl: loadSignature } = await import("@/lib/study/handoverPdf");
      // P2.4: obraz podpisu z magazynu, tylko PNG/JPEG (`signatureDataUrl` w `pdfWriter.ts`).
      const signatureDataUrl = await loadSignature(h.signature);
      // Karta mówi „Podpisany”, a obrazu nie ma (nie dojechał z innego urządzenia) — nie wysyłaj tego po cichu.
      if (h.signature && !signatureDataUrl) toast.warning("Obraz podpisu jeszcze nie dotarł na to urządzenie — w PDF jest tylko imię i data");
      // B4.4: odcisk treści protokołu (z kluczami zdjęć i podpisem) w stopce i w zapisie na tym telefonie.
      const company = await ensureCompany();
      if (company === null) return;
      const [{ generateDocumentFingerprint, fingerprintCode }, { registerFingerprint }] = await Promise.all([import("@/lib/study/documentFingerprint"), import("@/lib/study/fingerprintStore")]);
      const fp = await generateDocumentFingerprint(JSON.stringify({ v: 1, company, handover: h, captions: [...photos, ...pairPhotos].map((p) => p.caption) })).catch(() => null);
      const blob = await buildHandoverPdf(h, { company, photos, pairPhotos, signatureDataUrl, ...(fp ? { footer: `${docT(lang, "Odcisk dokumentu")}: ${fingerprintCode(fp.hash)}` } : {}) });
      if (fp) registerFingerprint({ hash: fp.hash, site: site.name, kind: "protokół odbioru", at: fp.date });
      const outcome = await sharePdf(blob, handoverPdfName(site.name, lang));
      const skipped = skippedPhotosNote(missing.size, 0);
      if (outcome === "downloaded") toast.success("Zapisano protokół PDF", skipped ? { description: skipped } : undefined);
      else if (skipped) toast.warning(skipped);
    } catch {
      pdfFailed("Nie udało się przygotować PDF protokołu");
    } finally {
      setPdfBusy(false);
    }
  }

  function toggleArchive() {
    if (!site) return;
    if (site.archived !== undefined) { void doArchive(false, false); return; }
    setShrinkWithZip(false);
    setArchiveAsk(true);
  }

  async function doArchive(archive: boolean, shrink: boolean) {
    if (!site) return;
    setArchiving(true);
    try {
      if (archive && shrink) {
        // Najpierw ZIP: bez zapisanej paczki zdjęcia zostają w pełnym rozmiarze.
        if (!(await zip())) return;
        const { shrunk, skipped } = await shrinkSitePhotos(journal.filter((en) => en.siteId === site.id));
        if (skipped > 0) toast.info(`${skipped} zdjęć zostało w pełnym rozmiarze — tej przeglądarki nie umie ich zmniejszyć`);
        haptic("success");
        toast.success(`Zmniejszono ${shrunk} zdjęć do miniatur — oryginały są w paczce`);
      }
      persistDirty();
      setSiteArchived(site.id, archive);
      haptic("tap");
      toast.success(archive ? `„${site.name}” w archiwum — wpisy zostają` : `„${site.name}” znów na liście budów`);
      if (archive) onArchived();
    } finally {
      setArchiving(false);
      setArchiveAsk(false);
    }
  }

  return {
    zipping, zip, shareHandover, pdfHandover, pdfBusy,
    archiveAsk, setArchiveAsk, shrinkWithZip, setShrinkWithZip, archiving, toggleArchive, doArchive,
  };
}
