import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { ResponsiveDialogContent, ResponsiveDialogFooter } from "@/components/ui/responsive-dialog";
import { imageStore } from "@/lib/imageStore";
import { pluralPl } from "@/lib/plural";
import { dayKey } from "@/lib/reminderOccurrences";
import { ensureCompany } from "@/lib/study/company";
import type { JournalEntry } from "@/lib/study/journalEntry";
import type { PdfPhoto } from "@/lib/study/pdfWriter";
import { buildSiteDiary, diaryFingerprintSource } from "@/lib/study/siteDiary";
import { entrySiteId } from "@/lib/study/siteKey";
import type { SiteInfo } from "@/lib/study/sites";
import { useNow } from "@/lib/dayClock";
import { pdfFailed } from "@/lib/study/pdfOffline";

const count = (n: number, forms: [string, string, string]) => `${n} ${pluralPl(n, forms)}`;

/** Najwięcej miniatur w jednym PDF — dłuższy okres: zawęź daty albo weź paczkę ZIP. */
const DIARY_PDF_PHOTOS_MAX = 80;

/**
 * P2.4 Dziennik budowy w PDF: cała budowa albo zakres dni, z miniaturami zdjęć albo bez. Odcisk SHA-256 w stopce
 * i w zapisie na tym telefonie (B4.4), jak protokół odbioru. Generator wczytuje się dopiero przy „Utwórz PDF”.
 */
export function SiteDiaryDialog({ site, journal, open, onOpenChange }: {
  site: SiteInfo;
  journal: readonly JournalEntry[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const days = useMemo(() => journal.filter((e) => entrySiteId(e) === site.id).map((e) => dayKey(e.at)).sort(), [journal, site.id]);
  const now = useNow(0);
  const first = days[0] ?? dayKey(now);
  const last = days[days.length - 1] ?? first;
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [withPhotos, setWithPhotos] = useState(true);
  const [busy, setBusy] = useState(false);
  const range = { from: from || first, to: to || last };
  const bad = range.from > range.to;
  const preview = useMemo(() => buildSiteDiary(journal, site, range), [journal, site, range.from, range.to]); // eslint-disable-line react-hooks/exhaustive-deps -- `range` to nowy obiekt przy każdym renderze — zależność od jego pól

  const entryCount = preview.days.reduce((n, d) => n + d.entries.length, 0);

  async function create() {
    setBusy(true);
    try {
      const [{ blobToDataUrl, sharePdf }, { PDF_PHOTO_SIDE, photoForPdf }] = await Promise.all([import("@/lib/study/pdfWriter"), import("@/lib/study/photoShrink")]);
      const photos = new Map<string, PdfPhoto>();
      let skipped = 0;
      if (withPhotos) {
        for (const day of preview.days) for (const e of day.entries) for (const ref of e.images) {
          if (photos.size >= DIARY_PDF_PHOTOS_MAX) { skipped++; continue; }
          const rec = await imageStore.get(ref);
          if (!rec) continue;
          const caption = journal.find((x) => x.id === e.id)?.captions?.[ref] ?? "";
          photos.set(ref, { dataUrl: await blobToDataUrl(await photoForPdf(rec, PDF_PHOTO_SIDE.tile)), caption });
        }
      }
      const company = await ensureCompany();
      if (company === null) return;
      const [{ buildSiteDiaryPdf, siteDiaryPdfName }, { generateDocumentFingerprint, fingerprintCode }, { registerFingerprint }] = await Promise.all([
        import("@/lib/study/siteDiaryPdf"), import("@/lib/study/documentFingerprint"), import("@/lib/study/fingerprintStore"),
      ]);
      const fp = await generateDocumentFingerprint(diaryFingerprintSource(preview, company)).catch(() => null);
      const blob = await buildSiteDiaryPdf(preview, { company, photos, ...(fp ? { footer: `Odcisk dokumentu: ${fingerprintCode(fp.hash)}` } : {}) });
      if (fp) registerFingerprint({ hash: fp.hash, site: site.name, kind: "dziennik budowy", at: fp.date });
      const outcome = await sharePdf(blob, siteDiaryPdfName(site.name));
      if (outcome === "downloaded") toast.success("Zapisano dziennik budowy PDF", skipped ? { description: `Bez ${skipped} zdjęć ponad ${DIARY_PDF_PHOTOS_MAX} — zawęź daty albo weź paczkę ZIP` } : undefined);
      if (outcome !== "cancelled") onOpenChange(false);
    } catch {
      pdfFailed("Nie udało się przygotować dziennika PDF");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!busy) onOpenChange(o); }}>
      <ResponsiveDialogContent className="gap-0 p-0 sm:max-w-md" data-testid="site-diary">
        <div className="space-y-1 border-b border-border px-5 pb-4 pt-5 pr-12">
          <DialogTitle>Dziennik budowy (PDF)</DialogTitle>
          <DialogDescription>
            Wpisy dzień po dniu z osobami i zdjęciami; decyzje inwestora i roboty dodatkowe wyróżnione. To dziennik wykonawcy, nie urzędowy dziennik budowy.
          </DialogDescription>
        </div>
        <form className="space-y-3 px-5 py-4" onSubmit={(e) => { e.preventDefault(); if (!bad) void create(); }}>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Od dnia" error={bad ? "„Od” jest po „Do”" : undefined}>
              {(p) => <Input {...p} type="date" value={range.from} min={first} max={last} onChange={(e) => setFrom(e.currentTarget.value)} />}
            </Field>
            <Field label="Do dnia">
              {(p) => <Input {...p} type="date" value={range.to} min={first} max={last} onChange={(e) => setTo(e.currentTarget.value)} />}
            </Field>
          </div>
          <label className="flex items-center gap-2 text-sm coarse:min-h-11">
            <input type="checkbox" checked={withPhotos} onChange={(e) => setWithPhotos(e.currentTarget.checked)} className="size-4 accent-primary" />
            Miniatury zdjęć
          </label>
          <p className="ui-hint" data-testid="site-diary-summary" aria-live="polite">
            {preview.days.length === 0 ? "Brak wpisów w tym okresie." : `${preview.period}: ${count(preview.days.length, ["dzień", "dni", "dni"])}, ${count(entryCount, ["wpis", "wpisy", "wpisów"])}, ${count(preview.photos, ["zdjęcie", "zdjęcia", "zdjęć"])}.`}
          </p>
          <ResponsiveDialogFooter className="grid grid-cols-2 gap-2 pt-1 sm:grid sm:space-x-0">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={busy} className="coarse:h-11">Anuluj</Button>
            <Button type="submit" disabled={busy || bad || preview.days.length === 0} className="coarse:h-11">{busy ? "Przygotowuję…" : "Utwórz PDF"}</Button>
          </ResponsiveDialogFooter>
        </form>
      </ResponsiveDialogContent>
    </Dialog>
  );
}
