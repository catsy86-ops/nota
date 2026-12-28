import { useEffect, useRef, useState } from "react";
import { ImageUp, LoaderCircle } from "lucide-react";
import { toast } from "sonner";
import { Select } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Dialog, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { ResponsiveDialogContent, ResponsiveDialogFooter } from "@/components/ui/responsive-dialog";
import { importPlanFile, planFileKind, PlanImportError, type ImportedPlan } from "@/lib/plans/imageImport";
import { PLAN_FILE_BYTES_MAX, PLAN_NAME_MAX, PLAN_PDF_BYTES_MAX, sheetName, type PlanImage, type PlanSource } from "@/lib/plans/model";
import { canCreatePlan, createPlan, freePlanSlots, newPlanId, savePlanEntity, setPlanCalibration, setPlanSeries } from "@/lib/plans/plansStore";
import { apply, defaultAlign } from "@/lib/plans/compare";
import type { PlanData } from "@/lib/plans/yPlans";
import { Checkbox } from "@/components/ui/checkbox";
import type { DxfImport } from "@/lib/plans/dxf/dxfImport";
import type { PdfPick, PdfPreview } from "@/lib/plans/pdf/pdfImport";
import type { PlanHandoff } from "@/lib/plans/planHandoff";
import { cn } from "@/lib/utils";

/** Obrazy i PDF; DWG i DXF też — żeby zamiast „nieznany plik” powiedzieć, jak je przekonwertować. */
const ACCEPT = "image/png,image/jpeg,image/webp,application/pdf,.pdf,.dxf,.dwg";
const mb = (bytes: number) => `${(bytes / 1024 / 1024).toLocaleString("pl-PL", { maximumFractionDigits: 1 })} MB`;
const errorText = (e: unknown) => (e instanceof PlanImportError ? e.message : "Nie udało się wczytać pliku.");
/** PDF.js i import PDF ładują się dopiero przy pierwszym PDF (poza paczką startową). */
const pdfImport = () => import("@/lib/plans/pdf/pdfImport");

/** Wybrany plik: obraz (już w magazynie) albo otwarty PDF z podglądem strony (do magazynu dopiero przy „Utwórz”). */
type Picked = { kind: "image"; plan: ImportedPlan } | { kind: "dxf"; plan: DxfImport } | { kind: "pdf"; pick: PdfPick; preview: PdfPreview };

const previewOf = (p: Picked) => (p.kind === "pdf" ? p.preview.url : p.plan.previewUrl);
const UNIT_LABEL: Record<number, string> = { 1: "cale", 2: "stopy", 4: "mm", 5: "cm", 6: "m" };
function release(p: Picked | null) {
  if (!p) return;
  URL.revokeObjectURL(previewOf(p));
  if (p.kind === "pdf") p.pick.doc.loadingTask.destroy().catch(() => {});
}

/**
 * Nowa analiza: wybór pliku albo przeciągnięcie zrzutu albo PDF z DWG FastView, podgląd, nazwa. Walidacja po
 * bajtach (`imageSniff.ts`, `vectorSniff.ts`) z czytelnym błędem; „Inny plik” zaczyna od nowa. PDF wielostronicowy —
 * wybór strony na małym podglądzie, pełny raster i zapis PDF dopiero przy „Utwórz” (P3 planu końcowego). Obraz trafia
 * do magazynu już przy imporcie — bez „Utwórz” zostaje bez odnośnika i sprząta go `collectGarbage`. Każde wczytanie ma
 * numer: wynik spóźniony (zamknięte okno, inny plik) jest zwalniany, nie pokazywany — dlatego okno da się zamknąć także
 * w trakcie wczytywania.
 */
export function NewAnalysisDialog({ open, onOpenChange, onCreated, handoff, onHandoffTaken, versionOf, nextRev }: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onCreated: (pid: string) => void;
  /** Plik ze skrzynki albo karty budowy („Do Planów”) — wczytuje się od razu; `siteId` przypisuje analizę do budowy. */
  handoff?: PlanHandoff | null;
  /** Okno zaczęło wczytywać przekazany plik. */
  onHandoffTaken?: (handoff: PlanHandoff) => void;
  /** „Nowa wersja planu” (P7): poprzednia wersja (seria, budowa, nazwa, znaczniki) i numer nowej wersji. */
  versionOf?: PlanData | null;
  nextRev?: number;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [picked, setPicked] = useState<Picked | null>(null);
  const [name, setName] = useState("");
  /** Nazwa wpisana z pliku: następny plik ją podmienia, nazwy wpisanej ręcznie nie. */
  const autoName = useRef("");
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const gen = useRef(0);
  const siteId = handoff?.siteId ?? versionOf?.project.siteId;
  const copyable = versionOf?.marks.filter((m) => m.type !== "measure").length ?? 0;
  const [copyMarks, setCopyMarks] = useState(true);
  /** PL3: każda strona PDF jako osobna analiza. */
  const [allPages, setAllPages] = useState(false);
  const pages = picked?.kind === "pdf" ? picked.pick.pages : 1;
  const sheets = allPages && pages > 1 && !versionOf;
  /** Przerywa trwający import przy zamknięciu okna: PDF (render, zapis rastra i PDF), DXF (Worker parsera, Fala 0.3). */
  const importing = useRef<AbortController | null>(null);
  /** Postęp wczytywania DXF w procentach; `null` — bez licznika (PDF, obraz). */
  const [progress, setProgress] = useState<number | null>(null);

  useEffect(() => {
    if (open) return;
    gen.current++;
    importing.current?.abort();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- zamknięcie zwalnia podgląd i dokument PDF razem z wyczyszczeniem stanu
    setPicked((p) => { release(p); return null; });
    setBusy(false);
    setProgress(null);
    setError(null);
    setName("");
    setAllPages(false);
  }, [open]);

  // Przekazany plik wczytuje się po otwarciu okna (raz na przekazanie); w trakcie innego wczytywania czeka na jego koniec.
  const taken = useRef<PlanHandoff | null>(null);
  useEffect(() => {
    if (!open || !handoff || busy || taken.current === handoff) return;
    taken.current = handoff;
    onHandoffTaken?.(handoff);
    void take(handoff.file);
    // `take` zależy od stanu okna, ale wołamy go raz na przekazany plik.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, handoff, busy]);

  /** Wynik wczytania numer `my`: pokazany, gdy nadal aktualny; inaczej zwolniony. */
  const show = (my: number, next: Picked) => {
    if (gen.current !== my) { release(next); return false; }
    setPicked((p) => { if (p !== next) release(p); return next; });
    return true;
  };

  async function take(file: File | undefined) {
    if (!file || busy) return;
    const my = ++gen.current;
    setBusy(true);
    setError(null);
    try {
      const kind = await planFileKind(file);
      if (kind === "pdf") {
        const { openPdfFile, previewPdfPage } = await pdfImport();
        const pick = await openPdfFile(file);
        let preview: PdfPreview;
        try {
          preview = await previewPdfPage(pick, 1);
        } catch (e) {
          pick.doc.loadingTask.destroy().catch(() => {});
          throw e;
        }
        if (!show(my, { kind: "pdf", pick, preview })) return;
      } else if (kind === "dxf") {
        // Parser DXF w workerze i raster ładują się dopiero przy pierwszym DXF.
        const { importDxfFile } = await import("@/lib/plans/dxf/dxfImport");
        const abort = (importing.current = new AbortController());
        setProgress(0);
        let plan: DxfImport;
        try {
          plan = await importDxfFile(file, { signal: abort.signal, onProgress: (f) => { if (gen.current === my) setProgress(Math.round(f * 100)); } });
        } finally {
          if (importing.current === abort) importing.current = null;
        }
        if (!show(my, { kind: "dxf", plan })) return;
        if (plan.warnings.length) toast.warning(plan.warnings.join(" "));
      } else if (kind === "image") {
        if (!show(my, { kind: "image", plan: await importPlanFile(file) })) return;
      } else {
        throw new PlanImportError(kind === "dwg" ? "dwg" : "dxf-binary");
      }
      const before = autoName.current;
      const next = versionOf?.project.name || file.name.replace(/\.[a-z0-9]{2,5}$/i, "").slice(0, PLAN_NAME_MAX);
      autoName.current = next;
      setName((n) => (!n || n === before ? next : n));
    } catch (e) {
      // Przerwane zamknięciem okna — bez komunikatu (okno i tak jest już zamknięte).
      if (gen.current === my && (e as { name?: string })?.name !== "AbortError") setError(errorText(e));
    } finally {
      if (gen.current === my) { setBusy(false); setProgress(null); }
      if (input.current) input.current.value = "";
    }
  }

  async function choosePage(n: number) {
    if (picked?.kind !== "pdf" || busy) return;
    const { pick } = picked;
    const my = ++gen.current;
    setBusy(true);
    setError(null);
    try {
      const { previewPdfPage } = await pdfImport();
      const preview = await previewPdfPage(pick, n);
      if (gen.current !== my) { URL.revokeObjectURL(preview.url); return; }
      setPicked((p) => {
        if (p?.kind !== "pdf" || p.pick !== pick) { URL.revokeObjectURL(preview.url); return p; }
        URL.revokeObjectURL(p.preview.url);
        return { ...p, preview };
      });
    } catch (e) {
      if (gen.current === my) setError(errorText(e));
    } finally {
      if (gen.current === my) setBusy(false);
    }
  }

  /** PL3: najpierw wszystkie strony do magazynu, potem analizy — przerwanie albo błąd nie zostawia części arkuszy. */
  async function createAll(pick: PdfPick) {
    if (pick.pages > freePlanSlots()) { setError(`Zmieści się jeszcze ${freePlanSlots()} z 50 analiz, a plik ma ${pick.pages} stron.`); return; }
    const my = ++gen.current;
    const abort = (importing.current = new AbortController());
    setBusy(true);
    setError(null);
    setProgress(0);
    try {
      const { importPdfPage } = await pdfImport();
      const done: { image: PlanImage; work?: PlanImage; source?: PlanSource }[] = [];
      for (let n = 1; n <= pick.pages; n++) {
        const sheet = await importPdfPage(pick, n, abort.signal);
        if (!sheet || gen.current !== my) return;
        done.push(sheet);
        setProgress(Math.round((n / pick.pages) * 100));
      }
      const base = name.trim() || "Plan bez nazwy";
      // Lista pokazuje najnowsze na górze, więc strona 1 dostaje najpóźniejszy czas i zostaje pierwsza.
      const now = Date.now();
      done.forEach((s, i) => createPlan(sheetName(base, i + 1), s.image, s.work, { source: s.source, siteId, now: now + done.length - i }));
      onOpenChange(false);
      toast.success(`Utworzono analizy: ${done.length}`);
    } catch (e) {
      if (gen.current === my) setError(errorText(e));
    } finally {
      if (importing.current === abort) importing.current = null;
      if (gen.current === my) { setBusy(false); setProgress(null); }
    }
  }

  async function create() {
    if (!picked || busy) return;
    if (sheets && picked.kind === "pdf") { await createAll(picked.pick); return; }
    const limit = () => toast.error("Osiągnięto limit 50 analiz — usuń starsze, żeby dodać nową");
    if (!canCreatePlan()) { limit(); return; }
    let plan: { image: PlanImage; work?: PlanImage; source?: PlanSource };
    if (picked.kind === "image" || picked.kind === "dxf") plan = picked.plan;
    else {
      const my = ++gen.current;
      setBusy(true);
      setError(null);
      const abort = (importing.current = new AbortController());
      try {
        const { importPdfPage } = await pdfImport();
        const done = await importPdfPage(picked.pick, picked.preview.page, abort.signal);
        if (!done || gen.current !== my) return;
        plan = done;
      } catch (e) {
        if (gen.current === my) { setError(errorText(e)); setBusy(false); }
        return;
      } finally {
        if (importing.current === abort) importing.current = null;
      }
      setBusy(false);
    }
    const series = versionOf ? versionOf.project.series ?? versionOf.project.id : undefined;
    const rev = versionOf ? nextRev ?? (versionOf.project.rev ?? 1) + 1 : undefined;
    const project = createPlan(name.trim() || "Plan bez nazwy", plan.image, plan.work, { source: plan.source, siteId, series, rev });
    if (!project) { limit(); return; }
    if (versionOf && series) {
      if (!versionOf.project.series) setPlanSeries(versionOf.project.id, series, 1);
      // Znaczniki i pinezki przechodzą do nowej wersji (bez pomiarów — te zależą od rysunku); przeliczone na jej obraz.
      if (copyMarks) {
        const m = defaultAlign(plan.image, versionOf.project.image);
        for (const mk of versionOf.marks) {
          if (mk.type === "measure") continue;
          const pts = mk.pts.map((_, i) => (i % 2 === 0 ? apply(m, mk.pts[i], mk.pts[i + 1])[0] : apply(m, mk.pts[i - 1], mk.pts[i])[1]));
          savePlanEntity("a", project.id, { ...mk, id: newPlanId("mark"), pts });
        }
      }
    }
    // DXF z jednostkami: skala gotowa od razu (zwykła kalibracja — można ją zmienić).
    if (picked.kind === "dxf" && picked.plan.calibration) setPlanCalibration(project.id, { ...picked.plan.calibration, at: Date.now() });
    onOpenChange(false);
    onCreated(project.id);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <ResponsiveDialogContent className="gap-0 p-0 sm:max-w-lg" data-testid="plan-new">
        <div className="space-y-1 border-b border-border px-5 pb-4 pt-5 pr-12">
          <DialogTitle>{versionOf ? `Nowa wersja: ${versionOf.project.name}` : "Nowa analiza planu"}</DialogTitle>
          <DialogDescription className="ui-hint">
            PDF z DWG FastView (do {mb(PLAN_PDF_BYTES_MAX)}), DXF albo zrzut ekranu (PNG, JPG, WebP, do {mb(PLAN_FILE_BYTES_MAX)}). Plik zostaje na urządzeniu — nic nie jest wysyłane do zewnętrznych usług.
          </DialogDescription>
        </div>
        <form className="space-y-3 px-5 py-4" onSubmit={(e) => { e.preventDefault(); void create(); }}>
          {picked ? (
            <figure className="space-y-1">
              <img src={previewOf(picked)} alt="Podgląd planu" decoding="async" className="max-h-56 w-full rounded-card border border-border/60 bg-white object-contain" />
              <figcaption className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                <span className="font-mono tabular-nums">
                  {picked.kind === "pdf" ? `PDF · ${mb(picked.pick.file.size)} · ostry przy powiększeniu`
                    : picked.kind === "dxf" ? `DXF · warstwy: ${picked.plan.layers}${UNIT_LABEL[picked.plan.source.units] ? ` · skala z jednostek (${UNIT_LABEL[picked.plan.source.units]})` : " · bez jednostek — ustaw skalę"}` : `${picked.plan.image.w}×${picked.plan.image.h} px · ${mb(picked.plan.image.size)}${picked.plan.work ? " · kopia robocza do synchronizacji" : ""}`}
                </span>
                <Button type="button" variant="ghost" size="sm" onClick={() => input.current?.click()} className="pressable h-9 px-2 text-primary-ink hover:bg-primary/10 hover:text-primary-ink coarse:h-11">
                  Inny plik
                </Button>
              </figcaption>
            </figure>
          ) : (
            <label
              onDragOver={(e) => { e.preventDefault(); setOver(true); }}
              onDragLeave={() => setOver(false)}
              onDrop={(e) => { e.preventDefault(); setOver(false); void take(e.dataTransfer.files[0]); }}
              className={cn(
                "flex min-h-40 cursor-pointer flex-col items-center justify-center gap-2 rounded-card border-2 border-dashed p-4 text-center text-sm transition-colors focus-within:ring-2 focus-within:ring-ring",
                over ? "border-primary bg-primary/5" : "border-border hover:bg-muted/50",
              )}
            >
              {busy ? <LoaderCircle className="size-6 animate-spin text-muted-foreground" aria-hidden /> : <ImageUp className="size-6 text-muted-foreground" aria-hidden />}
              <span className="font-medium">{busy ? (progress !== null ? "Wczytuję rysunek DXF…" : "Wczytuję plan…") : "Wybierz PDF, DXF albo zrzut planu, albo przeciągnij go tutaj"}</span>
              {busy && progress !== null && <Progress value={progress} aria-label="Wczytywanie rysunku DXF" className="h-1.5 w-40 bg-muted" />}
              <span className="ui-hint">Im większa rozdzielczość, tym dokładniejsze pomiary i odczyt opisów.</span>
              <input ref={input} type="file" accept={ACCEPT} className="sr-only" onChange={(e) => void take(e.target.files?.[0])} data-testid="plan-file" />
            </label>
          )}
          {picked && <input ref={input} type="file" accept={ACCEPT} className="sr-only" tabIndex={-1} aria-hidden onChange={(e) => void take(e.target.files?.[0])} />}
          {pages > 1 && !versionOf && (
            <label className="flex items-center gap-2 text-sm coarse:min-h-11">
              <Checkbox checked={allPages} disabled={busy} onCheckedChange={(v) => { setAllPages(v === true); setError(null); }} />
              Wszystkie strony ({pages}), każda jako osobna analiza
            </label>
          )}
          {sheets && busy && progress !== null && <Progress value={progress} aria-label="Wczytywanie stron PDF" className="h-1.5 w-full bg-muted" />}
          {picked?.kind === "pdf" && picked.pick.pages > 1 && !sheets && (
            <Field label="Strona">
              {(p) => (
                <Select {...p} value={picked.preview.page} disabled={busy} onChange={(e) => void choosePage(Number(e.target.value))} className="w-full">
                  {Array.from({ length: picked.pick.pages }, (_, i) => <option key={i + 1} value={i + 1}>Strona {i + 1} z {picked.pick.pages}</option>)}
                </Select>
              )}
            </Field>
          )}
          {versionOf && copyable > 0 && (
            <label className="flex items-center gap-2 text-sm">
              <Checkbox checked={copyMarks} onCheckedChange={(v) => setCopyMarks(v === true)} />
              Skopiuj znaczniki i pinezki ({copyable})
            </label>
          )}
          {error && <p role="alert" className="text-sm text-destructive-ink">{error}</p>}
          <Field label="Nazwa analizy">
            {(p) => <Input {...p} value={name} onChange={(e) => setName(e.target.value.slice(0, PLAN_NAME_MAX))} placeholder="np. Parter — instalacja wod-kan" className="coarse:h-11" />}
          </Field>
          <ResponsiveDialogFooter className="grid grid-cols-2 gap-2 pt-1 sm:grid sm:space-x-0">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} className="pressable coarse:h-11">Anuluj</Button>
            <Button type="submit" disabled={!picked || busy} className="pressable coarse:h-11">
              {busy && picked && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
              {sheets ? `Utwórz analizy (${pages})` : "Utwórz analizę"}
            </Button>
          </ResponsiveDialogFooter>
        </form>
      </ResponsiveDialogContent>
    </Dialog>
  );
}
