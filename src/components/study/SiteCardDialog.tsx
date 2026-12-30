import { prefersReducedMotion } from "@/lib/motion";
import { SitePlansRow } from "./SitePlansRow";
import { Activity, lazy, Suspense, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { Archive, ArchiveRestore, BookOpen, Copy, Wrench, ChevronDown, Clock, ClipboardCheck, FileText, KeyRound, ListFilter, MapPin, MessageSquare, Navigation, Package, Phone, Send, Plus, Camera, PackageX, type LucideIcon } from "lucide-react";
import { toast } from "sonner";
import { leaveField } from "./settleFields";
import { Button } from "@/components/ui/button";
import { Dialog, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Checkbox } from "@/components/ui/checkbox";
import { ResponsiveDialogContent } from "@/components/ui/responsive-dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { isCardSection, sectionOfPanel, SECTION_LABEL } from "@/lib/study/cardSection";
import { haptic } from "@/lib/haptics";
import { useShifts } from "@/lib/shifts";
import { dniPl } from "@/lib/plural";
import { saveSiteCard, useSiteDirectory, useStudyJournal, useStudySlice } from "@/lib/study/store";
import { proposeClient } from "@/lib/clients/siteClient";
import { enqueuePhoto } from "@/lib/study/photoQueue";
import { findSiteByName } from "@/lib/study/sites";
import { entriesPl, problemsPl } from "@/lib/study/journalView";
import { periodLabel, dayKeyOf, workOn } from "@/lib/study/report";
import { siteMinutesByDay, sumSiteMinutes } from "@/lib/study/siteHours";
import { formatHoursShort } from "@/lib/shifts/time";
import { localDayKey } from "@/lib/dayDone";
import { useDayClock, useNow } from "@/lib/dayClock";
import { useEntryCheck } from "@/lib/study/entryCheckStore";
import { openCheckDay, recordKey, runningPresence } from "@/lib/study/entryCheck";
import { siteTally } from "@/lib/study/siteTally";
import { SiteTallyBar } from "./SiteTallyBar";
import { SitePointsPanel } from "./SitePointsPanel";
import { SiteDataForm } from "./site/SiteDataForm";
import { EMPTY_FORM, formOf, type SiteForm } from "./site/siteForm";
import { SiteMaterialSegment, SiteTodaySegment } from "./site/SiteSegments";
import { useSitePoints } from "@/lib/study/pointsStore";
import { pointsProgress } from "@/lib/study/points";
import { useSiteCardActions } from "./useSiteCardActions";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { cn } from "@/lib/utils";
import { removeJob, setJobMeta, useJob } from "@/lib/study/jobsStore";
import { toastWithUndo } from "@/lib/undoToast";
import { SiteStorageLine } from "./SiteStorageLine";
import { StageDots } from "./StageDots";
import { NoteImage } from "@/components/NoteImage";
import { siteStages } from "@/lib/study/stages";
import { siteCoverRef } from "@/lib/study/siteCover";
import { PrintRoot } from "./PrintRoot";
import { HandoverPaper } from "./HandoverPaper";
import { HandoverDialog } from "./HandoverDialog";
import { SiteSignatureDialog } from "./SiteSignatureDialog";
import { SavePatternDialog } from "./SavePatternDialog";
import { SiteDiaryDialog } from "./SiteDiaryDialog";
import { SitePackageExportDialog } from "./SitePackageDialogs";
import { useCardSection, useSiteCardWindows } from "./useSiteCardWindows";
import { QuickLink } from "./QuickLink";
import { DayHoursDialog } from "./DayHoursDialog";
import { RecipientsForm } from "./RecipientsForm";
import { buildHandover, signatureStale } from "@/lib/study/handover";
import { docLangOf } from "@/lib/study/docLang";
import { setSiteDocLang } from "@/lib/study/siteActions";
import { formatBoth } from "@/lib/format/money";
import { useReceivables } from "@/lib/study/receivablesStore";
import { canViewTransition, withViewTransition } from "@/lib/viewTransition";
import { mapsHref, prettyPhone, smsHref, telHref } from "@/lib/study/contact";
import { useWakeLock } from "@/hooks/useWakeLock";
import { cardVariant } from "@/components/ui/card";
import { useTrackUse } from "@/lib/study/usage";
import { measureSpan } from "@/lib/perf";
import { OnceHint } from "@/components/guide/OnceHint";
import { sitePack, tradeOf } from "@/lib/study/trades/registry";
import { useTradePrefs } from "@/lib/study/tradePrefs";
import { TradeContext } from "./tradeContext";
import { SiteTradeRow } from "./SiteTradeRow";



// P1.2: panele Pieniędzy, Papierów i zlecenia dociągają się z kartą, nie z paczką Pracy.
const SiteMeasurePanel = lazy(() => import("./SiteMeasurePanel").then((m) => ({ default: m.SiteMeasurePanel })));
const SiteBillingPanel = lazy(() => import("./SiteBillingPanel").then((m) => ({ default: m.SiteBillingPanel })));
const SiteExtraWorksPanel = lazy(() => import("./SiteExtraWorksPanel").then((m) => ({ default: m.SiteExtraWorksPanel })));
const SiteJobPanel = lazy(() => import("./SiteJobPanel").then((m) => ({ default: m.SiteJobPanel })));
const SiteDocsPanel = lazy(() => import("./SiteDocsPanel").then((m) => ({ default: m.SiteDocsPanel })));
const SiteServicePanel = lazy(() => import("./SiteServicePanel").then((m) => ({ default: m.SiteServicePanel })));

/**
 * Karta budowy: na górze to, co na budowie się zmienia — „+ Wpis tutaj”, liczniki i panele etapów,
 * braków i zamówienia; dane (nazwa, adres, inwestor, telefony) zwinięte za „Edytuj dane”, bo
 * wpisuje się je raz (1.3 planu Praca 2026-10-24). Z karty prosto do wpisów tej budowy albo raportu.
 * Archiwum chowa budowę z pigułek — wpisy zostają na osi czasu.
 */
export function SiteCardDialog({
  siteId, onOpenChange, onExited, onShowEntries, onReport, onNewEntry,
}: {
  /** Otwarta karta; `null` = zamknięta. */
  siteId: string | null;
  onOpenChange: (open: boolean) => void;
  onShowEntries: (siteId: string) => void;
  onReport: (siteId: string) => void;
  /** „+ Wpis tutaj” — arkusz nowego wpisu z tą budową. */
  onNewEntry: (siteId: string) => void;
  /** Okno zniknęło z ekranu (po animacji zamykania). */
  onExited?: () => void;
}) {
  const journal = useStudyJournal();
  const boss = useStudySlice((s) => s.boss);
  const group = useStudySlice((s) => s.group);
  const shifts = useShifts();
  const dir = useSiteDirectory();
  const site = siteId ? dir.find((s) => s.id === siteId) ?? null : null;
  /** H3.4: karta jest fuchą, gdy ma wpis w mapie zleceń. */
  const job = useJob(siteId ?? "");
  const [form, setForm] = useState<SiteForm>(EMPTY_FORM);
  /** Karta, od której liczą się zmiany formularza. */
  const [formBase, setFormBase] = useState<SiteForm>(EMPTY_FORM);
  /** Formularz danych rozwinięty; każda karta otwiera się zwinięta. */
  const [editing, setEditing] = useState(false);
  /** Formularz odbiorców raportu (1.11) rozwinięty; każda karta otwiera się zwinięta. */
  const [recipientsOpen, setRecipientsOpen] = useState(false);
  // Okna nad kartą i segmenty — w `useSiteCardWindows` (P2.3).
  const win = useSiteCardWindows();
  const { scope, setScope } = win;
  // Nazwa branży tylko, gdy coś mówi: przy kilku włączonych albo gdy budowa jest z wyłączonej.
  const enabledTrades = useTradePrefs().on;
  const showTrade = !!site && (enabledTrades.length > 1 || !enabledTrades.includes(tradeOf(site)));
  // 5.2: pierwsza klatka karty to nagłówek, akcje i zakładki; panele dorysowują się zaraz po niej, nie blokując dotyku.
  const panelsReady = useDeferredValue(site?.id, undefined) === site?.id;
  const { sections, section, pickSection, addShortageHere } = useCardSection(site?.id, !!job, panelsReady);
  useTrackUse("karta-budowy", !!site);
  const cardOpen = !!site;
  useEffect(() => { if (cardOpen) measureSpan("otwarcie-karty-budowy")(); }, [cardOpen]);

  // Zmiany z drugiego telefonu nie kasują pisanego tekstu, ale pole, którego nikt tu nie ruszył, idzie za kartą —
  // inaczej zamknięcie karty zapisałoby wartości z chwili jej otwarcia. Korekta w renderze.
  const [formFor, setFormFor] = useState<string | null | undefined>(undefined);
  if (formFor !== siteId) {
    setFormFor(siteId);
    if (site) { setForm(formOf(site)); setFormBase(formOf(site)); }
    setEditing(false);
    setRecipientsOpen(false);
  } else if (site) {
    const now = formOf(site);
    const moved = (Object.keys(EMPTY_FORM) as (keyof SiteForm)[]).filter((k) => now[k] !== formBase[k]);
    if (moved.length > 0) {
      const follow = moved.filter((k) => form[k].trim() === formBase[k]);
      setFormBase(now);
      if (follow.length > 0) setForm({ ...form, ...Object.fromEntries(follow.map((k) => [k, now[k]])) });
    }
  }

  const name = form.name.trim();
  const clash = name ? findSiteByName(dir.filter((s) => s.id !== siteId), name) : undefined;
  const saved = site ? formOf(site) : EMPTY_FORM;
  const dirty = !!site && (Object.keys(EMPTY_FORM) as (keyof SiteForm)[]).some((k) => form[k].trim() !== saved[k]);
  const error = !name ? "Podaj nazwę budowy" : clash ? `Jest już budowa „${clash.name}”` : null;

  function save() {
    if (!site || error) return;
    if (saveSiteCard(site.id, form)) {
      proposeClient(site.id, { investor: form.investor, phone: form.phone, address: form.address }, form.investor.trim() !== saved.investor);
      haptic("success");
      toast.success("Zapisano kartę budowy");
    }
  }

  // ZIP, protokół i archiwizacja — w `useSiteCardActions` (P6.2).
  const { zipping, zip, shareHandover, pdfHandover, pdfBusy, archiveAsk, setArchiveAsk, shrinkWithZip, setShrinkWithZip, archiving, toggleArchive, doArchive } = useSiteCardActions({
    site, journal, dir, shifts, persistDirty, onArchived: () => onOpenChange(false),
  });

  /** Niezapisana zmiana idzie do karty przed każdym wyjściem z okna — nie gubimy wpisanych danych po cichu. */
  function persistDirty(): boolean {
    if (!site || !dirty || error) return false;
    if (saveSiteCard(site.id, form)) proposeClient(site.id, { investor: form.investor, phone: form.phone, address: form.address }, form.investor.trim() !== saved.investor, false);
    return true;
  }

  // B1: w karcie budowy ekran nie gaśnie (zdjęcia, zapisy w terenie).
  useWakeLock(!!site);

  // B2: zdjęcie jednym stuknięciem — nowy wpis tej budowy z samym zdjęciem (bez tekstu i etapu).
  const photoInput = useRef<HTMLInputElement>(null);
  const pickPhoto = () => photoInput.current?.click();
  function onPhoto(file: File) {
    if (site) void enqueuePhoto(file, site.name, { ok: "Dodano zdjęcie jako wpis budowy" });
  }

  /** Formularz z błędem nie da się zapisać — zamknięcie po cichu zgubiłoby wpisane dane, więc pytamy (audyt, UI #8). */
  function blockedByError(): boolean {
    if (!site || !dirty || !error) return false;
    toast.error(`Karta ma błąd: ${error}`, { action: { label: "Odrzuć zmiany", onClick: () => onOpenChange(false) } });
    return true;
  }

  function close(open: boolean) {
    if (!open && blockedByError()) return;
    if (!open) leaveField();
    if (!open && canViewTransition() && !prefersReducedMotion()) {
      withViewTransition(() => {
        if (persistDirty()) toast.success("Zapisano kartę budowy");
        onOpenChange(open);
      });
    } else {
      if (!open && persistDirty()) toast.success("Zapisano kartę budowy");
      onOpenChange(open);
    }
  }

  /** „Pokaż wpisy”, „Raport” i „+ Wpis tutaj” zamykają kartę w rodzicu — najpierw zapis, potem przejście. */
  function leaveTo(go: (siteId: string) => void) {
    if (!site || blockedByError()) return;
    leaveField();
    persistDirty();
    go(site.id);
  }

  // Szybkie akcje z zapisanej karty (nie z pisanego formularza) — numer przed zapisem nie dzwoni.
  const nav = site ? mapsHref(site.address) : null;
  const call = site?.phone ? telHref(site.phone) : null;
  const sms = site?.phone ? smsHref(site.phone) : null;
  const callManager = site?.managerPhone ? telHref(site.managerPhone) : null;
  const setField = (k: keyof SiteForm) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  const period = site?.first != null && site.last != null ? periodLabel(dayKeyOf(site.first), dayKeyOf(site.last)) : null;
  const tally = useMemo(() => (site ? siteTally(site, journal) : null), [site, journal]);
  const sitePoints = useSitePoints(site?.id ?? "");
  const sitePointsProgress = useMemo(() => pointsProgress(sitePoints.points), [sitePoints]);
  const signStale = useMemo(() => !!site?.signature && signatureStale(journal, site, sitePoints, job), [site, journal, sitePoints, job]);
  /** Podgląd otwartego okna protokołu: czego brakuje i co zostanie po polsku. */
  const handoverNow = site && win.open.handover ? buildHandover(journal, site, site.created, sitePoints, scope, docLangOf(site), job) : null;
  // P5.1: okładka karty — pierwszy plan albo najnowsze zdjęcie budowy; bez zdjęcia nagłówek jak dawniej.
  const cover = useMemo(() => (site ? siteCoverRef(journal, site) : null), [site, journal]);
  // Godziny budowy (1.4): łącznie i w bieżącym miesiącu, do dziś — Grafik ma zmiany zaplanowane naprzód.
  const dayTick = useDayClock();
  const hours = useMemo(() => {
    void dayTick;
    if (!site) return null;
    const today = localDayKey();
    const cards = Object.fromEntries(dir.map((x) => [x.id, x]));
    const workOf = (key: string) => workOn(shifts, key)?.minutes ?? 0;
    // 5.1: dziennik przechodzony raz; miesiąc to końcówka tej samej listy dni.
    const days = siteMinutesByDay(journal, cards, site.id, "0000-01-01", today, workOf, dayKeyOf);
    const monthDays = days.filter((d) => d.day >= `${today.slice(0, 8)}01`);
    return {
      total: sumSiteMinutes(days),
      month: sumSiteMinutes(monthDays),
      // P2.8: dni miesiąca dla panelu czasu (licznik, stawka, CSV).
      today,
      monthDays,
    };
  }, [site, dir, journal, shifts, dayTick]);
  /** Zwinięte dane w jednej linijce — widać, co jest w karcie, bez rozwijania. */
  const summary = site ? [site.address, site.investor, site.manager && `kier. ${site.manager}`].filter(Boolean).join(" · ") : "";
  /** Odbiorcy raportu w jednej linijce — widać, kto dostanie raport, bez rozwijania. */
  const recipients = [boss && (boss.name || "szef"), group && `„${group.name}”`].filter(Boolean).join(" · ");

  // Ten sam próg co klasy `lg:` okna.
  const wide = useMediaQuery("(min-width: 64rem)");
  const tallyBar = tally && <SiteTallyBar tally={tally} points={sitePointsProgress} onSelect={(id) => { const sec = sectionOfPanel(id); if (sec && sections.includes(sec)) pickSection(sec); }} />;

  return (
    // Pola w środku mówią słowami branży tej budowy.
    <TradeContext value={site ? tradeOf(site) : null}>
    <Dialog open={!!site} onOpenChange={close}>
      <ResponsiveDialogContent
        // Komputer: stan i akcje stoją po lewej, zakładki po prawej, każda kolumna przewija się sama. Stała wysokość, żeby okno nie skakało przy zmianie zakładki.
        className="max-h-sheet gap-0 overflow-y-auto overflow-x-hidden p-0 phone:pb-0 sm:max-w-md lg:h-184 lg:max-w-4xl lg:grid-cols-[20rem_minmax(0,1fr)] lg:grid-rows-[minmax(0,1fr)] lg:overflow-hidden"
        data-testid="site-card"
        // Woła się po zdjęciu okna z ekranu, przed oddaniem fokusu.
        onCloseAutoFocus={() => onExited?.()}
        // Esc w polu z własną obsługą (np. zmiana nazwy pomieszczenia) anuluje edycję, nie zamyka karty.
        onEscapeKeyDown={(e) => { if (e.target instanceof Element && e.target.closest("[data-own-escape]")) e.preventDefault(); }}
      >
        {site && (
          <>
            <div className="min-w-0 lg:overflow-y-auto lg:border-r lg:border-border lg:pb-5" data-testid="site-card-side">
            <div className={cover ? "space-y-2 border-b border-border px-5 pb-4 pt-12 max-sm:space-y-1 max-sm:pb-3 lg:pt-5" : "space-y-1 border-b border-border px-5 pb-4 pt-5 pr-12 max-sm:pb-3 lg:pr-5"}>
              {cover ? (
                // P5.1: okładka ze zdjęcia budowy — pod rzędem z przyciskiem zamknięcia, żeby „×” był czytelny.
                <div className="relative -mx-1 aspect-[16/7] overflow-hidden phone:aspect-[16/6] rounded-card bg-muted" data-testid="site-cover">
                  <NoteImage thumb="lg" imageRef={cover} alt="" className="absolute inset-0 h-full w-full object-cover" placeholderClassName="absolute inset-0 h-full w-full" />
                  <div className="absolute inset-x-0 bottom-0 space-y-1.5 bg-gradient-to-t from-black/80 via-black/45 to-transparent px-4 pb-3 pt-12 text-white">
                    <DialogTitle className="truncate font-display text-xl leading-tight text-white">{site.name}</DialogTitle>
                    {site.address && <p className="truncate text-xs text-white/85">{site.address}</p>}
                    {site.stages && <StageDots stages={siteStages(site)} onDark />}
                  </div>
                </div>
              ) : (
                <DialogTitle className="flex items-center gap-1.5">
                  <MapPin className="size-5 shrink-0 text-primary-ink" aria-hidden />
                  <span className="truncate">{site.name}</span>
                </DialogTitle>
              )}
              {!cover && site.stages && <div className="pt-1"><StageDots stages={siteStages(site)} /></div>}
              <DialogDescription className="font-mono text-xs tabular-nums" data-testid="site-card-stats">
                {[
                  showTrade && sitePack(site).label,
                  entriesPl(site.count),
                  site.open > 0 && `otwarte: ${problemsPl(site.open)}`,
                  period,
                  site.archived !== undefined && "w archiwum",
                ].filter(Boolean).join(" · ")}
              </DialogDescription>
              <div className="flex items-start justify-between gap-2">
              {hours && (hours.total.minutes > 0 || hours.total.unsplit > 0) ? (
                <p className="ui-meta min-w-0 pt-0.5 font-mono" data-testid="site-card-hours">
                  <Clock className="mr-1.5 inline size-3.5 align-[-2px] text-primary-ink" aria-hidden />
                  <span className="text-foreground">{formatHoursShort(hours.total.minutes)} h</span> łącznie
                  {" · "}<span className="text-foreground">{formatHoursShort(hours.month.minutes)} h</span> w tym miesiącu
                  {hours.total.unsplit > 0 && (
                    <span className="text-warning-ink">{` · ${dniPl(hours.total.unsplit)} bez podziału godzin`}</span>
                  )}
                </p>
              ) : (
                <p className="pt-0.5 font-mono text-xs text-muted-foreground max-sm:hidden">Bez godzin</p>
              )}
                {/* Na telefonie to samo robi „Godziny” na dolnym pasku. */}
                <button
                  type="button"
                  onClick={() => win.show("hours")}
                  className="pressable -my-1 inline-flex shrink-0 items-center gap-1 rounded px-1.5 py-1 text-xs font-medium text-primary-ink hover:bg-primary/10 coarse:min-h-11 max-sm:hidden"
                >
                  <Clock className="size-3.5" aria-hidden />Wpisz godziny
                </button>
              </div>
            </div>

            <div className="space-y-3 px-5 pt-4 phone:space-y-2 phone:pt-3">
              {/* B2: zdjęcie obok „Wpis tutaj”, nie na dole karty — pod panelami na telefonie nikt go nie szuka. */}
              <input ref={photoInput} type="file" accept="image/*" capture="environment" className="hidden" tabIndex={-1} aria-hidden onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ""; if (file) onPhoto(file); }} />
              <div className="flex gap-2 max-sm:hidden">
                <Button onClick={() => leaveTo(onNewEntry)} className="min-w-0 flex-1 coarse:h-11">
                  <Plus className="mr-1.5 size-4" aria-hidden />Wpis tutaj
                </Button>
                <Button variant="outline" onClick={() => photoInput.current?.click()} aria-label="Zdjęcie do wpisu" className="shrink-0 coarse:h-11">
                  <Camera className="size-4" aria-hidden /><span className="max-[380px]:sr-only">Zdjęcie</span>
                </Button>
              </div>
              {/* U2.1: na telefonie wszystkie skróty w jednym rzędzie, ikona nad podpisem; szerzej dwie kolumny. Na wąskim ekranie po trzy. */}
              <div className="grid grid-cols-2 gap-2 max-sm:-mx-2 max-sm:grid-cols-3 max-sm:gap-1 min-[360px]:max-sm:auto-cols-fr min-[360px]:max-sm:grid-flow-col min-[360px]:max-sm:grid-cols-none">
                {(nav || call || callManager) && (
                  <div className="contents" data-testid="site-quick">
                    {nav && <QuickLink href={nav} icon={Navigation} className={SHORTCUT}>Nawiguj</QuickLink>}
                    {call && <QuickLink href={call} icon={Phone} className={SHORTCUT} label={`Zadzwoń do inwestora: ${prettyPhone(site.phone!)}`}>{site.investor || "Inwestor"}</QuickLink>}
                    {sms && <QuickLink href={sms} icon={MessageSquare} className={SHORTCUT} label={`SMS do inwestora: ${prettyPhone(site.phone!)}`}>SMS</QuickLink>}
                    {callManager && <QuickLink href={callManager} icon={Phone} className={SHORTCUT} label={`Zadzwoń do kierownika: ${prettyPhone(site.managerPhone!)}`}>{site.manager || "Kierownik"}</QuickLink>}
                  </div>
                )}
                <Button variant="outline" onClick={() => leaveTo(onShowEntries)} disabled={site.count === 0} aria-label="Pokaż wpisy" className={cn("gap-1.5 coarse:h-11", SHORTCUT)}>
                  <ListFilter className="size-4" aria-hidden /><span className="sm:hidden">Wpisy</span><span className="max-sm:hidden">Pokaż wpisy</span>
                </Button>
                <Button variant="outline" onClick={() => leaveTo(onReport)} disabled={site.count === 0} className={cn("gap-1.5 coarse:h-11", SHORTCUT)}>
                  <FileText className="size-4" aria-hidden />Raport
                </Button>
              </div>
              {wide && tallyBar}
              {site.access && (
                <p className="flex items-start gap-2 rounded-field bg-warning/10 px-3 py-2 text-sm text-foreground" data-testid="site-access">
                  <KeyRound className="mt-0.5 size-4 shrink-0 text-warning-ink" aria-hidden />
                  <span className="min-w-0 whitespace-pre-line break-words"><span className="sr-only">Dostęp: </span>{site.access}</span>
                </p>
              )}
              <OnceHint id="card-segments-hint" label="Karta budowy" title="Karta ma pięć części." testId="card-segments-hint">
                {/* Fucha nie ma „Pieniędzy” — rozlicza się wyceną w „Zleceniu”. */}
                {job ? "Zlecenie (wycena, status, faktura), Dziś (etapy, godziny, usterki), Materiał, Punkty i Papiery." : "Dziś (etapy, godziny, usterki), Materiał, Punkty, Pieniądze i Papiery."} Karta otwiera się tam, gdzie skończyłeś.
              </OnceHint>
            </div>
            </div>

            <div className="min-w-0 lg:overflow-y-auto" data-testid="site-card-main">
            <Tabs value={section} onValueChange={(v) => isCardSection(v) && pickSection(v)}>
              {/* forceMount + Activity: panele zostają w drzewie (rozwinięte sekcje i wpisany tekst przeżywają zmianę segmentu), a ukryte renderują się z niskim priorytetem i bez efektów — karta otwiera się szybciej. */}
              <div className="sticky top-0 z-raised border-b border-border bg-background px-3 pb-2 pt-3 sm:px-5 lg:pr-14" data-testid="site-sections">
                <TabsList aria-label="Sekcje karty budowy" className="h-auto w-full justify-start overflow-x-auto scroll-fade-x scrollbar-none">
                  {sections.map((sec) => (
                    <TabsTrigger key={sec} value={sec} className="min-w-fit flex-1 px-1 sm:px-1.5 coarse:min-h-11">{SECTION_LABEL[sec]}</TabsTrigger>
                  ))}
                </TabsList>
              </div>
              {/* Miejsce na panele, żeby arkusz nie rósł w trakcie wysuwania. */}
              {!panelsReady && <div className="min-h-[60dvh]" aria-hidden />}
              {job && (
                <TabsContent value="zlecenie" forceMount className="mt-0 data-[state=inactive]:hidden space-y-3 px-5 pt-3 pb-3">
                  <Activity mode={panelsReady && section === "zlecenie" ? "visible" : "hidden"}>
                  <Suspense fallback={null}><SiteJobPanel site={site} job={job} onSign={() => { setScope([]); win.show("sign"); }} /></Suspense>
                  </Activity>
                </TabsContent>
              )}
              <TabsContent value="dzis" forceMount className="mt-0 data-[state=inactive]:hidden space-y-3 px-5 pt-3 pb-3">
                <Activity mode={panelsReady && section === "dzis" ? "visible" : "hidden"}>
                {/* Liczniki należą do przeglądu dnia; nad zakładkami zabierały miejsce każdej z nich. Obok zakładek (komputer) nie zabierają. */}
                {!wide && tallyBar}
                <SiteTodaySegment site={site} journal={journal} hours={hours} />
                </Activity>
              </TabsContent>
              <TabsContent value="material" forceMount className="mt-0 data-[state=inactive]:hidden space-y-3 px-5 pt-3 pb-3">
                <Activity mode={panelsReady && section === "material" ? "visible" : "hidden"}>
                <SiteMaterialSegment site={site} journal={journal} />
                </Activity>
              </TabsContent>
              <TabsContent value="punkty" forceMount className="mt-0 data-[state=inactive]:hidden space-y-3 px-5 pt-3 pb-3">
                <Activity mode={panelsReady && section === "punkty" ? "visible" : "hidden"}>
                <SitePointsPanel site={site} journal={journal} />
                {/* W budowie innej branży panel widać tylko, gdy są obwody (np. po zmianie branży) albo punkty, z których mogą powstać. */}
                <Suspense fallback={null}><SiteMeasurePanel site={site} onlyWithData={sitePack(site).protocol !== "measurements"} /></Suspense>
                </Activity>
              </TabsContent>
              {!job && (
                <TabsContent value="pieniadze" forceMount className="mt-0 data-[state=inactive]:hidden space-y-3 px-5 pt-3 pb-3">
                  <Activity mode={panelsReady && section === "pieniadze" ? "visible" : "hidden"}>
                  {/* Fucha rozlicza się wyceną w panelu zlecenia — „Rozliczenie” jest dla budów szefa. */}
                  <Suspense fallback={null}>
                  <SiteBillingPanel site={site} hours={hours?.total} />
                  <SiteExtraWorksPanel site={site} journal={journal} />
                  </Suspense>
                  </Activity>
                </TabsContent>
              )}
              <TabsContent value="papiery" forceMount className="mt-0 data-[state=inactive]:hidden pb-3 pt-3">
                <Activity mode={panelsReady && section === "papiery" ? "visible" : "hidden"}>
              <SiteDataForm form={form} setForm={setForm} setField={setField} editing={editing} setEditing={setEditing} summary={summary} dirty={dirty} error={error} save={save} />

              {/* Odbiorcy raportu (1.11) — te same dla wszystkich budów, więc formularz jest ten sam co w oknie raportu. */}
              <div className={cn(cardVariant(), "mx-5 mt-3")} data-testid="site-recipients">
                <button
                  type="button"
                  onClick={() => setRecipientsOpen((v) => !v)}
                  aria-expanded={recipientsOpen}
                  aria-controls="site-card-recipients"
                  className="pressable flex w-full items-center gap-2 rounded-card px-3 py-2.5 text-left coarse:min-h-11"
                >
                  <Send className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                  <span className="shrink-0 section-caps">Odbiorcy raportu</span>
                  <span className={cn("min-w-0 flex-1 truncate text-sm", !recipients && "text-muted-foreground")}>
                    {recipientsOpen ? "" : recipients || "nie ustawieni"}
                  </span>
                  <ChevronDown className={cn("size-4 shrink-0 text-muted-foreground transition-transform motion-reduce:transition-none", recipientsOpen && "rotate-180")} aria-hidden />
                </button>
                {recipientsOpen && (
                  <div id="site-card-recipients" className="border-t border-border px-3 py-3">
                    <RecipientsForm boss={boss} group={group} onDone={() => setRecipientsOpen(false)} className="" />
                  </div>
                )}
              </div>

              <section aria-labelledby="papiery-docs" className="space-y-3 px-5 pt-4">
                <h3 id="papiery-docs" className="section-caps">Dokumenty</h3>
                <Suspense fallback={null}>
                <SiteDocsPanel site={site} />
                <SitePlansRow siteId={site.id} onOpen={() => onOpenChange(false)} />
                </Suspense>
                <div className="grid grid-cols-2 gap-2">
                <Button
                  variant="outline"
                  onClick={() => win.show("handover")}
                  disabled={site.count === 0 && !site.stages}
                  className="col-span-2 coarse:h-11"
                  data-testid="handover-open"
                >
                  <ClipboardCheck className="mr-1.5 size-4" aria-hidden />Protokół odbioru
                  {site.signature && <span className={cn("ml-1 text-xs", signStale ? "text-warning-ink" : "text-muted-foreground")}>{signStale ? "zmieniono po podpisie" : "podpisany"}</span>}
                </Button>
                <Button
                  variant="outline"
                  onClick={() => win.show("diary")}
                  disabled={site.count === 0}
                  title="Wpisy dzień po dniu z osobami i miniaturami zdjęć, decyzje i roboty dodatkowe wyróżnione — cała budowa albo zakres dat"
                  className="col-span-2 coarse:h-11"
                  data-testid="site-diary-open"
                >
                  <BookOpen className="mr-1.5 size-4" aria-hidden />Dziennik budowy (PDF)
                </Button>
                {win.diaryMounted && <SiteDiaryDialog site={site} journal={journal} open={win.open.diary} onOpenChange={win.toggler("diary")} />}
                <Button
                  variant="outline"
                  onClick={zip}
                  disabled={site.count === 0 || zipping}
                  title="Raport i zdjęcia całej budowy w jednym pliku ZIP"
                  className="col-span-2 coarse:h-11"
                >
                  <Package className="mr-1.5 size-4" aria-hidden />{zipping ? "Pakuję…" : "Paczka ZIP"}
                </Button>
                <SiteStorageLine site={site} journal={journal} />
                </div>
              </section>

              <section aria-labelledby="papiery-service" className="space-y-3 px-5 pt-5">
                <h3 id="papiery-service" className="section-caps">Serwis i gwarancja</h3>
                <Suspense fallback={null}><SiteServicePanel site={site} /></Suspense>
              </section>

              <section aria-labelledby="papiery-site" className="grid grid-cols-2 gap-2 px-5 pt-5 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
                <h3 id="papiery-site" className="col-span-2 section-caps">Budowa</h3>
                <div className="col-span-2 empty:hidden"><SiteTradeRow site={site} /></div>
                <Button
                  variant="outline"
                  onClick={() => win.show("send")}
                  title="Plik .budowa dla pomocnika: etapy, braki, punkty, pomiary, plan i wpisy — bez pieniędzy i telefonów"
                  className="col-span-2 coarse:h-11"
                  data-testid="site-package-open"
                >
                  <Send className="mr-1.5 size-4" aria-hidden />Wyślij budowę pomocnikowi
                </Button>
                <Button
                  variant="outline"
                  onClick={() => win.show("pattern")}
                  title="Etapy i pomieszczenia tej budowy jako wzorzec dla następnych (bez odhaczeń, wpisów i pieniędzy)"
                  className="col-span-2 coarse:h-11"
                  data-testid="site-pattern-open"
                >
                  <Copy className="mr-1.5 size-4" aria-hidden />Zapisz jako wzorzec
                </Button>
                <SavePatternDialog site={site} open={win.open.pattern} onOpenChange={win.toggler("pattern")} />
                {!job && (
                  <Button variant="ghost" onClick={() => { setJobMeta(site.id, {}); pickSection("zlecenie"); toastWithUndo(`„${site.name}” to teraz zlecenie własne`, () => { removeJob(site.id); }); }} className="col-span-2 text-muted-foreground coarse:h-11"
                    title="Twoje zlecenie, nie budowa szefa: wycena, status, termin i PDF dla klienta">
                    <Wrench className="mr-1.5 size-4" aria-hidden />To zlecenie własne
                  </Button>
                )}
                <Button variant="ghost" onClick={toggleArchive} className="col-span-2 text-muted-foreground coarse:h-11">
                  {site.archived === undefined
                    ? <><Archive className="mr-1.5 size-4" aria-hidden />Do archiwum</>
                    : <><ArchiveRestore className="mr-1.5 size-4" aria-hidden />Przywróć z archiwum</>}
                </Button>
                <AlertDialog open={archiveAsk} onOpenChange={(o) => { if (!archiving) setArchiveAsk(o); }}>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle>Zarchiwizować „{site.name}”?</AlertDialogTitle>
                      <AlertDialogDescription>Wpisy zostają. Archiwum nie jest na liście budów; cofnąć można przyciskiem „Przywróć z archiwum”.</AlertDialogDescription>
                    </AlertDialogHeader>
                    <ArchiveDueNote siteId={site.id} />
                    <label className="flex items-start gap-2 text-sm">
                      <Checkbox checked={shrinkWithZip} onCheckedChange={(v) => setShrinkWithZip(v === true)} className="mt-0.5" />
                      <span>Zapisz paczkę ZIP i zmniejsz zdjęcia do miniatur (800 px)<span className="ui-hint block">Oryginały zostaną tylko w paczce. Tej zmiany nie da się cofnąć, dlatego najpierw powstaje ZIP.</span></span>
                    </label>
                    <AlertDialogFooter>
                      <AlertDialogCancel disabled={archiving}>Anuluj</AlertDialogCancel>
                      <AlertDialogAction disabled={archiving} onClick={(e) => { e.preventDefault(); void doArchive(true, shrinkWithZip); }}>{shrinkWithZip ? "Zapisz ZIP i zarchiwizuj" : "Zarchiwizuj"}</AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              </section>
                </Activity>
              </TabsContent>
            </Tabs>
            </div>
            {/* B2.3: na telefonie stałe akcje przy kciuku — wpis, zdjęcie, brak i godziny zawsze pod ręką, bez przewijania do góry karty. */}
            <div className="sticky bottom-0 z-raised grid grid-cols-4 gap-1.5 border-t border-border bg-background px-3 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:hidden" data-testid="site-thumb-bar">
              {/* Cztery przyciski wprost, nie przez tablicę z `.map`: React Compiler brał funkcje czytające refy w tablicy za odczyt w renderze. */}
              <ThumbButton label="Wpis tutaj" icon={Plus} primary onClick={() => leaveTo(onNewEntry)} />
              <ThumbButton label="Zdjęcie" aria="Zdjęcie do wpisu" icon={Camera} onClick={pickPhoto} />
              <ThumbButton label="Brak" aria="Dodaj brak materiału" icon={PackageX} onClick={addShortageHere} />
              <HoursThumb siteId={site.id} onClick={() => win.show("hours")} />
            </div>
          </>
        )}
      </ResponsiveDialogContent>
      {site && (
        <DayHoursDialog day={win.open.hours ? localDayKey() : null} siteId={site.id} onOpenChange={win.toggler("hours")} />
      )}
      {site && (
        <HandoverDialog site={site} rooms={sitePoints.rooms} scope={scope} onScope={setScope} stale={signStale} busy={pdfBusy}
          lang={docLangOf(site)} onLang={(l) => setSiteDocLang(site.id, l)}
          untranslated={handoverNow?.untranslated ?? []} unchecked={handoverNow?.checklist?.filter((c) => !c.done).length ?? 0}
          open={win.open.handover} onOpenChange={win.toggler("handover")} onSign={() => win.show("sign")}
          onPdf={() => void pdfHandover(scope)} onText={() => void shareHandover(scope)}
          onPrint={() => win.setHandover(buildHandover(journal, site, Date.now(), sitePoints, scope, docLangOf(site), job))} />
      )}
      {site && <SiteSignatureDialog site={site} rooms={sitePoints.rooms} scope={scope} stale={signStale} open={win.open.sign} onOpenChange={win.toggler("sign")} />}
      {site && <SitePackageExportDialog site={site} open={win.open.send} onOpenChange={win.toggler("send")} />}
      {win.handover && (
        <PrintRoot testId="handover-print" onDone={win.endHandover}>
          <HandoverPaper handover={win.handover} />
        </PrintRoot>
      )}
    </Dialog>
    </TradeContext>
  );
}

/** Skrót nad zakładkami karty na telefonie: ikona nad krótkim podpisem, żeby sześć zmieściło się w rzędzie. */
const SHORTCUT = "max-sm:h-12! max-sm:min-w-0 max-sm:flex-col max-sm:justify-center max-sm:gap-0.5 max-sm:px-0 max-sm:text-2xs max-sm:tracking-tight [&>span]:max-w-full";

/** B2: nierozliczona kwota w oknie archiwizacji — należności pomijają budowy z archiwum. Osobny komponent, żeby liczyć tylko przy otwartym oknie. */
function ArchiveDueNote({ siteId }: { siteId: string }) {
  const rows = useReceivables().rows.filter((r) => r.kind === "site" && r.siteId === siteId);
  if (rows.length === 0) return null;
  const due = (currency?: "EUR") => rows.find((r) => r.currency === currency)?.due ?? 0;
  return (
    <p className="rounded-field bg-warning/10 px-3 py-2 text-sm text-foreground" data-testid="archive-due">
      Nierozliczone: <span className="font-mono font-semibold tabular-nums">{formatBoth(due(), due("EUR"))}</span>. Po archiwizacji kwota zniknie z Należności na Dziś; zostanie w karcie, w Pieniądzach.
    </p>
  );
}

/** B2.3: przycisk paska kciuka w karcie budowy (telefon). */
function ThumbButton({ label, aria, icon: Icon, primary = false, disabled = false, onClick }: { label: string; aria?: string; icon: LucideIcon; primary?: boolean; disabled?: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={aria}
      className={cn(
        "pressable flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-card border px-1 text-xs font-medium disabled:opacity-60",
        primary ? "border-transparent bg-primary text-primary-foreground" : "border-border bg-card text-foreground hover:bg-muted",
      )}
    >
      <Icon className="size-5" aria-hidden />{label}
    </button>
  );
}

/** Q2: po „Wchodzę” kafel „Godziny” pokazuje biegnący czas na budowie; zegar minutowy tylko, gdy liczenie trwa. */
function HoursThumb({ siteId, onClick }: { siteId: string; onClick: () => void }) {
  const { records } = useEntryCheck();
  // eslint-disable-next-line react-hooks/purity -- godzina decyduje tylko, czy trwa jeszcze wczorajsze wejście
  const record = records.get(recordKey(siteId, openCheckDay(records, siteId, Date.now())));
  return record?.at !== undefined && record.leftAt === undefined
    ? <RunningHoursThumb at={record.at} onClick={onClick} />
    : <ThumbButton label="Godziny" aria="Wpisz godziny" icon={Clock} onClick={onClick} />;
}

function RunningHoursThumb({ at, onClick }: { at: number; onClick: () => void }) {
  const running = runningPresence({ site: "", day: "", done: [], at }, useNow());
  return <ThumbButton label={running ?? "Godziny"} aria={running ? `Wpisz godziny (na budowie ${running})` : "Wpisz godziny"} icon={Clock} onClick={onClick} />;
}
