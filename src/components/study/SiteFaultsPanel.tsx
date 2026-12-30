import { useState } from "react";
import { Camera, Check, ChevronRight, FileText, RotateCcw, Wrench } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { NoteImage } from "@/components/NoteImage";
import { prepareImage } from "@/lib/imagePrepare";
import { guardPhoto, resumePhotoQueue } from "@/lib/study/photoQueue";
import { imageStore } from "@/lib/imageStore";
import { cn } from "@/lib/utils";
import { dayKeyOf } from "@/lib/study/report";
import { daysToDue, faultStatus, faultTitle as titleOf, fixedFaults, openFaults } from "@/lib/study/faults";
import { ensureCompany } from "@/lib/study/company";
import { pdfFailed } from "@/lib/study/pdfOffline";
import { addFaultAfter, reopenProblem, revertJournalEntry, setProblemResolved } from "@/lib/study/store";
import { dateLocal } from "@/lib/dateFormat";
import { haptic } from "@/lib/haptics";
import { toastWithUndo } from "@/lib/undoToast";
import { FaultFields } from "./FaultFields";
import { PhotoGalleryDialog } from "./PhotoGallery";
import { FAULT_AFTER_MAX, type JournalEntry } from "@/lib/study/journalEntry";
import type { SiteInfo } from "@/lib/study/sites";
import { pluralPl } from "@/lib/plural";
import { photoSaveFailed } from "@/components/study/useJournalPhotoEdits";
import { cardVariant } from "@/components/ui/card";
import { useNow } from "@/lib/dayClock";

/** Ile dni do terminu, po polsku: „za 3 dni”, „dziś”, „po terminie 2 dni”. */
function dueText(n: number | null): string {
  if (n === null) return "bez terminu";
  if (n === 0) return "termin dziś";
  if (n > 0) return `termin za ${n} ${pluralPl(n, ["dzień", "dni", "dni"])}`;
  return `po terminie ${-n} ${pluralPl(-n, ["dzień", "dni", "dni"])}`;
}

interface Zoom { refs: string[]; index: number }

/** Miniatury „przed” i „po” (B1): stuknięcie otwiera galerię tych zdjęć. */
function FaultPhotos({ label, refs, onZoom }: { label: string; refs: string[]; onZoom: (z: Zoom) => void }) {
  if (refs.length === 0) return null;
  return (
    <div className="flex items-start gap-2">
      <span className="w-8 shrink-0 pt-1 text-xs text-muted-foreground">{label}</span>
      <ul className="flex min-w-0 flex-wrap gap-1.5" aria-label={`Zdjęcia ${label.toLowerCase()} naprawie`}>
        {refs.map((ref, index) => (
          <li key={ref}>
            <Button type="button" variant="ghost" onClick={() => onZoom({ refs, index })} aria-label={`Powiększ zdjęcie ${index + 1} z ${refs.length} (${label.toLowerCase()})`} className="block h-auto overflow-hidden p-0">
              <NoteImage thumb imageRef={ref} alt="" className="size-14 object-cover" placeholderClassName="size-14" />
            </Button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * P2.3 Usterki w karcie budowy: otwarte problemy z odpowiedzialnym, terminem i zdjęciami przed (wpis)
 * i po naprawie. Termin po terminie jest czerwony. Zmiany zapisują się od razu (bez „Zapisz”).
 * PR2: stan „w naprawie” i „do sprawdzenia” z datą; PR3: cała lista jako PDF ze zdjęciami.
 * B1: „Naprawione” zamyka usterkę tutaj (z „Cofnij”), a zamknięte zostają w zwiniętej liście.
 */
/** `journal` z rodzica (karta ma już stan Nauki) — bez własnej subskrypcji, bo ta psuła kolejny widok w teście. */
export function SiteFaultsPanel({ site, journal }: { site: SiteInfo; journal: JournalEntry[] }) {
  const today = dayKeyOf(useNow(0));
  const faults = openFaults(journal, site.id);
  const fixed = fixedFaults(journal, site.id);
  const [zoom, setZoom] = useState<Zoom | null>(null);
  const [fixedOpen, setFixedOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [making, setMaking] = useState(false);

  async function addAfterPhoto(id: string, file: File) {
    setBusy(id);
    const release = await guardPhoto(file, { site: site.name, target: { faultAfter: id }, ok: "Dodano zdjęcie po naprawie" });
    try {
      const prepared = await prepareImage(file);
      if (!prepared) { await release("too-big"); toast.error("Nie udało się zmniejszyć zdjęcia do 2 MB"); return; }
      const ref = await imageStore.putBlob(prepared);
      const added = addFaultAfter(id, ref);
      await release("saved");
      if (!added) { toast.error(`Usterka mieści najwyżej ${FAULT_AFTER_MAX} zdjęć po naprawie`); return; }
      toast.success("Dodano zdjęcie po naprawie");
    } catch (err) {
      const kept = await release("failed");
      photoSaveFailed(err, kept ? { queued: true, run: () => { void resumePhotoQueue({ now: true }); } } : undefined);
    } finally {
      setBusy(null);
    }
  }

  async function makePdf() {
    setMaking(true);
    try {
      const company = await ensureCompany();
      if (company === null) return;
      const [{ buildFaultsPdf, faultPhotoUrls, faultRows, faultsPdfName, missingFaultPhotos }, { sharePdf }] = await Promise.all([import("@/lib/study/faultsPdf"), import("@/lib/study/pdfWriter")]);
      const rows = faultRows(journal, site.id, today);
      const photos = await faultPhotoUrls(rows);
      const missing = missingFaultPhotos(rows, photos);
      const blob = await buildFaultsPdf(site, rows, { company, photos, now: Date.now() });
      const outcome = await sharePdf(blob, faultsPdfName(site.name));
      if (outcome === "cancelled") return;
      // Także po wysłaniu: bez tego wykonawca nie wie, że odbiorca dostał listę bez części zdjęć.
      if (missing > 0) toast.warning(`Lista usterek PDF bez części zdjęć: ${missing}`, { description: "Zdjęć jest za dużo na jeden plik albo nie ma ich na tym urządzeniu. Zostają w karcie budowy." });
      else if (outcome === "downloaded") toast.success("Zapisano listę usterek PDF");
    } catch {
      pdfFailed("Nie udało się zrobić listy usterek PDF");
    } finally {
      setMaking(false);
    }
  }

  function markFixed(f: JournalEntry) {
    haptic("success");
    setProblemResolved(f.id, true);
    toastWithUndo(`Naprawione: ${titleOf(f)}`, () => setProblemResolved(f.id, false));
  }

  function reopen(f: JournalEntry) {
    const before = reopenProblem(f.id);
    if (before) toastWithUndo(`Znów do naprawy: ${titleOf(f)}`, () => revertJournalEntry(before));
  }

  if (faults.length === 0 && fixed.length === 0) return null;

  return (
    <section aria-label="Usterki budowy" data-testid="site-faults" className={cn(cardVariant(), "space-y-2 p-3")}>
      <div className="flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-1.5 text-sm font-semibold"><Wrench className="size-4" aria-hidden />Usterki ({faults.length})</h3>
        <Button type="button" variant="ghost" size="sm" disabled={making} onClick={() => void makePdf()} className="-mr-1 px-2 text-muted-foreground coarse:h-11" aria-label="Lista usterek jako PDF" data-testid="site-faults-pdf">
          <FileText className="size-4" aria-hidden />{making ? "Robię PDF…" : "PDF"}
        </Button>
      </div>
      {faults.length > 0 && <ul className="space-y-2.5">
        {faults.map((f) => {
          const status = faultStatus(f, today);
          const n = daysToDue(f.due, today);
          const title = titleOf(f);
          return (
            <li key={f.id} className="space-y-2 rounded-field border border-border/50 p-2.5">
              <div className="flex items-start justify-between gap-2">
                <p className="min-w-0 break-words text-sm font-medium">{title}</p>
                <span className={cn("shrink-0 rounded-control px-2 py-0.5 text-2xs font-semibold", status === "overdue" ? "bg-destructive/10 text-destructive-ink" : "bg-muted text-muted-foreground")}>
                  {dueText(n)}
                </span>
              </div>
              <FaultFields fault={f} />
              <FaultPhotos label="Przed" refs={f.images} onZoom={setZoom} />
              <FaultPhotos label="Po" refs={f.after ?? []} onZoom={setZoom} />
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                {/* Przy komplecie nie zaczynamy robienia zdjęcia, którego nie byłoby gdzie zapisać. */}
                {(f.after?.length ?? 0) >= FAULT_AFTER_MAX ? <span className="min-w-0 flex-1">Komplet zdjęć po naprawie ({FAULT_AFTER_MAX})</span> : <label className={cn("pressable inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-control border border-border/60 px-2.5 text-xs font-medium hover:bg-muted coarse:h-11", busy === f.id && "pointer-events-none opacity-60")}>
                  <Camera className="size-4" aria-hidden />{busy === f.id ? "Zapisuję…" : "Zdjęcie po naprawie"}
                  <input type="file" accept="image/*" capture="environment" className="sr-only" disabled={busy !== null}
                    onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ""; if (file) void addAfterPhoto(f.id, file); }} />
                </label>}
                <Button type="button" size="sm" onClick={() => markFixed(f)} aria-label={`Naprawione: ${title}`} className="coarse:h-11">
                  <Check className="size-4" aria-hidden />Naprawione
                </Button>
              </div>
            </li>
          );
        })}
      </ul>}
      {fixed.length > 0 && (
        <div data-testid="site-faults-fixed">
          <Button type="button" variant="ghost" size="sm" aria-expanded={fixedOpen} onClick={() => setFixedOpen((v) => !v)} className="-ml-2 text-muted-foreground coarse:h-11">
            <ChevronRight className={cn("size-4 transition-transform motion-reduce:transition-none", fixedOpen && "rotate-90")} aria-hidden />Naprawione ({fixed.length})
          </Button>
          {fixedOpen && (
            <ul className="space-y-2.5 pt-1">
              {fixed.map((f) => (
                <li key={f.id} className="space-y-2 border-t border-border/50 pt-2 first:border-t-0">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="break-words text-sm">{titleOf(f)}</p>
                      <p className="ui-meta">{["naprawiona " + dateLocal(new Date(f.resolved!)), f.owner, f.solution?.trim()].filter(Boolean).join(" · ")}</p>
                    </div>
                    <Button type="button" variant="ghost" size="icon-sm" onClick={() => reopen(f)} aria-label={`Otwórz ponownie: ${titleOf(f)}`} title="Otwórz ponownie" className="shrink-0 text-muted-foreground">
                      <RotateCcw className="size-4" aria-hidden />
                    </Button>
                  </div>
                  <FaultPhotos label="Przed" refs={f.images} onZoom={setZoom} />
                  <FaultPhotos label="Po" refs={f.after ?? []} onZoom={setZoom} />
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      <PhotoGalleryDialog zoom={zoom} label="Zdjęcie usterki" onIndex={(index) => setZoom((z) => (z ? { ...z, index } : z))} onClose={() => setZoom(null)} />
    </section>
  );
}
