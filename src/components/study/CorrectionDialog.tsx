import { useMemo, useRef, useState } from "react";
import { FileCode2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Select } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { haptic } from "@/lib/haptics";
import { localDayKey } from "@/lib/dayDone";
import { amountInput, money, parseAmount, toGr } from "@/lib/study/billing";
import { computeInvoice, rateText, VAT_RATES, type InvoiceLine, type VatRate } from "@/lib/ksef/invoice";
import { latestInChain } from "@/lib/ksef/invoiceState";
import { getInvoices, getInvoiceStatuses, issueCorrection } from "@/lib/ksef/invoicesStore";
import type { InvoiceRecord } from "@/lib/ksef/yInvoices";
import { LastNumberField } from "./LastNumberField";
import { useLastNumber } from "./useLastNumber";

const fieldCls = "h-9 w-full rounded-field border border-input bg-background px-2 text-base text-foreground outline-hidden focus:ring-2 focus:ring-ring aria-invalid:border-destructive coarse:h-11 sm:text-sm";
const fromGrosze = (g: number) => money(g / 100);
/** Ilość w tysięcznych: „1 250,125” → 1250125; puste, zero albo złe → `undefined`. Faktura ma trzy miejsca po przecinku, `parseAmount` tylko dwa. */
function parseQtyMilli(raw: string): number | undefined {
  const t = raw.replace(/\s/g, "").replace(",", ".");
  return /^\d+(\.\d{0,3})?$/.test(t) ? Math.round(Number((Number(t) * 1000).toPrecision(15))) || undefined : undefined;
}

/** Wiersz formularza. Przy złym wpisie `line` trzyma ostatnią dobrą wartość, a flaga blokuje wystawienie. */
interface Row { uid: number; line: InvoiceLine; badQty?: boolean; badPrice?: boolean }

/**
 * Faktura korygująca (KSeF, ADR-6): z zapisanej faktury powstaje nowa, z pozycjami „przed” (z oryginału) i „po”
 * (edytowane tutaj). Oryginał się nie zmienia. Pusta lista pozycji po korekcie = anulowanie całości.
 */
export function CorrectionDialog({ record, onClose }: { record: InvoiceRecord | null; onClose: () => void }) {
  return (
    <Dialog open={record !== null} onOpenChange={(o) => { if (!o) onClose(); }}>
      {record && <CorrectionForm key={record.id} record={record} onClose={onClose} />}
    </Dialog>
  );
}

function CorrectionForm({ record, onClose }: { record: InvoiceRecord; onClose: () => void }) {
  const inv = record.invoice;
  // Punkt wyjścia: stan po ostatniej korekcie. Zapamiętany przy otwarciu, jak wiersze formularza.
  const [last] = useState(() => latestInChain(record, getInvoices()));
  const before = last.invoice.lines;
  /** `uid` utrzymuje pola formularza przy usuwaniu pozycji (klucz nie może być indeksem). */
  const [rows, setRows] = useState<Row[]>(() => before.map((l, uid) => ({ uid, line: { ...l } })));
  const lines: InvoiceLine[] = useMemo(() => rows.map((r) => r.line), [rows]);
  const [reason, setReason] = useState("");
  const [type, setType] = useState<1 | 2>(1);
  // A4: numer KSeF zapisany przy fakturze wypełnia pole sam.
  const [ksef, setKsef] = useState(() => getInvoiceStatuses().get(record.id)?.ksefNumber ?? "");
  const [ksefMissing, setKsefMissing] = useState(false);
  const list = useRef<HTMLUListElement>(null);
  const lastNumber = useLastNumber("FK");
  const lastInput = useRef<HTMLInputElement>(null);
  const [lastBad, setLastBad] = useState(false);
  const ksefInput = useRef<HTMLInputElement>(null);
  const hasBadField = rows.some((r) => r.badQty || r.badPrice);
  const [busy, setBusy] = useState(false);
  const [problems, setProblems] = useState<string[]>([]);

  const totals = useMemo(() => computeInvoice({ lines, priceMode: inv.priceMode, correction: { originalNumber: "", originalIssueDate: "", reason: "", type, linesBefore: before } }), [lines, inv.priceMode, before, type]);
  const patch = (i: number, p: Partial<InvoiceLine>, flags?: Pick<Row, "badQty" | "badPrice">) => setRows((rs) => rs.map((r, k) => (k === i ? { ...r, ...flags, line: { ...r.line, ...p } } : r)));
  const diff = (grosze: number) => (hasBadField ? "—" : fromGrosze(grosze));

  async function issue() {
    setProblems([]);
    if (hasBadField) {
      haptic("warn");
      list.current?.querySelector<HTMLElement>("[aria-invalid='true']")?.focus();
      return;
    }
    // Faktura wgrana do KSeF, a bez numeru: plik XML korekty podałby, że korygowana jest spoza KSeF.
    if (!ksef && getInvoiceStatuses().get(record.id)?.sentAt) {
      setKsefMissing(true);
      haptic("warn");
      ksefInput.current?.focus();
      return;
    }
    if (lastNumber.error) {
      setLastBad(true);
      haptic("warn");
      lastInput.current?.focus();
      return;
    }
    setBusy(true);
    try {
      lastNumber.save();
      const res = await issueCorrection(record, { lines, reason, type, ksefNumber: ksef, issueDate: localDayKey() });
      if (!res.ok) { setProblems(res.problems.map((p) => p.message)); haptic("warn"); return; }
      haptic("success");
      toast.success(`Wystawiono korektę ${res.record.number}`);
      onClose();
    } finally {
      setBusy(false);
    }
  }

  return (
    <DialogContent className="max-h-dialog overflow-y-auto sm:max-w-lg" data-testid="correction-dialog">
      <DialogHeader>
        <DialogTitle>Korekta faktury {record.number}</DialogTitle>
        <DialogDescription>
          Zmień pozycje tak, jak mają wyglądać po korekcie. Faktura {record.number} zostaje bez zmian; powstaje nowa faktura korygująca z różnicą.
          {last.id !== record.id && <> Pozycje poniżej są już po korekcie {last.number}.</>}
        </DialogDescription>
      </DialogHeader>

      <fieldset className="min-w-0 space-y-2">
        <legend className="section-caps">Pozycje po korekcie ({inv.priceMode === "gross" ? "ceny brutto" : "ceny netto"})</legend>
        {lines.length === 0 && <p className="text-sm text-muted-foreground">Brak pozycji — korekta anuluje całą fakturę.</p>}
        <ul ref={list} className="space-y-2">
          {rows.map(({ uid, line: l, badQty, badPrice }, i) => (
            <li key={uid} className="space-y-1 rounded-field border border-border p-2" data-testid="correction-line">
              <div className="flex items-center gap-2">
                <span className="min-w-0 flex-1 break-words text-sm font-medium">{l.name}</span>
                <Button type="button" variant="ghost" size="sm" onClick={() => setRows((rs) => rs.filter((_, k) => k !== i))} className="coarse:h-11" aria-label={`Usuń pozycję ${i + 1}`}>
                  <Trash2 className="size-4" aria-hidden />
                </Button>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <label className="space-y-0.5 text-xs text-muted-foreground">Ilość ({l.unit})
                  <input inputMode="decimal" defaultValue={amountInput(l.qtyMilli / 1000)} aria-label={`Ilość pozycji ${i + 1}`} aria-invalid={badQty} aria-describedby={badQty ? `corr-qty-${uid}` : undefined} onChange={(e) => { const qtyMilli = parseQtyMilli(e.target.value); patch(i, qtyMilli === undefined ? {} : { qtyMilli }, { badQty: qtyMilli === undefined }); }} className={cn(fieldCls, "font-mono")} />
                </label>
                <label className="space-y-0.5 text-xs text-muted-foreground">Cena (zł)
                  <input inputMode="decimal" defaultValue={amountInput(l.unitPrice / 100)} aria-label={`Cena pozycji ${i + 1}`} aria-invalid={badPrice} aria-describedby={badPrice ? `corr-price-${uid}` : undefined} onChange={(e) => { const n = parseAmount(e.target.value, true) ?? undefined; patch(i, n === undefined ? {} : { unitPrice: toGr(n) }, { badPrice: n === undefined }); }} className={cn(fieldCls, "font-mono")} />
                </label>
                <label className="space-y-0.5 text-xs text-muted-foreground">VAT
                  {l.rate === "zw" ? <span className="flex h-9 items-center text-sm text-foreground coarse:h-11">zw</span> : <Select value={l.rate} aria-label={`Stawka VAT pozycji ${i + 1}`} onChange={(e) => patch(i, { rate: Number(e.target.value) as VatRate })} size="sm" className="w-full">
                    {VAT_RATES.map((r) => <option key={r} value={r}>{rateText(r)}</option>)}
                  </Select>}
                </label>
              </div>
              {badQty && <p id={`corr-qty-${uid}`} role="alert" className="text-xs text-destructive-ink">Ilość: wpisz liczbę większą od zera, np. 2 albo 1,5</p>}
              {badPrice && <p id={`corr-price-${uid}`} role="alert" className="text-xs text-destructive-ink">Cena: wpisz kwotę, np. 800 albo 799,50</p>}
            </li>
          ))}
        </ul>
        <dl className="space-y-0.5 border-t border-dashed border-border pt-1 text-sm">
          <div className="flex justify-between"><dt className="text-muted-foreground">Różnica netto</dt><dd className="font-mono tabular-nums">{diff(totals.net)}</dd></div>
          <div className="flex justify-between"><dt className="text-muted-foreground">Różnica VAT</dt><dd className="font-mono tabular-nums">{diff(totals.vat)}</dd></div>
          <div className="flex justify-between text-base font-semibold"><dt>Różnica brutto</dt><dd className="font-mono tabular-nums" data-testid="correction-gross">{diff(totals.gross)}</dd></div>
        </dl>
      </fieldset>

      <fieldset className="min-w-0 space-y-2">
        <legend className="section-caps">Powód i skutek</legend>
        <input aria-label="Przyczyna korekty" placeholder="Przyczyna korekty, np. rabat, błąd w cenie" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={256} className={fieldCls} />
        <label className="space-y-1 text-xs text-muted-foreground">Skutek w ewidencji VAT
          <Select aria-label="Skutek korekty" value={type} onChange={(e) => setType(Number(e.target.value) as 1 | 2)} size="sm" className="w-full">
            <option value={1}>W dacie faktury pierwotnej (np. błąd)</option>
            <option value={2}>W dacie korekty (np. rabat po sprzedaży)</option>
          </Select>
        </label>
        <input ref={ksefInput} aria-label="Numer KSeF faktury korygowanej" placeholder="Numer KSeF faktury korygowanej (jeśli wgrana)" value={ksef} onChange={(e) => { setKsef(e.target.value.trim()); setKsefMissing(false); }} aria-invalid={ksefMissing} aria-describedby={ksefMissing ? "corr-ksef" : undefined} className={cn(fieldCls, "font-mono")} />
        {ksefMissing && <p id="corr-ksef" role="alert" className="text-xs text-destructive-ink">Ta faktura jest oznaczona jako wgrana do KSeF. Wpisz jej numer KSeF z potwierdzenia.</p>}
      </fieldset>

      <LastNumberField state={lastNumber} inputRef={lastInput} aria-invalid={lastBad && lastNumber.error !== null} aria-describedby={lastBad && lastNumber.error ? "corr-last" : undefined} className={cn(fieldCls, "font-mono")} />
      {lastBad && lastNumber.error && <p id="corr-last" role="alert" className="text-xs text-destructive-ink">{lastNumber.error}</p>}

      {problems.length > 0 && (
        <div className="rounded-field border border-destructive/40 bg-destructive/5 p-2 text-sm text-destructive-ink" role="alert" data-testid="correction-problems">
          <ul className="space-y-0.5">{problems.map((p) => <li key={p}>{p}</li>)}</ul>
        </div>
      )}

      <Button type="button" onClick={() => void issue()} disabled={busy} className="w-full coarse:h-11" data-testid="correction-issue">
        <FileCode2 className="size-4" aria-hidden />Wystaw korektę
      </Button>
    </DialogContent>
  );
}
