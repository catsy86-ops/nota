import { useEffect, useMemo, useRef, useState } from "react";
import { PaidAmountRow } from "./PaidAmountRow";
import { flushSync } from "react-dom";
import { toast } from "sonner";
import { ChevronDown, Copy, FileCheck, FileCode2, FileText, PenLine, Plus, Wrench, X } from "lucide-react";
import { InvoiceDialog } from "./InvoiceDialog";
import { JobTimeline } from "./JobTimeline";
import { QuoteDocPanel } from "./QuoteDocPanel";
import { QuoteTemplates } from "./QuoteTemplates";
import { QuoteFromSite } from "./QuoteFromSite";
import { SiteExtraWorksPanel } from "./SiteExtraWorksPanel";
import { QuoteVsActualPanel } from "./QuoteVsActualPanel";
import { AnimatedNumber } from "@/components/ui/animated-number";
import { Button } from "@/components/ui/button";
import { LinkButton } from "@/components/ui/link-button";
import { useInvoicing } from "@/lib/study/invoicing";
import { cn } from "@/lib/utils";
import { haptic } from "@/lib/haptics";
import { localDayKey } from "@/lib/dayDone";
import { toastWithUndo } from "@/lib/undoToast";
import { amountInput, parseAmount } from "@/lib/study/billing";
import { CURRENCY_SIGN, formatIn, type Currency } from "@/lib/format/money";
import { bankAccountStore } from "@/lib/study/companyPrefs";
import { ensureCompany } from "@/lib/study/company";
import { usePrices, usePricing } from "@/lib/study/pricingStore";
import { isLength, materialChips, suggestPrice } from "@/lib/study/quoteSuggest";
import type { PricingItem } from "@/lib/pricing";
import { fittingKey } from "@/lib/study/fittings";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { MATERIAL_UNITS, priceWithUnit, tidyUnit, WORK_UNITS } from "@/lib/units";
import {
  itemClientTotal, JOB_SCOPE_MAX, jobCurrency, newQuoteItemId, JOB_STATUS_LABEL, JOB_STATUSES, jobPayable, parseMargin, parseQty, QUOTE_KIND_LABEL, QUOTE_KINDS,
  QUOTE_NAME_MAX, QUOTE_UNIT_MAX, quoteSummary, quoteTotals, signatureConfirmsWork, signatureValidFor, type Job, type QuoteKind,
} from "@/lib/study/jobs";
import { ensureQuoteNumber, getJobs, markQuoteSent, removeJob, removeQuoteItem, restoreJob, saveQuoteItem, setJobMeta, setQuoteDoc, undoableQuoteChange } from "@/lib/study/jobsStore";
import { duplicateJob } from "@/lib/study/duplicateJob";
import { getStudy, siteDirectoryOf } from "@/lib/study/studyProjection";
import { clientAddress } from "@/lib/clients/model";
import { getClient, getClientLinks } from "@/lib/clients/store";
import { useStudyJournal } from "@/lib/study/store";
import type { SiteInfo } from "@/lib/study/sites";
import { cardVariant } from "@/components/ui/card";
import { invoicedJobs } from "@/lib/ksef/invoiceState";
import { useInvoicedBySite, useInvoices } from "@/lib/ksef/invoicesStore";
import { smoothBehavior } from "@/lib/scrollBehavior";
import type { TimelineStep } from "@/lib/study/jobTimeline";
import { pdfFailed } from "@/lib/study/pdfOffline";
import { DOC_LANG_LABEL, docLangOf } from "@/lib/study/docLang";
import { docWordsIn } from "@/lib/study/docWordsIn";
import { jobUntranslated } from "@/lib/study/jobLang";
import { setSiteDocLang } from "@/lib/study/siteActions";
import { DocLangPicker } from "./DocLangPicker";
import { sitePack, tradeOf } from "@/lib/study/trades/registry";

/** Etapy osi, które ten panel umie otworzyć (gwarancja jest w segmencie Papiery). */
const TIMELINE_ACTIONS: ReadonlySet<TimelineStep> = new Set(["quote", "deposit", "work", "protocol", "invoice", "payment"]);

const fieldCls = "h-9 rounded-field border border-input bg-background px-2 text-base text-foreground outline-hidden focus:ring-2 focus:ring-ring coarse:h-11 sm:text-sm";
const qtyText = (n: number) => n.toLocaleString("pl-PL", { maximumFractionDigits: 2 });

/**
 * Klucz pola nieskontrolowanego: zmiana wartości z drugiego telefonu przemontowuje pole, ale nie w trakcie pisania —
 * inaczej wpisany tekst znikałby (audyt UI #26). Po opuszczeniu pola klucz dogania zapisaną wartość.
 */
function useFieldKey(remote: string) {
  const focused = useRef(false);
  const [shown, setShown] = useState(remote);
  useEffect(() => { if (!focused.current) setShown(remote); }, [remote]);
  return {
    key: shown,
    onFocus: () => { focused.current = true; },
    onBlurKey: () => { focused.current = false; setShown(remote); },
  };
}

/**
 * H3.4 Zlecenie własne w karcie budowy: status (wycena → umówione → zrobione → zapłacone),
 * zakres prac, termin (widoczny w Kalendarzu), wycena z robocizną i materiałem z marżą, PDF „Wycena”.
 * Dane w mapie `studyJobs` (`jobsStore.ts`), nie w karcie — pieniądze zostają przy Tobie.
 */
export function SiteJobPanel({ site, job, onSign }: { site: SiteInfo; job: Job; /** Okno podpisu klienta (ten sam podpis co na protokole, P2.4). */ onSign: () => void }) {
  const [open, setOpen] = useState(true);
  const journal = useStudyJournal();
  const [invoiceOpen, setInvoiceOpen] = useState(false);
  const scopeField = useFieldKey(job.scope ?? "");
  const marginField = useFieldKey(job.margin === undefined ? "" : String(job.margin));
  const [kind, setKind] = useState<QuoteKind>("labor");
  const [name, setName] = useState("");
  const [qty, setQty] = useState("1");
  const [unit, setUnit] = useState("");
  const [price, setPrice] = useState("");
  const pricing = usePricing();
  const prices = usePrices();
  const chips = useMemo(() => materialChips(prices, tradeOf(site)), [prices, site]);
  /** Własne rury i przewody z wpisów: ich cena w cenniku jest za metr, choć nie ma ich w katalogu. */
  const ownLengths = useMemo(() => new Set(journal.flatMap((e) => (e.pipes ?? []).map((p) => fittingKey(p.name)))), [journal]);
  const currency = jobCurrency(job);
  const euro = currency === "EUR";
  const sign = CURRENCY_SIGN[currency];
  const money = (n: number) => formatIn(currency, n);
  const totals = quoteTotals(job);
  const sum = quoteSummary(job);
  /** Podpis z karty złożony po ostatniej zmianie wyceny (H3.5). */
  const signed = signatureValidFor(job, site.signature);
  /** Podpis złożony już po wykonaniu — tylko taki potwierdza robotę (audyt P3). */
  const confirmed = signatureConfirmsWork(job, site.signature);
  const invoices = useInvoices();
  const invoiceMoney = useInvoicedBySite().get(site.id);
  /** Kwota zlecenia: z wyceny, a gdy jest faktura — z niej; ta sama, którą liczą Należności. */
  const payable = jobPayable(job, invoiceMoney);
  const invoiced = useMemo(() => invoicedJobs(invoices).has(site.id), [invoices, site.id]);

  /** Faktura z aplikacji jest tylko w złotych. */
  const invoicing = useInvoicing() && !euro;
  const [optionsOpen, setOptionsOpen] = useState(false);

  function timelineStep(step: TimelineStep) {
    if (step === "work") setStatus("done");
    else if (step === "payment") setStatus("paid");
    else if (step === "protocol") onSign();
    else if (step === "invoice") setInvoiceOpen(true);
    else {
      if (step === "deposit") flushSync(() => setOptionsOpen(true));
      const el = document.getElementById(step === "deposit" ? `quote-deposit-${site.id}` : `job-quote-${site.id}`);
      el?.scrollIntoView({ block: "center", behavior: smoothBehavior() });
      el?.querySelector<HTMLElement>("input")?.focus({ preventScroll: true });
    }
  }

  function setStatus(status: Job["status"]) {
    if (status === job.status) return;
    const prev = { status: job.status, statusAt: job.statusAt, doneAt: job.doneAt };
    setJobMeta(site.id, { status });
    haptic(status === "paid" ? "success" : "selection");
    toastWithUndo(`Status: ${JOB_STATUS_LABEL[status]}`, () => setJobMeta(site.id, prev));
  }

  /** Zmiana waluty nie przelicza kwot, dlatego jest zablokowana, gdy część pieniędzy jest już zapisana w obecnej. */
  function setCurrency(next: Currency) {
    if (next === currency) return;
    if (job.doc?.depositPaid !== undefined) { toast.error("Waluty nie można zmienić po wpłacie zaliczki", { description: "Najpierw cofnij wpłatę w „Dokument wyceny”." }); return; }
    if (job.paidAmount !== undefined) { toast.error("Waluty nie można zmienić po wpłacie przy rozliczeniu", { description: "Najpierw wyczyść pole „Wpłacono przy rozliczeniu”." }); return; }
    if (invoiced || invoiceMoney) { toast.error("Waluty nie można zmienić, bo zlecenie ma fakturę w złotych"); return; }
    const priced = job.items.some((i) => i.price > 0) || job.doc?.deposit !== undefined;
    const change = undoableQuoteChange(site.id, () => setQuoteDoc(site.id, { currency: next === "EUR" ? "EUR" : undefined }));
    if (!change.result) return;
    // Cena wpisana, ale jeszcze niedodana, mogła przyjść z cennika w złotych.
    setPrice("");
    haptic("selection");
    toastWithUndo(`Wycena w ${next === "EUR" ? "euro" : "złotych"}`, () => change.undo(() => setQuoteDoc(site.id, { currency: currency === "EUR" ? "EUR" : undefined })),
      priced ? { description: "Kwoty zostały takie same, nic nie przeliczono. Sprawdź ceny." } : undefined);
  }

  function addItem() {
    const n = parseQty(qty);
    const p = price.trim() === "" ? null : parseAmount(price);
    if (!name.trim()) return;
    if (n === undefined) { toast.error("Ilość: wpisz liczbę, np. 1 albo 2,5"); return; }
    if (p === undefined) { toast.error("Cena: wpisz kwotę, np. 150 albo 49,90"); return; }
    const measured = tidyUnit(unit) || (kind === "material" && isLength(name, ownLengths) ? "m" : "");
    const order = job.items.reduce((m, i) => Math.max(m, i.order + 1), 0);
    if (!saveQuoteItem(site.id, { id: newQuoteItemId(), kind, name, qty: n, unit: measured, price: p ?? 0, order })) {
      toast.error("Nie dodano pozycji — sprawdź nazwę i kwoty");
      return;
    }
    setName("");
    setQty("1");
    setUnit("");
    setPrice("");
    haptic("selection");
  }

  /** Pozycja z cennika (B4.1) wypełnia formularz robocizną; ilość i cenę można jeszcze poprawić przed „Dodaj”. */
  function fromPricing(item: PricingItem) {
    setKind("labor");
    setName(item.name);
    // Cennik jest w złotych: do wyceny w euro wchodzi sama nazwa.
    setPrice(euro ? "" : amountInput(item.price));
    setUnit(item.unit ?? "");
    setQty("1");
    haptic("selection");
  }

  /** Pozycja z cennika kształtek (4.2): nazwa z katalogu i cena za sztukę albo metr; ilość i cenę można jeszcze poprawić przed „Dodaj”. */
  function fromMaterial(chip: { name: string; price: number; unit: string }) {
    setKind("material");
    setName(chip.name);
    setPrice(euro ? "" : amountInput(chip.price));
    setUnit(chip.unit);
    setQty("1");
    haptic("selection");
  }

  /** Nazwa znana z cennika (robocizny albo kształtek) podstawia cenę z jej jednostką, o ile pole ceny jest jeszcze puste. */
  function changeName(value: string) {
    setName(value);
    if (euro || price.trim() !== "") return;
    const p = suggestPrice(kind, value, pricing, prices, ownLengths);
    if (!p) return;
    setPrice(amountInput(p.price));
    // Zawsze z ceną: „m” po poprzednio stukniętej rurze zrobiłoby z ceny za usługę cenę za metr.
    setUnit(p.unit ?? "");
  }

  function dropItem(id: string) {
    const { result: removed, undo } = undoableQuoteChange(site.id, () => removeQuoteItem(site.id, id));
    if (removed) toastWithUndo(`Usunięto „${removed.name}”`, () => undo(() => saveQuoteItem(site.id, removed)));
  }

  function saveMargin(input: HTMLInputElement) {
    const m = parseMargin(input.value);
    if (m === undefined) {
      toast.error("Marża: wpisz procent, np. 15");
      input.value = job.margin === undefined ? "" : amountInput(job.margin);
      return;
    }
    if ((m ?? undefined) !== job.margin) setJobMeta(site.id, { margin: m ?? undefined });
  }

  const lang = docLangOf(site);
  const words = docWordsIn(lang);

  async function sendPdf() {
    try {
      const company = await ensureCompany();
      if (company === null) return;
      const today = localDayKey();
      // Numer i data wystawienia powstają przy pierwszym PDF-ie; dokument czytamy po nadaniu, żeby PDF je miał.
      ensureQuoteNumber(site.id);
      const fresh = getJobs().get(site.id) ?? job;
      const [{ buildJobPdf, jobPdfName }, { sharePdf, signatureDataUrl }] = await Promise.all([import("@/lib/study/jobPdf"), import("@/lib/study/pdfWriter")]);
      const validSig = signatureValidFor(fresh, site.signature);
      const dataUrl = validSig ? await signatureDataUrl(site.signature) : undefined;
      // Dane klienta z kartoteki (2.1) mają pierwszeństwo przed polami karty budowy.
      const linked = getClientLinks().get(site.id);
      const c = linked ? getClient(linked) : undefined;
      const client = c ? { name: c.name, nip: c.nip, address: clientAddress(c), phone: c.phone } : undefined;
      const blob = await buildJobPdf(fresh, site, { company, today, account: bankAccountStore.get().trim(), client, signatureDataUrl: dataUrl, words });
      const result = await sharePdf(blob, jobPdfName(site.name, words));
      if (result === "downloaded") toast.success("Pobrano PDF wyceny");
      // Wysłana = PDF poszedł do klienta (udostępniony albo pobrany); anulowanie arkusza niczego nie zmienia.
      if (result !== "cancelled") markQuoteSent(site.id);
    } catch {
      pdfFailed("Nie udało się zrobić PDF-u wyceny");
    }
  }

  /** H3.5: potwierdzenie wykonania z podpisem klienta z karty. */
  async function sendDonePdf() {
    try {
      const company = await ensureCompany();
      if (company === null) return;
      const [{ buildJobDonePdf, jobDonePdfName }, { sharePdf, signatureDataUrl }] = await Promise.all([import("@/lib/study/jobPdf"), import("@/lib/study/pdfWriter")]);
      const dataUrl = confirmed ? await signatureDataUrl(site.signature) : undefined;
      if (site.signature && !confirmed) toast.warning(site.signature.scope ? "Klient podpisał tylko odbiór części pomieszczeń — do potwierdzenia potrzebny jest podpis całości" : signed ? "Klient podpisał przed oznaczeniem „Zrobione” — podpisz ponownie, bo w PDF zostanie puste miejsce" : "Podpis jest sprzed zmiany wyceny — podpisz ponownie, bo w PDF zostanie puste miejsce");
      else if (confirmed && !dataUrl) toast.warning("Obraz podpisu jeszcze nie dotarł na to urządzenie — w PDF jest tylko imię i data");
      const blob = await buildJobDonePdf(job, site, { company, today: localDayKey(), account: bankAccountStore.get().trim(), signatureDataUrl: dataUrl, invoiced: invoiceMoney, words });
      if ((await sharePdf(blob, jobDonePdfName(site.name, words))) === "downloaded") toast.success("Pobrano potwierdzenie wykonania");
    } catch {
      pdfFailed("Nie udało się zrobić PDF-u potwierdzenia");
    }
  }

  /** 4.5: kopia wyceny jako nowe zlecenie („Zlecenia” → kopia); bez numeru, dat i stanu. */
  function duplicate() {
    const copy = duplicateJob(site, job, siteDirectoryOf(getStudy()), newQuoteItemId);
    if (!copy) { toast.error("Nie udało się zduplikować wyceny"); return; }
    haptic("success");
    toast.success(`Utworzono zlecenie „${copy.name}”`, { description: "Znajdziesz je w „Zlecenia”. Zmień klienta na jego karcie." });
  }

  function unmark() {
    const removed = removeJob(site.id);
    if (removed) toastWithUndo(`„${site.name}” to znowu zwykła budowa`, () => restoreJob(site.id, removed));
  }

  return (
    <section aria-label="Zlecenie własne" data-testid="site-job" className={cn(cardVariant("status"), "bg-card")}>
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-controls={`job-${site.id}`}
        className="pressable flex w-full items-center gap-2 px-3 py-2.5 text-left coarse:min-h-11">
        <Wrench className="size-4 shrink-0 text-primary-ink" aria-hidden />
        <span className="text-sm font-semibold">Zlecenie własne</span>
        <span className="min-w-0 flex-1 truncate text-right text-xs text-muted-foreground" data-testid="site-job-summary">
          {JOB_STATUS_LABEL[job.status]}{payable > 0 && ` · ${money(payable)}${payable !== sum.payable ? " po korekcie" : ""}`}
        </span>
        <ChevronDown className={cn("size-4 shrink-0 text-muted-foreground transition-transform motion-reduce:transition-none", !open && "-rotate-90")} aria-hidden />
      </button>

      {open && (
        <div id={`job-${site.id}`} className="space-y-3 border-t border-dashed border-border px-3 pb-3 pt-2.5">
          <JobTimeline input={{ job, signed, warranty: site.warranty, invoiced, invoicing }} actionable={TIMELINE_ACTIONS} onStep={timelineStep} />
          <div className="grid grid-cols-2 gap-1 sm:grid-cols-4" role="group" aria-label="Status zlecenia">
            {JOB_STATUSES.map((s) => (
              <button key={s} type="button" onClick={() => setStatus(s)} aria-pressed={job.status === s}
                className={cn("pressable min-w-0 truncate rounded-field border px-1.5 py-1.5 text-xs coarse:min-h-11 sm:text-sm",
                  job.status === s ? "border-primary bg-primary/10 font-medium text-foreground" : "border-border text-muted-foreground hover:text-foreground")}>
                {JOB_STATUS_LABEL[s]}
              </button>
            ))}
          </div>

          {/* Kwota i wysłanie na górze: przy dłuższej wycenie przycisk pod spodem był ponad trzy ekrany niżej. */}
          {job.items.length > 0 && (
            <Button type="button" onClick={sendPdf} variant={job.status === "quote" && !job.doc?.sentAt ? "default" : "outline"} className="w-full coarse:h-11" data-testid="job-send">
              <FileText className="size-4" aria-hidden />Wyślij wycenę<span className="font-mono tabular-nums">{money(sum.payable)}</span>
            </Button>
          )}

          <label className="block space-y-1 text-sm">
            <span className="section-caps">Co zrobić</span>
            <textarea
              key={scopeField.key}
              defaultValue={job.scope ?? ""}
              onFocus={scopeField.onFocus}
              maxLength={JOB_SCOPE_MAX}
              rows={2}
              placeholder={`np. ${sitePack(site).examples.jobScope}, ${sitePack(site).examples.jobScopeMore}`}
              onBlur={(e) => { const v = e.currentTarget.value.trim(); if (v !== (job.scope ?? "")) setJobMeta(site.id, { scope: v || undefined }); scopeField.onBlurKey(); }}
              className="w-full rounded-field border border-input bg-background px-2.5 py-2 text-base text-foreground outline-hidden focus:ring-2 focus:ring-ring sm:text-sm"
            />
          </label>

          <label className="block space-y-1 text-sm">
            <span className="block">Termin <span className="text-xs text-muted-foreground">(w Kalendarzu)</span></span>
            <input
              type="datetime-local"
              value={job.term ?? ""}
              onChange={(e) => setJobMeta(site.id, { term: e.currentTarget.value || undefined, ...(e.currentTarget.value && job.status === "quote" ? { status: "booked" as const } : {}) })}
              aria-label="Termin zlecenia"
              className={cn(fieldCls, "w-full font-mono tabular-nums")}
            />
          </label>

          <div className="flex items-center justify-between gap-2 border-t border-dashed border-border pt-2.5">
            <h3 className="section-caps">Wycena</h3>
            <ToggleGroup aria-label="Waluta wyceny" value={currency} onValueChange={(v) => setCurrency(v as Currency)} className="w-40" data-testid="job-currency">
              <ToggleGroupItem value="PLN">Złote</ToggleGroupItem>
              <ToggleGroupItem value="EUR">Euro</ToggleGroupItem>
            </ToggleGroup>
          </div>
          {euro && <p className="ui-hint" data-testid="job-currency-hint">Ceny wpisz w euro. Cennik i stawki są w złotych, więc się nie podstawią, a faktury z aplikacji nie wystawisz.</p>}
          {job.items.length === 0 ? (
            <p className="ui-hint">Dodaj robociznę i materiał — z nich powstanie PDF dla klienta.</p>
          ) : (
            <ul className="space-y-1" data-testid="job-items">
              {job.items.map((i) => (
                <li key={i.id} className="flex flex-wrap items-center gap-x-2 text-sm" data-testid="job-item">
                  <span className={cn("shrink-0 rounded-full px-1.5 text-2xs", i.kind === "labor" ? "bg-primary/12 text-primary-ink" : "bg-muted text-muted-foreground")}>
                    {i.kind === "labor" ? "R" : "M"}<span className="sr-only">{QUOTE_KIND_LABEL[i.kind]}</span>
                  </span>
                  {/* Nazwa w pierwszym wierszu, liczby i „×” pod nią: karta jest wąska także na komputerze i w jednym wierszu nie zostawało na nią miejsca. */}
                  <span className="min-w-0 flex-1 basis-[calc(100%-2.5rem)] break-words">{i.name}</span>
                  <span className="shrink-0 font-mono text-xs tabular-nums text-muted-foreground ml-auto">{qtyText(i.qty)} {i.unit} × {money(i.price)}</span>
                  <span className="w-20 shrink-0 text-right font-mono text-xs font-semibold tabular-nums">{money(itemClientTotal(i, job))}</span>
                  <Button type="button" onClick={() => dropItem(i.id)} aria-label={`Usuń pozycję ${i.name}`}
                    variant="ghost" size="icon-sm" className="shrink-0 text-muted-foreground">
                    <X className="size-4" aria-hidden />
                  </Button>
                </li>
              ))}
            </ul>
          )}

          <QuoteTemplates siteId={site.id} job={job} />
          <QuoteFromSite site={site} job={job} />

          <form id={`job-quote-${site.id}`} className="space-y-1.5 rounded-field border border-dashed border-border p-2" onSubmit={(e) => { e.preventDefault(); addItem(); }} aria-label="Nowa pozycja wyceny">
            <div className="flex gap-1" role="group" aria-label="Rodzaj pozycji">
              {QUOTE_KINDS.map((k) => (
                <button key={k} type="button" onClick={() => setKind(k)} aria-pressed={kind === k}
                  className={cn("pressable rounded-full border px-2.5 py-0.5 text-xs coarse:min-h-11 coarse:px-3 coarse:text-sm",
                    kind === k ? "border-primary bg-primary/10 font-medium text-foreground" : "border-border text-muted-foreground hover:text-foreground")}>
                  {QUOTE_KIND_LABEL[k]}
                </button>
              ))}
            </div>
            {kind === "labor" && (pricing.items.length > 0 ? (
              <div className="flex flex-wrap gap-1" role="group" aria-label="Z cennika" data-testid="job-pricing">
                {pricing.items.map((it) => (
                  <Button key={it.id} type="button" onClick={() => fromPricing(it)}
                    variant="chip-add" size="chip" className="max-w-full truncate">
                    {it.name}{!euro && ` · ${priceWithUnit(it.price, it.unit)}`}
                  </Button>
                ))}
              </div>
            ) : (
              <p className="ui-hint">{`Własne pozycje robocizny (np. „${sitePack(site).examples.laborPrice}”) dodasz w Ustawieniach → Praca.`}</p>
            ))}
            {kind === "material" && chips.length > 0 && (
              <div className="flex flex-wrap gap-1" role="group" aria-label={`Z cennika ${sitePack(site).material.pieces.gen}`} data-testid="job-material-pricing">
                {chips.map((c) => (
                  <Button key={c.name} type="button" onClick={() => fromMaterial(c)}
                    variant="chip-add" size="chip" className="max-w-full truncate">
                    {c.name}{!euro && ` · ${priceWithUnit(c.price, c.unit)}`}
                  </Button>
                ))}
              </div>
            )}
            {kind === "material" && chips.length === 0 && (
              <p className="ui-hint">{`Ceny ${sitePack(site).material.pieces.gen} wpiszesz w „Zużycie materiału” na karcie budowy — podpowiedzą się tutaj.`}</p>
            )}
            <input value={name} onChange={(e) => changeName(e.target.value)} maxLength={QUOTE_NAME_MAX} aria-label="Nazwa pozycji"
              placeholder={`np. ${kind === "labor" ? sitePack(site).examples.laborItem : sitePack(site).examples.materialItem}`} className={cn(fieldCls, "w-full")} />
            <div className="flex flex-wrap items-center gap-1.5">
              <input value={qty} onChange={(e) => setQty(e.target.value)} inputMode="decimal" aria-label="Ilość" className={cn(fieldCls, "w-16 text-right font-mono tabular-nums")} />
              <input value={unit} onChange={(e) => setUnit(e.target.value)} onBlur={() => setUnit(tidyUnit(unit))} maxLength={QUOTE_UNIT_MAX} aria-label="Jednostka"
                list={`job-units-${site.id}`} autoComplete="off"
                placeholder={kind === "labor" ? "usł." : isLength(name, ownLengths) ? "m" : "szt."} className={cn(fieldCls, "w-16")} />
              <datalist id={`job-units-${site.id}`}>{(kind === "labor" ? WORK_UNITS : MATERIAL_UNITS).map((u) => <option key={u} value={u} />)}</datalist>
              <span className="text-xs text-muted-foreground" aria-hidden>×</span>
              <input value={price} onChange={(e) => setPrice(e.target.value)} inputMode="decimal" aria-label={`Cena za jednostkę (${sign})`}
                placeholder="cena" className={cn(fieldCls, "min-w-0 flex-1 text-right font-mono tabular-nums")} />
              <span className="text-xs text-muted-foreground">{sign}</span>
              <Button type="submit" size="sm" variant="outline" disabled={!name.trim()} className="shrink-0 coarse:h-11 phone:w-full">
                <Plus className="size-4" aria-hidden />Dodaj
              </Button>
            </div>
          </form>

          <label className="flex items-center gap-2 text-sm">
            <span className="min-w-0 flex-1">Marża na materiał</span>
            <input
              key={marginField.key}
              defaultValue={job.margin === undefined ? "" : amountInput(job.margin)}
              onFocus={marginField.onFocus}
              onBlur={(e) => { saveMargin(e.currentTarget); marginField.onBlurKey(); }}
              onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
              inputMode="decimal"
              placeholder="0"
              aria-label="Marża na materiał (%)"
              className={cn(fieldCls, "w-20 shrink-0 text-right font-mono tabular-nums")}
            />
            <span className="w-8 shrink-0 text-xs text-muted-foreground">%</span>
          </label>

          <dl className="space-y-0.5 border-t border-dashed border-border pt-2 text-sm" data-testid="job-totals">
            <div className="flex justify-between"><dt className="text-muted-foreground">Robocizna</dt><dd className="font-mono tabular-nums">{money(totals.labor)}</dd></div>
            <div className="flex justify-between">
              <dt className="text-muted-foreground">Materiał{totals.marginAmount > 0 && ` (+ marża ${money(totals.marginAmount)})`}</dt>
              <dd className="font-mono tabular-nums">{money(Math.round((totals.material + totals.marginAmount) * 100) / 100)}</dd>
            </div>
            {sum.discount > 0 && (
              <div className="flex justify-between" data-testid="job-discount"><dt className="text-muted-foreground">Rabat {job.doc?.discount}%</dt><dd className="font-mono tabular-nums">−{money(sum.discount)}</dd></div>
            )}
            {sum.net !== undefined && sum.vat !== undefined && (
              <>
                <div className="flex justify-between"><dt className="text-muted-foreground">{job.doc?.vatMode === "gross" ? "w tym netto" : "Netto"}</dt><dd className="font-mono tabular-nums" data-testid="job-net">{money(sum.net)}</dd></div>
                <div className="flex justify-between"><dt className="text-muted-foreground">{job.doc?.vatMode === "gross" ? "w tym " : ""}VAT {sum.vatRate}%</dt><dd className="font-mono tabular-nums" data-testid="job-vat">{money(sum.vat)}</dd></div>
              </>
            )}
            <div className="flex justify-between text-base font-semibold"><dt>{sum.net !== undefined ? "Razem brutto" : "Razem dla klienta"}</dt><dd className="font-mono tabular-nums" data-testid="job-total"><AnimatedNumber value={sum.payable} format={money} className="text-end" /></dd></div>
            {sum.paid > 0 && (
              <>
                <div className="flex justify-between"><dt className="text-muted-foreground">Wpłacono (zaliczka)</dt><dd className="font-mono tabular-nums" data-testid="job-paid">−{money(sum.paid)}</dd></div>
                <div className="flex justify-between font-semibold"><dt>Do zapłaty</dt><dd className="font-mono tabular-nums" data-testid="job-due"><AnimatedNumber value={sum.due} format={money} className="text-end" /></dd></div>
              </>
            )}
          </dl>

          {/* Zużycie i stawka godzinowa są w złotych — z wyceną w euro nie ma czego porównać. */}
          {!euro && <QuoteVsActualPanel site={site} job={job} />}

          <QuoteDocPanel siteId={site.id} job={job} signed={signed} onSign={onSign} optionsOpen={optionsOpen} onOptions={setOptionsOpen}
            lang={lang === "pl" ? undefined : DOC_LANG_LABEL[lang]}>
            <DocLangPicker lang={lang} onLang={(l) => setSiteDocLang(site.id, l)} untranslated={jobUntranslated(job, lang)} />
          </QuoteDocPanel>

          {(job.status === "done" || job.status === "paid") && (
            <div className="flex flex-wrap items-center gap-2 rounded-field bg-muted/40 p-2" data-testid="job-done">
              <Button type="button" variant="outline" size="sm" onClick={onSign} className="coarse:h-11" data-testid="job-sign">
                <PenLine className="size-4" aria-hidden />{signed ? "Podpisane" : site.signature ? "Podpisz ponownie" : "Podpis odbioru"}
              </Button>
              <Button type="button" size="sm" onClick={sendDonePdf} className="coarse:h-11"><FileCheck className="size-4" aria-hidden />Potwierdzenie wykonania</Button>
              {job.items.length > 0 && (invoicing || invoiced) && (
                <Button type="button" variant="outline" size="sm" onClick={() => setInvoiceOpen(true)} className="coarse:h-11" data-testid="job-invoice">
                  <FileCode2 className="size-4" aria-hidden />Faktura
                </Button>
              )}
            </div>
          )}
          {job.status === "paid" && <PaidAmountRow siteId={site.id} job={job} />}
          {invoiceOpen && <InvoiceDialog open={invoiceOpen} onOpenChange={setInvoiceOpen} site={site} job={job} />}

          {/* P2.1: fucha nie ma segmentu „Pieniądze” — roboty dodatkowe są tu, a „Z robót dodatkowych” przenosi je do wyceny. */}
          <SiteExtraWorksPanel site={site} journal={journal} currency={currency} />

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" size="sm" onClick={duplicate} className="coarse:h-11" data-testid="job-duplicate"><Copy className="size-4" aria-hidden />Duplikuj</Button>
            </div>
            <LinkButton onClick={unmark} className="pressable text-xs text-muted-foreground underline-offset-2 hover:text-foreground">
              To nie jest zlecenie własne
            </LinkButton>
          </div>
        </div>
      )}
    </section>
  );
}
