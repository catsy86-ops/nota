import { useState } from "react";
import { BellRing, Check, CloudUpload, Download, FilePen, FileText, ShieldCheck, Trash2, Wallet } from "lucide-react";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { dateDmy, dayKeyDmy as day } from "@/lib/dateFormat";
import { localDayKey } from "@/lib/dayDone";
import { downloadBlob } from "@/lib/downloadBlob";
import { haptic } from "@/lib/haptics";
import { toast } from "@/lib/notify";
import { zlToGrosze } from "@/lib/format/money";
import { dniPl } from "@/lib/plural";
import { shareOrCopy } from "@/lib/shareOrCopy";
import { toastWithUndo } from "@/lib/undoToast";
import { amountInput, money, parseAmount } from "@/lib/study/billing";
import { bankAccountStore } from "@/lib/study/companyPrefs";
import { setJobMeta } from "@/lib/study/jobsStore";
import { settlesJob } from "@/lib/study/billingInvoice";
import type { Job } from "@/lib/study/jobs";
import { pdfFailed } from "@/lib/study/pdfOffline";
import { invoiceFileName } from "@/lib/ksef/fa3";
import { computeInvoice } from "@/lib/ksef/invoice";
import { ksefNumberProblem, ksefState, normalizeKsefNumber, type InvoiceBalance } from "@/lib/ksef/invoiceState";
import { addInvoicePayment, removeInvoicePayment, restoreInvoicePayment, setInvoiceKsefNumber, setInvoiceSent, useInvoicedBySite } from "@/lib/ksef/invoicesStore";
import { verifyRecord, type InvoiceRecord } from "@/lib/ksef/yInvoices";
import type { InvoiceStatus } from "@/lib/ksef/yInvoiceStatus";

const zl = (grosze: number) => money(grosze / 100);

async function downloadPdf(r: InvoiceRecord, status: InvoiceStatus | undefined, balance: InvoiceBalance | null) {
  try {
    const [{ buildInvoicePdf, invoicePdfName }, { sharePdf }] = await Promise.all([import("@/lib/ksef/invoicePdf"), import("@/lib/study/pdfWriter")]);
    const blob = await buildInvoicePdf(r, status?.ksefNumber, balance, !!status?.sentAt);
    if ((await sharePdf(blob, invoicePdfName(r.number))) === "downloaded") toast.success("Pobrano PDF faktury");
  } catch {
    pdfFailed("Nie udało się zrobić PDF faktury");
  }
}

// eslint-disable-next-line react-refresh/only-export-components -- jedna funkcja obok wiersza, którego dotyczy
export function downloadInvoiceXml(r: InvoiceRecord) {
  downloadBlob(new Blob([r.xml], { type: "application/xml;charset=utf-8" }), invoiceFileName(r.number));
}

/** Przypomnienie po terminie: gotowy tekst do wysłania klientowi (udostępnianie z telefonu albo schowek). */
async function remind(r: InvoiceRecord, balance: InvoiceBalance) {
  const account = r.invoice.payment?.account ?? bankAccountStore.get().trim();
  const text = [
    `Dzień dobry, przypominam o fakturze ${r.number} z ${day(r.invoice.issueDate)}.`,
    `Do zapłaty zostało ${zl(balance.due)}, termin minął ${day(r.invoice.payment!.dueDate!)}.`,
    ...(account ? [`Rachunek: ${account}`] : []),
    r.invoice.seller.name,
  ].join("\n");
  if ((await shareOrCopy({ title: `Przypomnienie: ${r.number}`, text })) === "copied") toast.success("Skopiowano przypomnienie");
}

interface InvoiceItemProps {
  record: InvoiceRecord;
  status: InvoiceStatus | undefined;
  /** Saldo; `null` dla korekty. */
  balance: InvoiceBalance | null;
  job: Job | undefined;
  duplicate: boolean;
  /** Nazwa zlecenia — tylko na wspólnej liście wszystkich faktur. */
  siteName?: string;
  onCorrect: () => void;
}

/**
 * Jedna faktura na liście (B3): numer i kwota, stan KSeF (A4), wpłaty (KW2) i pliki. Rekord jest niezmienny, więc wszystko,
 * co się tu zapisuje, trafia do osobnej mapy stanu.
 */
export function InvoiceItem({ record: r, status, balance, job, duplicate, siteName, onCorrect }: InvoiceItemProps) {
  const [panel, setPanel] = useState<"ksef" | "pay" | null>(null);
  const [hashOk, setHashOk] = useState(false);
  const [askPdf, setAskPdf] = useState(false);
  const ksef = ksefState(r, status);

  async function check() {
    setHashOk(false);
    const ok = await verifyRecord(r);
    setHashOk(ok);
    if (!ok) toast.error(`Faktura ${r.number}: skrót XML się nie zgadza — dane zostały zmienione po wystawieniu`);
    else toast.success(`Faktura ${r.number}: skrót zgodny`);
  }

  const overdue = balance && balance.overdueDays > 0;
  const payText = !balance ? null
    : balance.gross <= 0 ? "anulowana korektą"
    : balance.due === 0 ? "zapłacona"
    : overdue ? `po terminie ${dniPl(balance.overdueDays)}`
    : r.invoice.payment?.dueDate ? `do zapłaty do ${day(r.invoice.payment.dueDate)}` : "do zapłaty";
  const KSEF_TEXT = { consumer: "bez NIP nabywcy", todo: "do wgrania", sent: "wgrana", numbered: "ma numer" } as const;

  return (
    <li className="space-y-2 rounded-field border border-border p-3" data-testid="invoice-item">
      <div className="flex items-baseline justify-between gap-3">
        <p className="min-w-0 break-words text-sm">
          <span className="font-mono font-medium">{r.number}</span>
          {r.invoice.correction && <span className="ml-1.5 text-xs text-muted-foreground">korekta do {r.invoice.correction.originalNumber}</span>}
          {duplicate && <span className="ml-1.5 text-xs text-warning-ink">powtórzony numer</span>}
          {hashOk && <span className="ml-1.5 text-xs text-success-ink">skrót zgodny</span>}
        </p>
        <span className="shrink-0 font-mono text-sm tabular-nums">{zl(computeInvoice(r.invoice).gross)}</span>
      </div>
      <p className="ui-meta break-words">
        {[siteName, r.invoice.buyer.name, `z ${day(r.invoice.issueDate)}`].filter(Boolean).join(" · ")}
        {payText && <> · <span className={cn(overdue && "font-medium text-destructive-ink")} data-testid="invoice-pay-state">{payText}</span></>}
        {balance && balance.paid > 0 && balance.due > 0 && <> · zostało <span className="font-mono tabular-nums">{zl(balance.due)}</span></>}
      </p>
      <div className="flex flex-wrap gap-1.5">
        <Button type="button" variant="outline" size="sm" aria-expanded={panel === "ksef"} onClick={() => setPanel((p) => (p === "ksef" ? null : "ksef"))} className={cn("coarse:h-11", ksef === "todo" && "border-warning/60 bg-warning/10")} aria-label={`KSeF: ${KSEF_TEXT[ksef]} (faktura ${r.number})`} data-testid="invoice-ksef">
          {ksef === "todo" || ksef === "consumer" ? <CloudUpload className="size-4" aria-hidden /> : <Check className="size-4" aria-hidden />}KSeF: {KSEF_TEXT[ksef]}
        </Button>
        {balance && balance.gross > 0 && (
          <Button type="button" variant="outline" size="sm" aria-expanded={panel === "pay"} onClick={() => setPanel((p) => (p === "pay" ? null : "pay"))} className="coarse:h-11" aria-label={`Wpłaty do faktury ${r.number}`} data-testid="invoice-pay">
            <Wallet className="size-4" aria-hidden />Wpłaty
          </Button>
        )}
        {overdue && (
          <Button type="button" variant="outline" size="sm" onClick={() => void remind(r, balance)} className="coarse:h-11" aria-label={`Przypomnij o fakturze ${r.number}`} data-testid="invoice-remind">
            <BellRing className="size-4" aria-hidden />Przypomnij
          </Button>
        )}
      </div>
      {panel === "ksef" && <KsefPanel record={r} status={status} consumer={ksef === "consumer"} />}
      {panel === "pay" && balance && <PaymentsPanel record={r} status={status} balance={balance} job={job} />}
      <div className="-mx-1 flex flex-wrap gap-x-1 border-t border-border/50 pt-1.5 text-muted-foreground">
        <Button type="button" variant="ghost" size="sm" onClick={() => { if (ksef === "todo") setAskPdf(true); else void downloadPdf(r, status, balance); }} className="px-2 coarse:h-11" aria-label={`Pobierz PDF faktury ${r.number}`}><FileText className="size-4" aria-hidden />PDF</Button>
        <Button type="button" variant="ghost" size="sm" onClick={() => downloadInvoiceXml(r)} className="px-2 coarse:h-11" aria-label={`Pobierz XML faktury ${r.number}`}><Download className="size-4" aria-hidden />XML</Button>
        <Button type="button" variant="ghost" size="sm" onClick={onCorrect} className="px-2 coarse:h-11" aria-label={`Koryguj fakturę ${r.number}`} data-testid="invoice-correct"><FilePen className="size-4" aria-hidden />Koryguj</Button>
        <Button type="button" variant="ghost" size="sm" onClick={() => void check()} className="px-2 coarse:h-11" title="Czy plik faktury nie zmienił się od wystawienia"><ShieldCheck className="size-4" aria-hidden />Sprawdź</Button>
      </div>
      <AlertDialog open={askPdf} onOpenChange={setAskPdf}>
        <AlertDialogContent data-testid="invoice-pdf-unsent">
          <AlertDialogHeader>
            <AlertDialogTitle>Faktura nie jest wysłana do KSeF</AlertDialogTitle>
            <AlertDialogDescription>
              Nabywca {r.invoice.buyer.name} ma NIP, więc fakturę {r.number} trzeba wgrać do KSeF: pobierz XML, wgraj go i wpisz tu numer. PDF zrobiony teraz będzie miał napis „Niewysłana do KSeF”.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Wróć</AlertDialogCancel>
            <AlertDialogAction onClick={() => void downloadPdf(r, status, balance)}>Zrób PDF mimo to</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </li>
  );
}

function KsefPanel({ record: r, status, consumer }: { record: InvoiceRecord; status: InvoiceStatus | undefined; consumer: boolean }) {
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const number = status?.ksefNumber;

  function save() {
    const n = normalizeKsefNumber(text);
    const problem = ksefNumberProblem(n, r.invoice.seller.nip);
    if (problem) { setError(problem); haptic("warn"); return; }
    setInvoiceKsefNumber(r.id, n);
    setText("");
    setError(null);
    haptic("success");
    toast.success("Zapisano numer KSeF", { description: "Jest na PDF faktury i sam wypełni korektę." });
  }

  if (number) {
    return (
      <div className="space-y-1 rounded-field bg-muted/50 p-3 text-sm" data-testid="invoice-ksef-panel">
        <p className="ui-meta">Numer KSeF</p>
        <p className="break-all font-mono text-xs">{number}</p>
        <Button type="button" variant="ghost" size="sm" className="-ml-2 px-2 text-muted-foreground coarse:h-11"
          onClick={() => { setInvoiceKsefNumber(r.id, null); toastWithUndo("Usunięto numer KSeF", () => setInvoiceKsefNumber(r.id, number)); }}>
          <Trash2 className="size-4" aria-hidden />Usuń numer
        </Button>
      </div>
    );
  }
  return (
    <div className="space-y-2 rounded-field bg-muted/50 p-3 text-sm" data-testid="invoice-ksef-panel">
      <p className="ui-meta">
        {consumer ? "Nabywca nie ma NIP-u, więc KSeF nie jest obowiązkowy. Możesz ją wgrać dobrowolnie." : "Pobierz XML, wgraj go w aplikacji KSeF i wróć tu z numerem. Notatnik niczego sam nie wysyła."}
      </p>
      {status?.sentAt ? (
        <p className="flex flex-wrap items-center justify-between gap-2">
          <span>Wgrana {dateDmy(status.sentAt)}</span>
          <Button type="button" variant="ghost" size="sm" className="px-2 text-muted-foreground coarse:h-11" onClick={() => setInvoiceSent(r.id, null)}>Cofnij oznaczenie</Button>
        </p>
      ) : (
        <Button type="button" size="sm" variant="outline" className="coarse:h-11" onClick={() => { haptic("success"); setInvoiceSent(r.id, Date.now()); }}>
          <Check className="size-4" aria-hidden />Oznacz jako wgraną
        </Button>
      )}
      <label className="block space-y-1 text-xs text-muted-foreground">Numer KSeF z potwierdzenia
        <span className="flex gap-2">
          <Input value={text} onChange={(e) => { setText(e.target.value); setError(null); }} onKeyDown={(e) => { if (e.key === "Enter") save(); }}
            autoCapitalize="characters" autoCorrect="off" spellCheck={false} aria-invalid={error !== null} aria-describedby={error ? `ksef-err-${r.id}` : undefined} className="min-w-0 font-mono text-foreground coarse:h-11" />
          <Button type="button" onClick={save} disabled={!text.trim()} className="shrink-0 coarse:h-11">Zapisz</Button>
        </span>
      </label>
      {error && <p id={`ksef-err-${r.id}`} role="alert" className="text-xs text-destructive-ink">{error}</p>}
    </div>
  );
}

function PaymentsPanel({ record: r, status, balance, job }: { record: InvoiceRecord; status: InvoiceStatus | undefined; balance: InvoiceBalance; job: Job | undefined }) {
  const [text, setText] = useState("");
  const [when, setWhen] = useState(() => localDayKey());
  const invoiced = useInvoicedBySite().get(r.siteId);
  const payments = status?.payments ?? [];
  const own = payments.reduce((n, p) => n + p.amount, 0);

  function add() {
    // Puste pole = całość, którą zostało zapłacić (kwota jest w podpowiedzi).
    const v = text.trim() === "" ? balance.due / 100 : parseAmount(text);
    if (!v) { toast.error("Kwota: wpisz liczbę, np. 800 albo 799,50"); return; }
    const amount = zlToGrosze(v);
    const p = addInvoicePayment(r.id, amount, when);
    if (!p) { toast.error("Nie zapisano wpłaty: sprawdź kwotę i datę"); return; }
    setText("");
    haptic("success");
    const full = amount >= balance.due;
    if (full && settlesJob(r, job, invoiced, amount / 100)) {
      toast.success("Faktura zapłacona w całości", { duration: 10_000, action: { label: "Zlecenie: Zapłacone", onClick: () => setJobMeta(r.siteId, { status: "paid" }) } });
    } else toastWithUndo(full ? "Faktura zapłacona w całości" : `Zapisano wpłatę ${zl(amount)}`, () => removeInvoicePayment(r.id, p.id));
  }

  return (
    <div className="space-y-2 rounded-field bg-muted/50 p-3 text-sm" data-testid="invoice-payments">
      {balance.settledByJob ? (
        <p className="ui-meta">Zlecenie ma status „Zapłacone”, więc faktura jest rozliczona. Resztę poprawisz w zleceniu.</p>
      ) : (
        <p className="ui-meta">Wpłacono <span className="font-mono tabular-nums">{zl(balance.paid)}</span> z <span className="font-mono tabular-nums">{zl(balance.gross)}</span>{balance.paid > own && (r.source === "site" ? ", w tym wpłaty z rozliczenia budowy" : ", w tym zaliczka ze zlecenia")}</p>
      )}
      {payments.length > 0 && (
        <ul aria-label="Wpłaty do faktury">
          {payments.map((p) => (
            <li key={p.id} className="flex items-center justify-between gap-2">
              <span>{day(p.day)}</span>
              <span className="ml-auto font-mono tabular-nums">{zl(p.amount)}</span>
              <Button type="button" variant="ghost" size="icon-sm" aria-label={`Usuń wpłatę ${zl(p.amount)} z ${day(p.day)}`} className="text-muted-foreground"
                onClick={() => { removeInvoicePayment(r.id, p.id); toastWithUndo("Usunięto wpłatę", () => restoreInvoicePayment(r.id, p)); }}>
                <Trash2 className="size-4" aria-hidden />
              </Button>
            </li>
          ))}
        </ul>
      )}
      {balance.due > 0 && (
        <div className="flex flex-wrap items-end gap-2">
          <label className="space-y-1 text-xs text-muted-foreground">Kwota (zł)
            <Input inputMode="decimal" value={text} placeholder={amountInput(balance.due / 100)} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") add(); }} className="w-28 font-mono tabular-nums text-foreground coarse:h-11" />
          </label>
          <label className="space-y-1 text-xs text-muted-foreground">Dzień wpłaty
            <Input type="date" value={when} max={localDayKey()} onChange={(e) => setWhen(e.target.value)} className="w-40 text-foreground coarse:h-11" />
          </label>
          <Button type="button" onClick={add} className="coarse:h-11">Zapisz wpłatę</Button>
        </div>
      )}
    </div>
  );
}
