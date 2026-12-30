import { useMemo, useRef, useState } from "react";
import { FileCode2 } from "lucide-react";
import { toast } from "sonner";
import { Select } from "@/components/ui/select";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";
import { buttonVariants } from "@/components/ui/button-variants";
import { LinkButton } from "@/components/ui/link-button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { haptic } from "@/lib/haptics";
import { localDayKey } from "@/lib/dayDone";
import { money, toGr, type BilledInvoices, type BillingStatement } from "@/lib/study/billing";
import { cleanAccount } from "@/lib/paymentDetails";
import { BANK_ACCOUNT_MAX, bankAccountStore, companyNameStore, setBankAccount, setCompanyName } from "@/lib/study/companyPrefs";
import { doneTime, quoteSummary, type Job } from "@/lib/study/jobs";
import { linesFromJob } from "@/lib/study/toInvoice";
import { billingPriceMode, linesFromBilling } from "@/lib/study/billingInvoice";
import { useSitePaid } from "@/lib/study/billingStore";
import type { SiteInfo } from "@/lib/study/sites";
import { DEMO_SITE_ID } from "@/lib/study/siteKey";
import { computeInvoice, DEFAULT_EXEMPTION, EXEMPTION_MAX, invoiceGaps, rateText, splitPaymentApplies, validateInvoice, VAT_RATES, type Invoice, type InvoiceProblem, type PriceMode, type VatRate } from "@/lib/ksef/invoice";
import { issueInvoice, seriesUsedElsewhere, useInvoices, useInvoiceStatuses } from "@/lib/ksef/invoicesStore";
import { findDuplicateNumbers } from "@/lib/ksef/numbering";
import { getDeviceId, sellerStore, setSeller, useSeries, type SellerPrefs } from "@/lib/ksef/sellerPrefs";
import { CorrectionDialog } from "./CorrectionDialog";
import { downloadInvoiceXml, InvoiceItem } from "./InvoiceItem";
import { LastNumberField } from "./LastNumberField";
import { useLastNumber } from "./useLastNumber";
import { useSiteClient } from "@/lib/clients/store";
import { buyerDiffers, buyerFromClient, createClientFromBuyer, saveBuyerToClient } from "@/lib/clients/siteClient";
import { invoiceBalances } from "@/lib/ksef/invoiceState";
import type { InvoiceRecord } from "@/lib/ksef/yInvoices";
import { useNow } from "@/lib/dayClock";
import { useTrackUse } from "@/lib/study/usage";

const fieldCls = "h-9 w-full rounded-field border border-input bg-background px-2 text-base text-foreground outline-hidden focus:ring-2 focus:ring-ring aria-invalid:border-destructive coarse:h-11 sm:text-sm";
const fromGrosze = (g: number) => money(g / 100);

const PAYMENT_FORMS: ReadonlyArray<{ id: 1 | 2 | 6 | 7; label: string }> = [
  { id: 6, label: "Przelew" }, { id: 1, label: "Gotówka" }, { id: 2, label: "Karta" }, { id: 7, label: "Płatność mobilna" },
];

const addDays = (key: string, days: number) => {
  const d = new Date(`${key}T12:00:00`);
  d.setDate(d.getDate() + days);
  return localDayKey(d);
};

/**
 * KSeF Etap 1 (ADR-6): wystawianie faktury VAT z wyceny zlecenia. Dane sprzedawcy i nabywcy do uzupełnienia, wybór cen
 * (netto/brutto) i stawki VAT; po wystawieniu faktura jest niezmienna, a XML FA(3) do pobrania i wgrania do KSeF
 * (aplikacja niczego nie wysyła). Lista poniżej pokazuje faktury tej budowy ze znacznikiem zgodności skrótu.
 */
export function InvoiceDialog({ open, onOpenChange, site, job, billing }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  site: SiteInfo;
} & (
  /** Pozycje z wyceny zlecenia… */
  | { job: Job; billing?: undefined }
  /** …albo z rozliczenia budowy (KW1). */
  | { job?: undefined; billing: { statement: BillingStatement; billed: BilledInvoices | undefined } }
)) {
  useTrackUse("faktura", open);
  const series = useSeries();
  const all = useInvoices();
  const statuses = useInvoiceStatuses();
  const now = useNow(0);
  const mine = useMemo(() => all.filter((r) => r.siteId === site.id && (r.source === "site") === !job), [all, site.id, job]);
  const duplicates = useMemo(() => new Set(findDuplicateNumbers(all.map((r) => r.number))), [all]);
  const today = localDayKey();
  const sitePaid = useSitePaid();
  const balances = useMemo(() => invoiceBalances(mine, statuses, { job: () => job, sitePaid }, now), [mine, statuses, job, sitePaid, now]);
  const seriesShared = useMemo(() => seriesUsedElsewhere(all, series, getDeviceId()), [all, series]);

  const [{ vat, ...seller }, setSellerState] = useState<SellerPrefs>(() => {
    const s = sellerStore.get();
    return { ...s, name: s.name || companyNameStore.get() };
  });
  // Nabywca z kartoteki klientów (plan wycen i klientów, 2.2); bez klienta — inwestor z karty budowy, NIP do wpisania.
  // Nazwa budowy („Lipowa 5”) nigdy nie jest nabywcą: na niezmiennej fakturze wymagałaby korekty.
  const client = useSiteClient(site.id);
  const [buyer, setBuyer] = useState(() => (client ? buyerFromClient(client) : { name: site.investor ?? "", nip: "", address1: site.address, address2: "" }));
  // Tryb cen i stawka z wyceny (3.2): „Ceny netto + VAT” → netto, „brutto” albo bez VAT → brutto jak dotąd.
  const [chosenMode, setPriceMode] = useState<PriceMode>(job ? (job.doc?.vatMode === "net" ? "net" : "gross") : billingPriceMode(billing.billed));
  const [chosenRate, setRate] = useState<VatRate>(job?.doc?.vatRate ?? 23);
  // Zwolniony z VAT: jedna stawka „zw” na wszystkich pozycjach, ceny bez podziału na netto i brutto.
  const exempt = vat === "exempt";
  const priceMode: PriceMode = exempt ? "net" : chosenMode;
  const rate: VatRate = exempt ? "zw" : chosenRate;
  const exemption = seller.exemption ?? DEFAULT_EXEMPTION;
  /** Stawki ustawione osobno dla pozycji (indeks → stawka); zmiana stawki ogólnej je zeruje. */
  const [overrides, setOverrides] = useState<Record<number, VatRate>>({});
  const [form, setForm] = useState<1 | 2 | 6 | 7>(6);
  const [due, setDue] = useState(() => addDays(today, 14));
  const [saleDate, setSaleDate] = useState(() => { const done = job && doneTime(job); return done ? localDayKey(new Date(done)) : today; });
  const [busy, setBusy] = useState(false);
  const [problems, setProblems] = useState<InvoiceProblem[]>([]);
  const formRef = useRef<HTMLDivElement>(null);
  /** Pole z błędem: zaznaczone i powiązane ze zdaniem na liście pod formularzem. */
  const mark = (field: string) => ({ "data-field": field, ...(problems.some((p) => p.field === field) ? { "aria-invalid": true, "aria-describedby": `invoice-${field}` } : {}) });
  const lastNumber = useLastNumber("FV");
  const [correcting, setCorrecting] = useState<InvoiceRecord | null>(null);

  // Konto w postaci kanonicznej (IBAN bez spacji); zły numer zostaje surowy, żeby `validateInvoice` go pokazał.
  const [accountText, setAccountText] = useState(() => bankAccountStore.get());
  const account = useMemo(() => { const raw = accountText.trim(); return cleanAccount(raw).value || raw; }, [accountText]);
  const lines = useMemo(() => (job ? linesFromJob(job, rate) : linesFromBilling(billing.statement, billing.billed, rate)).map((l, i) => (exempt || overrides[i] === undefined ? l : { ...l, rate: overrides[i] })), [job, billing, rate, exempt, overrides]);
  /** Podzielona płatność: pytanie tylko przy firmie powyżej progu; wybór nie zostaje, gdy kwota albo nabywca się zmienią. */
  const [splitChecked, setSplitChecked] = useState(false);
  const askSplit = useMemo(() => splitPaymentApplies({ buyer, lines, priceMode }), [buyer, lines, priceMode]);
  const splitPayment = askSplit && splitChecked;
  const { name: sName, nip: sNip, address1: sAddress1, address2: sAddress2 } = seller;
  const draft: Omit<Invoice, "number"> = useMemo(() => ({
    issueDate: today, saleDate, seller: { name: sName, nip: sNip, address1: sAddress1, address2: sAddress2 }, buyer, priceMode, lines,
    payment: { form, ...(form === 6 || form === 2 ? { dueDate: due } : {}), ...(form === 6 && account ? { account } : {}) },
    ...(exempt ? { exemption: exemption.trim() } : {}),
    ...(splitPayment ? { splitPayment: true as const } : {}),
  }), [today, saleDate, sName, sNip, sAddress1, sAddress2, buyer, priceMode, lines, form, due, account, exempt, exemption, splitPayment]);
  const totals = useMemo(() => computeInvoice({ lines, priceMode }), [lines, priceMode]);

  /** Starsza wycena liczyła wartości bez zaokrąglania cen jednostkowych: różnicę widać przed wystawieniem, nie u klienta. */
  const quoted = job ? quoteSummary(job).payable : undefined;
  const sameVat = Object.keys(overrides).length === 0 && (!job?.doc?.vatMode || (rate === job.doc.vatRate && priceMode === job.doc.vatMode));
  const roundingGap = quoted !== undefined && (exempt || (sameVat && (job?.doc?.vatMode || priceMode === "gross"))) && toGr(quoted) !== totals.gross;

  /** Zlecenie ma już fakturę, której korekty nie wyzerowały: druga na to samo to zwykle podwójne stuknięcie (audyt P4). */
  const already = job ? mine.find((r) => (balances.get(r.id)?.gross ?? 0) > 0) : undefined;
  const [askAgain, setAskAgain] = useState(false);
  /** Braki do obejrzenia przed wystawieniem; `null` = okno zamknięte. */
  const [gaps, setGaps] = useState<InvoiceProblem[] | null>(null);
  /** Zamknięcie okna braków bez wystawiania: fokus idzie na pierwsze puste pole, więc od razu można pisać. */
  const backToForm = useRef(false);
  const demo = site.id === DEMO_SITE_ID;

  /** Pokazuje problemy i stawia fokus na pierwszym złym polu w kolejności formularza; reszta jest na liście obok przycisku. */
  function showProblems(list: InvoiceProblem[]) {
    setProblems(list);
    haptic("warn");
    focusField(list);
  }
  function focusField(list: InvoiceProblem[]) {
    const bad = new Set(list.map((p) => p.field));
    [...(formRef.current?.querySelectorAll<HTMLElement>("[data-field]") ?? [])].find((el) => bad.has(el.dataset.field!))?.focus();
  }

  /** Najpierw błędy (blokują), potem braki do potwierdzenia, na końcu pytanie o drugą fakturę. */
  function start(skipGaps = false) {
    const wrong = [
      ...(lastNumber.error ? [{ field: "lastNumber", message: lastNumber.error }] : []),
      ...(vat ? [] : [{ field: "seller.vat", message: "Zaznacz, czy sprzedawca jest czynnym podatnikiem VAT." }]),
      ...validateInvoice({ ...draft, number: "FV/A/2026/001" }),
    ];
    if (wrong.length > 0) { showProblems(wrong); return; }
    setProblems([]);
    const missing = skipGaps ? [] : invoiceGaps(draft);
    if (missing.length > 0) { backToForm.current = true; setGaps(missing); }
    else if (already) setAskAgain(true);
    else void issue();
  }

  async function issue() {
    setAskAgain(false);
    setBusy(true);
    setProblems([]);
    try {
      lastNumber.save();
      const res = await issueInvoice(site.id, draft, undefined, job ? undefined : "site");
      if (!res.ok) { showProblems(res.problems); return; }
      setSeller({ ...seller, vat });
      // „Dane firmy” są wspólne: nazwa wpisana pierwszy raz na fakturze trafia też na wyceny i protokoły.
      if (!companyNameStore.get()) setCompanyName(seller.name);
      if (form === 6 && account && accountText !== bankAccountStore.get()) setBankAccount(accountText);
      haptic("success");
      toast.success(`Wystawiono fakturę ${res.record.number}`, { action: { label: "Pobierz XML", onClick: () => downloadInvoiceXml(res.record) } });
    } finally {
      setBusy(false);
    }
  }

  const set = (k: "name" | "nip" | "address1" | "address2") => (e: React.ChangeEvent<HTMLInputElement>) => setSellerState((s) => ({ ...s, [k]: e.target.value }));
  const setB = (k: "name" | "nip" | "address1" | "address2") => (e: React.ChangeEvent<HTMLInputElement>) => setBuyer((s) => ({ ...s, [k]: e.target.value }));
  const FIELD_NAME = { name: "nazwę", nip: "NIP", address: "adres" } as const;
  function saveBuyer() {
    if (!client) return;
    const r = saveBuyerToClient(client.id, buyer);
    if (r.ok) toast.success(`Zapisano dane nabywcy u klienta: ${client.name}`);
    else toast.error(`Nie zapisano u klienta: sprawdź ${FIELD_NAME[r.field]}`);
  }
  function addBuyerToClients() {
    const c = createClientFromBuyer(site.id, buyer);
    if (c) toast.success(`Dodano klienta: ${c.name}`);
    else toast.error("Nie dodano klienta: sprawdź nazwę i NIP", { description: "Nazwa nie może być pusta, a NIP musi mieć poprawną sumę kontrolną." });
  }
  const quickProblems = validateInvoice({ ...draft, number: "FV/A/2026/001" }).length;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent ref={formRef} className="max-h-dialog overflow-y-auto sm:max-w-lg" data-testid="invoice-dialog">
        <DialogHeader>
          <DialogTitle>Faktura dla „{site.name}”</DialogTitle>
          <DialogDescription>
            {job ? "Pozycje z wyceny." : "Pozycje z rozliczenia budowy, bez tego, co już jest na fakturach."} Po wystawieniu faktury nie da się zmienić — poprawia ją tylko korekta (przycisk „Koryguj” przy fakturze). Aplikacja zapisuje plik XML (FA(3)),
            który wgrasz do KSeF albo przekażesz księgowej; niczego sama nie wysyła.
          </DialogDescription>
        </DialogHeader>

        <fieldset className="min-w-0 space-y-2">
          <legend className="section-caps">Sprzedawca (seria numeracji tego telefonu: {series})</legend>
          {seriesShared && (
            <p role="alert" className="rounded-control bg-warning/15 px-2 py-1.5 text-xs text-foreground">
              W serii {series} są faktury z innego urządzenia. Ustaw w Ustawieniach inną serię na tym telefonie, inaczej numery mogą się powtórzyć.
            </p>
          )}
          <LastNumberField state={lastNumber} {...mark("lastNumber")} className={cn(fieldCls, "font-mono")} />
          <div className="flex flex-wrap gap-2" role="group" aria-label="Sprzedawca a VAT" aria-describedby={problems.some((p) => p.field === "seller.vat") ? "invoice-seller.vat" : undefined}>
            {([["active", "Czynny podatnik VAT"], ["exempt", "Zwolniony z VAT"]] as const).map(([v, label]) => (
              <button key={v} type="button" data-field="seller.vat" aria-pressed={vat === v} onClick={() => { setSellerState((s) => ({ ...s, vat: v })); setProblems((l) => l.filter((p) => p.field !== "seller.vat")); setSeller({ ...sellerStore.get(), vat: v }); }}
                className={cn("pressable rounded-full border px-3 py-1 text-sm coarse:min-h-11", vat === v ? "border-primary bg-primary/10 font-medium" : "border-border text-muted-foreground")}>
                {label}
              </button>
            ))}
          </div>
          {exempt && (
            <div className="space-y-1" data-testid="invoice-exempt">
              <label className="block space-y-1 text-xs text-muted-foreground">Podstawa zwolnienia z VAT
                <input {...mark("exemption")} value={exemption} onChange={(e) => setSellerState((s) => ({ ...s, exemption: e.target.value }))} maxLength={EXEMPTION_MAX} className={fieldCls} />
              </label>
              <p className="ui-hint">Faktura będzie bez VAT, ze stawką „zw”. Najczęściej to art. 113 ust. 1 (mały obrót), a w roku założenia firmy ust. 9. Nie masz pewności? Zapytaj księgową.</p>
            </div>
          )}
          <input {...mark("seller.name")} aria-label="Nazwa sprzedawcy" placeholder="Nazwa firmy" value={seller.name} onChange={set("name")} className={fieldCls} />
          <div className="grid grid-cols-2 gap-2">
            <input {...mark("seller.nip")} aria-label="NIP sprzedawcy" placeholder="NIP" inputMode="numeric" value={seller.nip} onChange={set("nip")} className={cn(fieldCls, "font-mono")} />
            <input {...mark("seller.address")} aria-label="Adres sprzedawcy" placeholder="Ulica i numer" value={seller.address1} onChange={set("address1")} className={fieldCls} />
          </div>
          <input data-field="seller.address2" aria-label="Kod i miejscowość sprzedawcy" placeholder="Kod pocztowy i miejscowość" value={seller.address2 ?? ""} onChange={set("address2")} className={fieldCls} />
        </fieldset>

        <fieldset className="min-w-0 space-y-2">
          <legend className="section-caps">Nabywca</legend>
          <input {...mark("buyer.name")} aria-label="Nazwa nabywcy" placeholder="Imię i nazwisko albo firma" value={buyer.name} onChange={setB("name")} className={fieldCls} />
          <div className="grid grid-cols-2 gap-2">
            <input {...mark("buyer.nip")} aria-label="NIP nabywcy" placeholder="NIP (puste = konsument)" inputMode="numeric" value={buyer.nip} onChange={setB("nip")} className={cn(fieldCls, "font-mono")} />
            <input {...mark("buyer.address")} aria-label="Adres nabywcy" placeholder="Adres" value={buyer.address1} onChange={setB("address1")} className={fieldCls} />
          </div>
          <input aria-label="Kod i miejscowość nabywcy" placeholder="Kod pocztowy i miejscowość" value={buyer.address2} onChange={setB("address2")} className={fieldCls} />
          {client ? (
            <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground" data-testid="buyer-client">
              <span>Z kartoteki: {client.name}</span>
              {buyerDiffers(buyer, client) && (
                <>
                  <LinkButton onClick={() => setBuyer(buyerFromClient(client))} className="pressable underline underline-offset-2 hover:text-foreground">Przywróć dane klienta</LinkButton>
                  <LinkButton onClick={saveBuyer} className="pressable underline underline-offset-2 hover:text-foreground" data-testid="buyer-save">Zapisz u klienta</LinkButton>
                </>
              )}
            </div>
          ) : buyer.name.trim() ? (
            <LinkButton onClick={addBuyerToClients} className="pressable text-xs text-muted-foreground underline underline-offset-2 hover:text-foreground" data-testid="buyer-add">Dodaj nabywcę do klientów</LinkButton>
          ) : null}
        </fieldset>

        <fieldset className="min-w-0 space-y-2">
          <legend className="section-caps">{exempt ? "Pozycje" : "Ceny i VAT"}</legend>
          {job?.doc?.discount !== undefined && (
            <p className="ui-hint" data-testid="invoice-discount">Rabat z wyceny ({job.doc.discount}%) jest wliczony w ceny pozycji.</p>
          )}
          {!exempt && <div className="flex flex-wrap items-center gap-2" role="group" aria-label={job ? "Ceny w wycenie są" : "Kwoty w rozliczeniu są"}>
            {(["gross", "net"] as const).map((m) => (
              <button key={m} type="button" aria-pressed={priceMode === m} onClick={() => setPriceMode(m)}
                className={cn("pressable rounded-full border px-3 py-1 text-sm coarse:min-h-11", priceMode === m ? "border-primary bg-primary/10 font-medium" : "border-border text-muted-foreground")}>
                {m === "gross" ? "Ceny brutto" : "Ceny netto"}
              </button>
            ))}
            <label className="ml-auto flex items-center gap-1.5 text-sm">
              Stawka VAT dla wszystkich
              <Select aria-label="Stawka VAT dla wszystkich" value={rate} onChange={(e) => { setRate(Number(e.target.value) as VatRate); setOverrides({}); }} size="sm">
                {VAT_RATES.map((r) => <option key={r} value={r}>{r === 0 ? "0% (krajowa)" : `${r}%`}</option>)}
              </Select>
            </label>
          </div>}
          <ul className="space-y-1 text-sm" aria-label="Pozycje faktury">
            {lines.map((l, i) => (
              <li key={i} className="flex flex-wrap items-baseline justify-end gap-x-2 gap-y-1 sm:flex-nowrap" data-testid="invoice-line">
                <span className="min-w-0 flex-1 break-words phone:basis-full">{l.name}</span>
                <span className="shrink-0 font-mono text-xs tabular-nums text-muted-foreground">{l.qtyMilli / 1000} {l.unit}</span>
                {!exempt && <Select aria-label={`Stawka VAT pozycji ${i + 1}`} value={l.rate} onChange={(e) => setOverrides((o) => ({ ...o, [i]: Number(e.target.value) as VatRate }))} size="sm" className="shrink-0">
                  {VAT_RATES.map((r) => <option key={r} value={r}>{rateText(r)}</option>)}
                </Select>}
                <span className="shrink-0 font-mono tabular-nums">{fromGrosze(totals.lines[i].gross)}</span>
              </li>
            ))}
          </ul>
          <dl className="space-y-0.5 border-t border-dashed border-border pt-1 text-sm">
            {!exempt && <div className="flex justify-between"><dt className="text-muted-foreground">Netto</dt><dd className="font-mono tabular-nums">{fromGrosze(totals.net)}</dd></div>}
            {!exempt && <div className="flex justify-between"><dt className="text-muted-foreground">VAT</dt><dd className="font-mono tabular-nums">{fromGrosze(totals.vat)}</dd></div>}
            <div className="flex justify-between text-base font-semibold"><dt>{exempt ? "Razem, bez VAT" : "Brutto"}</dt><dd className="font-mono tabular-nums" data-testid="invoice-gross">{fromGrosze(totals.gross)}</dd></div>
          </dl>
          {roundingGap && (
            <p role="status" className="rounded-control bg-warning/15 px-2 py-1.5 text-sm text-foreground" data-testid="invoice-quote-gap">
              Wycena jest na {money(quoted!)}, a faktura na {fromGrosze(totals.gross)}, bo {exempt && job?.doc?.vatMode === "net" ? "wycena dolicza VAT, a Ty jesteś z niego zwolniony. Popraw VAT w wycenie." : "na fakturze ceny jednostkowe są zaokrąglone do grosza."}
            </p>
          )}
        </fieldset>

        <fieldset className="min-w-0 grid grid-cols-2 gap-2">
          <legend className="mb-1 section-caps">Płatność i data</legend>
          <label className="space-y-1 text-xs text-muted-foreground">Forma płatności
            <Select aria-label="Forma płatności" value={form} onChange={(e) => setForm(Number(e.target.value) as 1 | 2 | 6 | 7)} size="sm" className="w-full">
              {PAYMENT_FORMS.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
            </Select>
          </label>
          <label className="space-y-1 text-xs text-muted-foreground">Termin płatności
            <input {...mark("payment.dueDate")} type="date" value={due} onChange={(e) => setDue(e.target.value)} disabled={form === 1 || form === 7} className={fieldCls} />
          </label>
          {form === 6 && (
            <label className="col-span-2 space-y-1 text-xs text-muted-foreground">Numer konta do przelewu
              <input {...mark("payment.account")} value={accountText} onChange={(e) => setAccountText(e.target.value)} maxLength={BANK_ACCOUNT_MAX} inputMode="numeric" autoComplete="off" placeholder="26 cyfr" className={cn(fieldCls, "font-mono")} />
            </label>
          )}
          {askSplit && (
            <div className="col-span-2 space-y-1 rounded-control bg-warning/15 px-2 py-1.5" data-testid="invoice-split">
              <label className="flex items-center gap-2 text-sm text-foreground coarse:min-h-11">
                <Checkbox data-field="splitPayment" checked={splitChecked} onCheckedChange={(v) => setSplitChecked(v === true)} aria-describedby="invoice-split-hint" />
                Mechanizm podzielonej płatności
              </label>
              <p id="invoice-split-hint" className="text-xs text-foreground">Faktura dla firmy powyżej 15 000 zł. Przy robotach budowlanych i instalacyjnych ten dopisek jest zwykle obowiązkowy. Nie masz pewności? Zapytaj księgową.</p>
            </div>
          )}
          <label className="col-span-2 space-y-1 text-xs text-muted-foreground">Data wykonania usługi
            <input {...mark("saleDate")} type="date" value={saleDate} max={today} onChange={(e) => setSaleDate(e.target.value)} className={fieldCls} />
          </label>
        </fieldset>

        {problems.length > 0 && (
          <div className="rounded-field border border-destructive/40 bg-destructive/5 p-2 text-sm text-destructive-ink" role="alert" data-testid="invoice-problems">
            <ul className="space-y-0.5">
              {problems.map((p) => <li key={`${p.field}-${p.message}`} id={`invoice-${p.field}`}>{p.message}</li>)}
            </ul>
          </div>
        )}

        {demo && <p className="ui-hint" data-testid="invoice-demo">To przykładowa budowa. Faktura dostałaby prawdziwy numer i nie dałoby się jej usunąć, więc wystawisz ją dopiero we własnej budowie.</p>}
        <Button type="button" onClick={() => start()} disabled={busy || demo || lines.length === 0} className="w-full coarse:h-11" data-testid="invoice-issue">
          <FileCode2 className="size-4" aria-hidden />Wystaw fakturę{quickProblems > 0 && " (uzupełnij dane)"}
        </Button>

        {mine.length > 0 && (
          <section aria-label="Wystawione faktury tej budowy" className="space-y-1 border-t border-dashed border-border pt-2" data-testid="invoice-list">
            <h4 className="section-caps">Wystawione</h4>
            <ul className="space-y-2">
              {mine.map((r) => (
                <InvoiceItem key={r.id} record={r} status={statuses.get(r.id)} balance={balances.get(r.id) ?? null} job={job} duplicate={duplicates.has(r.number)} onCorrect={() => setCorrecting(r)} />
              ))}
            </ul>
          </section>
        )}
      </DialogContent>
      <AlertDialog open={gaps !== null} onOpenChange={(o) => { if (!o) setGaps(null); }}>
        <AlertDialogContent data-testid="invoice-gaps" onCloseAutoFocus={(e) => { if (backToForm.current) { e.preventDefault(); focusField(invoiceGaps(draft)); } }}>
          <AlertDialogHeader>
            <AlertDialogTitle>Sprawdź przed wystawieniem</AlertDialogTitle>
            <AlertDialogDescription>Wystawionej faktury nie da się zmienić, można ją tylko skorygować.</AlertDialogDescription>
          </AlertDialogHeader>
          <ul className="list-disc space-y-1 pl-5 text-sm">{gaps?.map((g) => <li key={g.field}>{g.message}</li>)}</ul>
          <AlertDialogFooter>
            <AlertDialogCancel className={buttonVariants()}>Wróć i uzupełnij</AlertDialogCancel>
            <AlertDialogAction className={buttonVariants({ variant: "outline" })} onClick={() => { backToForm.current = false; start(true); }}>Wystaw mimo to</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog open={askAgain} onOpenChange={setAskAgain}>
        <AlertDialogContent data-testid="invoice-again">
          <AlertDialogHeader>
            <AlertDialogTitle>Wystawić drugą fakturę?</AlertDialogTitle>
            <AlertDialogDescription>
              To zlecenie ma już fakturę {already?.number}. Nowa będzie na całą kwotę z wyceny ({fromGrosze(totals.gross)}), a wystawionej faktury nie da się usunąć. Żeby coś zmienić, użyj „Koryguj” przy {already?.number}.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Nie wystawiaj</AlertDialogCancel>
            <AlertDialogAction onClick={() => void issue()}>Wystaw drugą fakturę</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <CorrectionDialog record={correcting} onClose={() => setCorrecting(null)} />
    </Dialog>
  );
}
