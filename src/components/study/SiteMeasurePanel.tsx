import { useRef, useState } from "react";
import { FileText, History, PenLine, Plus, Share2, Zap } from "lucide-react";
import { toast } from "sonner";
import { StatusPanel } from "@/components/StatusPanel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { dateDmy } from "@/lib/dateFormat";
import { dayKey } from "@/lib/dayKey";
import { downloadBlob } from "@/lib/downloadBlob";
import { haptic } from "@/lib/haptics";
import { ensureCompany } from "@/lib/study/company";
import { STALE_SIGNATURE } from "@/lib/study/handover";
import {
  buildMeasureProtocol, CIRCUIT_NAME_MAX, CIRCUITS_MAX, circuitsPl, hasResults, isMeasureDay, LICENSE_MAX, MEASURE_NOTICE, measureSignatureStale, measureSummary, METER_MAX, PERSON_MAX,
  type CircuitTest, type MeasureHead, type SiteMeasure,
} from "@/lib/study/measure";
import { addCircuit, copyCircuit, getSiteMeasure, patchMeasureHead, removeCircuit, restoreCircuit, useHeadSuggestion, useSiteMeasure } from "@/lib/study/measureStore";
import { pdfFailed } from "@/lib/study/pdfOffline";
import type { SiteInfo } from "@/lib/study/sites";
import { toastWithUndo } from "@/lib/undoToast";
import { DraftField } from "./DraftField";
import { MeasureCircuitRow } from "./MeasureCircuitRow";
import { MeasureSignatureDialog } from "./MeasureSignatureDialog";
import { settleFields } from "./settleFields";

/** Czego jeszcze nie ma w protokole — informacja, nie blokada: PDF z kreskami bywa potrzebny do wypełnienia ręcznie. */
function missingInfo({ circuits, head }: SiteMeasure): string {
  const bare = circuits.filter((c) => !hasResults(c)).length;
  const parts = [
    bare > 0 && `wyniki (${circuitsPl(bare)})`, !head.date && "data", !head.person && "osoba", !head.license && "numer uprawnień", !head.meter && "miernik", !head.signature && "podpis",
  ].filter(Boolean);
  return parts.length > 0 ? `Brakuje: ${parts.join(", ")}. Puste pola będą w PDF kreską.` : "";
}

/**
 * Protokół pomiarów instalacji elektrycznej na budowie: obwody z odczytami miernika, dane protokołu, podpis i PDF.
 * Aplikacja zapisuje wyniki i ich nie ocenia — bez progów i kolorów „w normie”; ocenę wybiera osoba mierząca.
 */
export function SiteMeasurePanel({ site, onlyWithData = false }: { site: SiteInfo; /** Nic nie pokazuj, dopóki budowa nie ma obwodów. */ onlyWithData?: boolean }) {
  const measure = useSiteMeasure(site.id);
  const suggestion = useHeadSuggestion(site.id);
  const { circuits, head } = measure;
  const root = useRef<HTMLElement>(null);
  const [name, setName] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const [signing, setSigning] = useState(false);
  const [busy, setBusy] = useState<"save" | "share" | null>(null);

  const stale = measureSignatureStale(measure);
  const full = circuits.length >= CIRCUITS_MAX;
  const missing = missingInfo(measure);
  const today = dayKey();

  function add() {
    if (!addCircuit(site.id, name)) return;
    setName("");
    haptic("success");
  }

  function toggle(id: string) {
    if (settleFields(root.current)) setOpenId(openId === id ? null : id);
  }

  function copy(c: CircuitTest) {
    const made = copyCircuit(site.id, c.id);
    if (!made) { toast.error(`Na budowie jest już ${circuitsPl(CIRCUITS_MAX)}`, { description: "Usuń niepotrzebny obwód, żeby dodać kolejny." }); return; }
    haptic("success");
    setOpenId(made.id);
    toast.success(`Dodano: ${made.name}`, { description: "Skopiowano nazwę i zabezpieczenie. Wyniki wpisz z miernika." });
  }

  function remove(c: CircuitTest) {
    const removed = removeCircuit(site.id, c.id);
    if (!removed) return;
    if (openId === c.id) setOpenId(null);
    toastWithUndo(`Usunięto obwód: ${c.name}`, () => { if (!restoreCircuit(site.id, removed)) throw new Error("Limit obwodów"); });
  }

  const textField = (key: "person" | "license" | "meter") => ({
    value: head[key] ?? "",
    commit: (raw: string) => { patchMeasureHead(site.id, { [key]: raw } satisfies Partial<MeasureHead>); return null; },
  });

  if (onlyWithData && circuits.length === 0) return null;

  async function onPdf(mode: "save" | "share") {
    if (!settleFields(root.current)) return;
    setBusy(mode);
    try {
      // Po `settleFields` dane mogą być świeższe niż te z renderu.
      const p = buildMeasureProtocol(site, getSiteMeasure(site.id));
      const [{ sharePdf, signatureDataUrl }, { buildMeasurePdf, measurePdfName }, { generateDocumentFingerprint, fingerprintCode }, { registerFingerprint }] = await Promise.all([
        import("@/lib/study/pdfWriter"), import("@/lib/study/measurePdf"), import("@/lib/study/documentFingerprint"), import("@/lib/study/fingerprintStore"),
      ]);
      const sig = p.signature ? await signatureDataUrl(p.signature) : undefined;
      const company = await ensureCompany();
      if (company === null) return;
      const fp = await generateDocumentFingerprint(JSON.stringify({ v: 1, kind: "pomiary", company, protocol: p })).catch(() => null);
      const blob = await buildMeasurePdf(p, { company, signatureDataUrl: sig, ...(fp ? { footer: `Odcisk dokumentu: ${fingerprintCode(fp.hash)}` } : {}) });
      if (fp) registerFingerprint({ hash: fp.hash, site: site.name, kind: "protokół pomiarów", at: fp.date });
      const file = measurePdfName(site.name);
      if (mode === "save") downloadBlob(blob, file);
      if (mode === "save" || await sharePdf(blob, file) === "downloaded") toast.success("Zapisano protokół pomiarów PDF");
    } catch {
      pdfFailed("Nie udało się przygotować PDF protokołu pomiarów");
    } finally {
      setBusy(null);
    }
  }

  return (
    <section ref={root} aria-label="Pomiary instalacji" data-testid="site-measure" className="space-y-3">
      <h3 className="flex flex-wrap items-center gap-x-2 section-caps">
        <Zap className="size-4" aria-hidden />Pomiary instalacji
        <span aria-live="polite" className="font-normal normal-case tabular-nums" data-testid="site-measure-summary">{measureSummary(measure)}</span>
      </h3>
      <p className="ui-hint" data-testid="site-measure-notice">{MEASURE_NOTICE}</p>

      {circuits.length === 0 ? (
        <StatusPanel size="inline" title="Brak obwodów" description="Wpisz nazwy obwodów z rozdzielnicy. Wyniki z miernika dopiszesz przy każdym z nich." />
      ) : (
        <ol className="space-y-2">
          {circuits.map((c, i) => (
            <MeasureCircuitRow key={c.id} site={site.id} circuit={c} index={i} open={openId === c.id}
              onToggle={() => toggle(c.id)} onCopy={() => copy(c)} onRemove={() => remove(c)} />
          ))}
        </ol>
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
        </>
      )}
      <MeasureSignatureDialog site={site} measure={measure} open={signing} onOpenChange={setSigning} />
    </section>
  );
}
