import { useMemo, useRef, useState } from "react";
import { closestCenter, DndContext, PointerSensor, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { FileText, History, ListPlus, PenLine, Plus, Share2, Zap } from "lucide-react";
import { StatusPanel } from "@/components/StatusPanel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { dateDmy } from "@/lib/dateFormat";
import { dayKey } from "@/lib/dayKey";
import { downloadBlob } from "@/lib/downloadBlob";
import { haptic } from "@/lib/haptics";
import { imageStore } from "@/lib/imageStore";
import { toast } from "@/lib/notify";
import { circuitsFromPoints, draftSize, pointsByCircuit, rcdGroups } from "@/lib/study/board";
import { buildCircuitsFromPoints, undoBuiltCircuits } from "@/lib/study/boardStore";
import { ensureCompany } from "@/lib/study/company";
import { STALE_SIGNATURE } from "@/lib/study/handover";
import { inspectionBase } from "@/lib/study/inspection";
import {
  buildMeasureProtocol, GRIDS, ISO_VOLTS, VISUAL_LABEL, VISUAL_NOTE_MAX, CIRCUIT_NAME_MAX, CIRCUITS_MAX, circuitsPl, hasResults, isMeasureDay, LICENSE_MAX, MEASURE_NOTICE, measureSignatureStale, measureSummary, METER_MAX, PERSON_MAX,
  type CircuitTest, type MeasureHead, type SiteMeasure,
} from "@/lib/study/measure";
import { addCircuit, copyCircuit, getSiteMeasure, moveCircuit, patchMeasureHead, removeCircuit, resetProtocol, restoreCircuit, restoreProtocol, useHeadSuggestion, useSiteMeasure } from "@/lib/study/measureStore";
import { pdfFailed } from "@/lib/study/pdfOffline";
import { pointType, type Room, type WaterPoint } from "@/lib/study/points";
import { useSitePoints } from "@/lib/study/pointsStore";
import type { SiteInfo } from "@/lib/study/sites";
import { toastWithUndo } from "@/lib/undoToast";
import { BoardPrintMenu } from "./BoardPrintMenu";
import { DraftField } from "./DraftField";
import { Choice } from "./MeasureChoice";
import { MeasureCircuitRow } from "./MeasureCircuitRow";
import { MeasureNextInspection } from "./MeasureNextInspection";
import { MeasureSequence } from "./MeasureSequence";
import { MeasureSignatureDialog } from "./MeasureSignatureDialog";
import { NewProtocolDialog } from "./NewProtocolDialog";
import { settleFields } from "./settleFields";

/** Zdjęcia ważą do 2 MB; więcej naraz nie mieści się w pamięci słabszego telefonu. */
const PDF_PHOTOS_MAX = 30;
/** Dłużej niż zwykłe 5 s: „Cofnij” oddaje podpisany protokół. */
const NEW_PROTOCOL_UNDO_MS = 15_000;

/** Czego jeszcze nie ma w protokole — informacja, nie blokada: PDF z kreskami bywa potrzebny do wypełnienia ręcznie. */
function missingInfo({ circuits, head }: SiteMeasure): string {
  const bare = circuits.filter((c) => !hasResults(c)).length;
  const parts = [
    bare > 0 && `wyniki (${circuitsPl(bare)})`, !head.date && "data", !head.person && "osoba", !head.license && "numer uprawnień", !head.meter && "miernik", !head.grid && "układ sieci", !head.visual && "wynik oględzin", !head.signature && "podpis",
  ].filter(Boolean);
  return parts.length > 0 ? `Brakuje: ${parts.join(", ")}. Puste pola będą w PDF kreską.` : "";
}

/** „Kuchnia: Gniazdo ×2, Płyta; Pokój: Gniazdo” — co zasila obwód. */
function pointsText(points: readonly WaterPoint[], rooms: readonly Room[]): string {
  return rooms.flatMap((r) => {
    const counts = new Map<string, number>();
    for (const p of points) if (p.room === r.id) { const l = pointType(p.type).label; counts.set(l, (counts.get(l) ?? 0) + 1); }
    return counts.size === 0 ? [] : [`${r.name}: ${[...counts].map(([l, n]) => (n > 1 ? `${l} ×${n}` : l)).join(", ")}`];
  }).join("; ");
}

/**
 * Rozdzielnica i protokół pomiarów instalacji elektrycznej na budowie: obwody (zabezpieczenie, przewód, RCD, punkty,
 * kolejność jak na szynie) z odczytami miernika, opis rozdzielnicy do druku, dane protokołu, podpis i PDF.
 * Aplikacja zapisuje wyniki i ich nie ocenia — bez progów i kolorów „w normie”; ocenę wybiera osoba mierząca.
 */
export function SiteMeasurePanel({ site, onlyWithData = false }: { site: SiteInfo; /** Nic nie pokazuj, dopóki budowa nie ma obwodów ani punktów, z których mogą powstać (remont z prądem na budowie hydraulika). */ onlyWithData?: boolean }) {
  const measure = useSiteMeasure(site.id);
  const suggestion = useHeadSuggestion(site.id);
  const { circuits, head } = measure;
  const { rooms, points } = useSitePoints(site.id);
  const root = useRef<HTMLElement>(null);
  const [name, setName] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const [sequenceOn, setSequence] = useState(false);
  // Po „Cofnij” albo usunięciu obwodów przełącznika nie widać, więc tryb nie może zostać włączony.
  const sequence = sequenceOn && circuits.length > 1;
  const [signing, setSigning] = useState(false);
  const [renewing, setRenewing] = useState(false);
  const [busy, setBusy] = useState<"save" | "share" | null>(null);

  const stale = measureSignatureStale(measure);
  const full = circuits.length >= CIRCUITS_MAX;
  const missing = missingInfo(measure);
  const measured = circuits.filter(hasResults).length;
  const draft = useMemo(() => circuitsFromPoints(rooms, points, circuits), [rooms, points, circuits]);
  const wired = useMemo(() => pointsByCircuit(points, circuits), [points, circuits]);
  const groups = useMemo(() => rcdGroups(circuits), [circuits]);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }));
  const today = dayKey();
  // Na budowie innej branży panel tylko pokazuje istniejące pomiary, więc bez propozycji przeglądu.
  const inspectionFrom = onlyWithData || circuits.length === 0 ? null : inspectionBase(head);

  function add() {
    if (!addCircuit(site.id, name)) return;
    setName("");
    haptic("success");
  }

  function fromPoints() {
    const built = buildCircuitsFromPoints(site.id);
    if (!built) return;
    haptic("success");
    toastWithUndo(built.created.length > 0 ? `Dodano z punktów: ${circuitsPl(built.created.length)}` : "Dopisano punkty do obwodów", () => undoBuiltCircuits(site.id, built),
      { description: "Uzupełnij zabezpieczenia i przewody." });
  }

  function move(id: string, to: number) {
    if (moveCircuit(site.id, id, to)) haptic("selection");
  }

  function onDragEnd({ active, over }: DragEndEvent) {
    if (over && over.id !== active.id) move(String(active.id), circuits.findIndex((c) => c.id === over.id));
  }

  function toggle(id: string) {
    if (settleFields(root.current)) setOpenId(openId === id ? null : id);
  }

  function copy(c: CircuitTest) {
    const made = copyCircuit(site.id, c.id);
    if (!made) { toast.error(`Na budowie jest już ${circuitsPl(CIRCUITS_MAX)}`, { description: "Usuń niepotrzebny obwód, żeby dodać kolejny." }); return; }
    haptic("success");
    setOpenId(made.id);
    toast.success(`Dodano: ${made.name}`, { description: "Skopiowano opis obwodu. Wyniki wpisz z miernika." });
  }

  function remove(c: CircuitTest) {
    const removed = removeCircuit(site.id, c.id);
    if (!removed) return;
    if (openId === c.id) setOpenId(null);
    toastWithUndo(`Usunięto obwód: ${c.name}`, () => { if (!restoreCircuit(site.id, removed)) throw new Error("Limit obwodów"); });
  }

  function newProtocol() {
    const removed = resetProtocol(site.id);
    if (!removed) return;
    setOpenId(null);
    setSequence(false);
    haptic("success");
    toastWithUndo("Nowy protokół jest gotowy do pomiarów", () => restoreProtocol(removed), { description: "„Cofnij” przywraca poprzednie wyniki i podpis.", duration: NEW_PROTOCOL_UNDO_MS });
  }

  const textField = (key: "person" | "license" | "meter" | "visualNote") => ({
    value: head[key] ?? "",
    commit: (raw: string) => { patchMeasureHead(site.id, { [key]: raw } satisfies Partial<MeasureHead>); return null; },
  });

  if (onlyWithData && circuits.length === 0 && draftSize(draft) === 0) return null;

  /** `true` = PDF zapisany albo oddany do udostępnienia. */
  async function onPdf(mode: "save" | "share"): Promise<boolean> {
    if (!settleFields(root.current)) return false;
    setBusy(mode);
    try {
      // Po `settleFields` dane mogą być świeższe niż te z renderu.
      const p = buildMeasureProtocol(site, getSiteMeasure(site.id));
      const [{ blobToDataUrl, sharePdf, signatureDataUrl, skippedPhotosNote }, { buildMeasurePdf, measurePdfName }, { generateDocumentFingerprint, fingerprintCode }, { registerFingerprint }, { PDF_PHOTO_SIDE, photoForPdf }] = await Promise.all([
        import("@/lib/study/pdfWriter"), import("@/lib/study/measurePdf"), import("@/lib/study/documentFingerprint"), import("@/lib/study/fingerprintStore"), import("@/lib/study/photoShrink"),
      ]);
      const sig = p.signature ? await signatureDataUrl(p.signature) : undefined;
      const photos: { dataUrl: string; caption: string }[] = [];
      let noFile = 0;
      for (const x of p.photos.slice(0, PDF_PHOTOS_MAX)) {
        const rec = await imageStore.get(x.ref);
        if (rec) photos.push({ dataUrl: await blobToDataUrl(await photoForPdf(rec, PDF_PHOTO_SIDE.meter)), caption: x.caption });
        else noFile++;
      }
      const skipped = [skippedPhotosNote(noFile, 0), p.photos.length > PDF_PHOTOS_MAX ? `W PDF mieści się ${PDF_PHOTOS_MAX} pierwszych zdjęć miernika.` : ""].filter(Boolean).join(" ");
      const company = await ensureCompany();
      if (company === null) return false;
      const fp = await generateDocumentFingerprint(JSON.stringify({ v: 1, kind: "pomiary", company, protocol: p })).catch(() => null);
      const blob = await buildMeasurePdf(p, { company, signatureDataUrl: sig, photos, ...(fp ? { footer: `Odcisk dokumentu: ${fingerprintCode(fp.hash)}` } : {}) });
      if (fp) registerFingerprint({ hash: fp.hash, site: site.name, kind: "protokół pomiarów", at: fp.date });
      const file = measurePdfName(site.name);
      // Przed nowym protokołem to jedyna kopia podpisanych wyników, więc „zapisano” tylko po udanym zapisie.
      if (mode === "save" && await downloadBlob(blob, file) !== "saved") return false;
      if (mode === "save" || await sharePdf(blob, file) === "downloaded") toast.success("Zapisano protokół pomiarów PDF");
      if (skipped) toast.warning(skipped);
      return true;
    } catch {
      pdfFailed("Nie udało się przygotować PDF protokołu pomiarów");
      return false;
    } finally {
      setBusy(null);
    }
  }

  return (
    <section ref={root} tabIndex={-1} aria-label="Rozdzielnica i pomiary" data-testid="site-measure" className="space-y-3 outline-hidden">
      <h3 className="flex flex-wrap items-center gap-x-2 section-caps">
        <Zap className="size-4" aria-hidden />Rozdzielnica i pomiary
        <span aria-live="polite" className="font-normal normal-case tabular-nums" data-testid="site-measure-summary">{measureSummary(measure)}</span>
      </h3>
      <p className="ui-hint" data-testid="site-measure-notice">{MEASURE_NOTICE}</p>

      {draftSize(draft) > 0 && !sequence && (
        <Button type="button" variant={circuits.length === 0 ? "default" : "outline"} onClick={fromPoints} className="h-auto min-h-10 w-full whitespace-normal py-2 coarse:min-h-11" data-testid="site-measure-from-points">
          <ListPlus className="size-4" aria-hidden />{draft.create.length > 0 ? `Utwórz z punktów: ${circuitsPl(draft.create.length)}` : "Dopisz nowe punkty do obwodów"}
        </Button>
      )}

      {circuits.length > 1 && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-muted-foreground" data-testid="site-measure-progress">Zmierzone <span className="font-mono tabular-nums text-foreground">{measured} z {circuits.length}</span></p>
          <Button type="button" variant="chip" size="chip-md" aria-pressed={sequence} onClick={() => { if (settleFields(root.current)) setSequence(!sequence); }}>Wpisuj po kolei</Button>
        </div>
      )}

      {circuits.length === 0 ? (
        <StatusPanel size="inline" title="Brak obwodów" description="Wpisz nazwy obwodów z rozdzielnicy. Wyniki z miernika dopiszesz przy każdym z nich." />
      ) : sequence ? (
        <MeasureSequence site={site.id} circuits={circuits} canLeave={() => settleFields(root.current)} />
      ) : (
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
        <SortableContext items={circuits.map((c) => c.id)} strategy={verticalListSortingStrategy}>
        <ol className="space-y-2">
          {circuits.map((c, i) => (
            <MeasureCircuitRow key={c.id} site={site.id} circuit={c} index={i} count={circuits.length} open={openId === c.id}
              points={pointsText(wired.get(c.id) ?? [], rooms)} groups={groups}
              onToggle={() => toggle(c.id)} onMove={(to) => move(c.id, to)} onCopy={() => copy(c)} onRemove={() => remove(c)} />
          ))}
        </ol>
        </SortableContext>
        </DndContext>
      )}

      {full ? <p className="ui-hint">Jest już {circuitsPl(CIRCUITS_MAX)} — więcej nie zmieści się w jednym protokole.</p> : (
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); add(); }}>
          <Input value={name} onChange={(e) => setName(e.currentTarget.value)} maxLength={CIRCUIT_NAME_MAX} autoComplete="off" enterKeyHint="done"
            placeholder="np. Gniazda kuchnia" aria-label="Nazwa nowego obwodu" className="min-w-0 flex-1 coarse:h-11" />
          <Button type="submit" variant={circuits.length === 0 ? "default" : "outline"} disabled={!name.trim()} className="shrink-0 coarse:h-11">
            <Plus className="size-4" aria-hidden />Dodaj
          </Button>
        </form>
      )}

      {circuits.length > 0 && <BoardPrintMenu site={site} canPrint={() => settleFields(root.current)} />}

      {(circuits.length > 0 || Object.keys(head).length > 0) && (
        <>
          <div className="space-y-3 border-t border-border pt-3" role="group" aria-label="Dane protokołu">
            {suggestion && (
              <Button type="button" variant="chip-soft" size="chip" onClick={() => patchMeasureHead(site.id, suggestion)} className="max-w-full justify-start text-left" data-testid="site-measure-suggest">
                <History aria-hidden /><span className="min-w-0 break-words">Jak ostatnio: {[suggestion.person, suggestion.license, suggestion.meter].filter(Boolean).join(" · ")}</span>
              </Button>
            )}
            <div className="flex items-end gap-2">
              <DraftField label="Data pomiarów" type="date" min="2000-01-01" max="2100-12-31" className="flex-1" value={head.date ?? ""} instant={isMeasureDay}
                commit={(raw) => {
                  if (raw && !isMeasureDay(raw)) return "Wpisz pełną datę";
                  patchMeasureHead(site.id, { date: raw || undefined });
                  return null;
                }} />
              {head.date !== today && <Button type="button" variant="outline" onClick={() => patchMeasureHead(site.id, { date: today })} className="shrink-0 coarse:h-11">Dziś</Button>}
            </div>
            <DraftField label="Osoba wykonująca pomiary" maxLength={PERSON_MAX} placeholder="np. Jan Kowalski" {...textField("person")} />
            <DraftField label="Numer uprawnień" maxLength={LICENSE_MAX} {...textField("license")} />
            <DraftField label="Miernik" maxLength={METER_MAX} placeholder="model i numer seryjny" {...textField("meter")} />
            <Choice label="Układ sieci" value={head.grid} onChange={(grid) => patchMeasureHead(site.id, { grid })} options={GRIDS.map((g) => ({ value: g, label: g }))} />
            <Choice label="Napięcie próby izolacji" value={head.isoVolts} onChange={(isoVolts) => patchMeasureHead(site.id, { isoVolts })} options={ISO_VOLTS.map((v) => ({ value: v, label: `${v} V` }))} />
            <Choice label="Wynik oględzin" value={head.visual} onChange={(visual) => patchMeasureHead(site.id, { visual })}
              options={[{ value: "ok", label: VISUAL_LABEL.ok }, { value: "bad", label: VISUAL_LABEL.bad }]} />
            <DraftField label="Uwagi z oględzin" maxLength={VISUAL_NOTE_MAX} placeholder="np. brak osłony w rozdzielnicy" {...textField("visualNote")} />
          </div>

          <div className="flex items-center justify-between gap-3 border-y border-border py-3">
            <div className="min-w-0">
              <p className="ui-label">Podpis osoby z uprawnieniami</p>
              <p className="break-words text-sm text-muted-foreground" data-testid="site-measure-signature">
                {!head.signature ? "Jeszcze niepodpisany" : <>{head.signature.name || "Bez imienia"}, {dateDmy(head.signature.at)}{stale && <span className="block text-warning-ink">{STALE_SIGNATURE}</span>}</>}
              </p>
            </div>
            <Button type="button" variant="outline" onClick={() => { if (settleFields(root.current)) setSigning(true); }} disabled={circuits.length === 0 && !head.signature} className="shrink-0 coarse:h-11">
              <PenLine className="size-4" aria-hidden />{!head.signature ? "Podpisz" : stale ? "Podpisz ponownie" : "Zobacz podpis"}
            </Button>
          </div>

          {circuits.length > 0 && (
            <div className="space-y-2">
              {missing && <p className="ui-hint" data-testid="site-measure-missing">{missing}</p>}
              <div className="grid grid-cols-2 gap-2">
                <Button type="button" onClick={() => void onPdf("save")} disabled={busy !== null} loading={busy === "save"} className="coarse:h-11"><FileText className="size-4" aria-hidden />Zapisz PDF</Button>
                <Button type="button" variant="outline" onClick={() => void onPdf("share")} disabled={busy !== null} loading={busy === "share"} className="coarse:h-11"><Share2 className="size-4" aria-hidden />Udostępnij</Button>
              </div>
            </div>
          )}

          {inspectionFrom && (
            <MeasureNextInspection site={site} base={inspectionFrom} onNewProtocol={() => { if (settleFields(root.current)) setRenewing(true); }} />
          )}
        </>
      )}
      <NewProtocolDialog open={renewing} onOpenChange={setRenewing} onSavePdf={() => onPdf("save")} saving={busy === "save"} onConfirm={newProtocol} focusAfter={root} />
      <MeasureSignatureDialog site={site} measure={measure} open={signing} onOpenChange={setSigning} />
    </section>
  );
}
