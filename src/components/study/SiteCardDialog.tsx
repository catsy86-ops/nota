import { Activity, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Archive, ArchiveRestore, BookOpen, Copy, Wrench, ChevronDown, Clock, ClipboardCheck, FileText, KeyRound, ListFilter, MapPin, MessageSquare, Navigation, Package, PenLine, Phone, Send, Share2, Plus, Camera, PackageX, type LucideIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Checkbox } from "@/components/ui/checkbox";
import { ResponsiveDialogContent } from "@/components/ui/responsive-dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { isCardSection, rememberSection, sectionOfPanel, SECTION_LABEL, startSection, visibleSections, type CardSection } from "@/lib/study/cardSection";
import { haptic } from "@/lib/haptics";
import { useShifts } from "@/lib/shifts";
import { pluralPl } from "@/lib/plural";
import { saveSiteCard, useSiteDirectory, useStudy } from "@/lib/study/store";
import { proposeClient } from "@/lib/clients/siteClient";
import { enqueuePhoto } from "@/lib/study/photoQueue";
import { findSiteByName } from "@/lib/study/sites";
import { entriesPl, problemsPl } from "@/lib/study/journalView";
import { periodLabel, dayKeyOf, workOn } from "@/lib/study/report";
import { siteMinutesByDay, siteMinutesInRange } from "@/lib/study/siteHours";
import { formatHoursShort } from "@/lib/shifts/time";
import { localDayKey } from "@/lib/dayDone";
import { useDayClock, useNow } from "@/lib/dayClock";
import { useEntryCheck } from "@/lib/study/entryCheckStore";
import { recordKey, runningPresence } from "@/lib/study/entryCheck";
import { siteTally } from "@/lib/study/siteTally";
import { SiteTallyBar } from "./SiteTallyBar";
import { SitePointsPanel } from "./SitePointsPanel";
import { SiteDataForm } from "./site/SiteDataForm";
import { EMPTY_FORM, formOf, type SiteForm } from "./site/siteForm";
import { SiteMaterialSegment, SiteTodaySegment } from "./site/SiteSegments";
import { useSitePoints } from "@/lib/study/pointsStore";
import { pointsProgress } from "@/lib/study/points";
import { useSiteCardActions } from "./useSiteCardActions";
import { cn } from "@/lib/utils";
import { SiteBillingPanel } from "./SiteBillingPanel";
import { SiteExtraWorksPanel } from "./SiteExtraWorksPanel";
import { SiteJobPanel } from "./SiteJobPanel";
import { removeJob, setJobMeta, useJob } from "@/lib/study/jobsStore";
import { toastWithUndo } from "@/lib/undoToast";
import { SiteStorageLine } from "./SiteStorageLine";
import { StageDots } from "./StageDots";
import { NoteImage } from "@/components/NoteImage";
import { siteStages } from "@/lib/study/stages";
import { siteCoverRef } from "@/lib/study/siteCover";
import { SiteDocsPanel } from "./SiteDocsPanel";
import { SiteServicePanel } from "./SiteServicePanel";
import { PrintRoot } from "./PrintRoot";
import { HandoverPaper } from "./HandoverPaper";
import { SiteSignatureDialog } from "./SiteSignatureDialog";
import { SavePatternDialog } from "./SavePatternDialog";
import { SiteDiaryDialog } from "./SiteDiaryDialog";
import { SitePackageExportDialog } from "./SitePackageDialogs";
import { QuickLink } from "./QuickLink";
import { DayHoursDialog } from "./DayHoursDialog";
import { RecipientsForm } from "./RecipientsForm";
import { buildHandover, type Handover } from "@/lib/study/handover";
import { canViewTransition, withViewTransition } from "@/lib/viewTransition";
import { mapsHref, prettyPhone, smsHref, telHref } from "@/lib/study/contact";
import { useWakeLock } from "@/hooks/useWakeLock";
import { cardVariant } from "@/components/ui/card";
import { useTrackUse } from "@/lib/study/usage";
import { measureSpan } from "@/lib/study/perf";
import { OnceHint } from "@/components/guide/OnceHint";



/**
 * Karta budowy: na górze to, co na budowie się zmienia — „+ Wpis tutaj”, liczniki i panele etapów,
 * braków i zamówienia; dane (nazwa, adres, inwestor, telefony) zwinięte za „Edytuj dane”, bo
 * wpisuje się je raz (1.3 planu Praca 2026-10-24). Z karty prosto do wpisów tej budowy albo raportu.
 * Archiwum chowa budowę z pigułek — wpisy zostają na osi czasu.
 */
export function SiteCardDialog({
  siteId, onOpenChange, onShowEntries, onReport, onNewEntry,
}: {
  /** Otwarta karta; `null` = zamknięta. */
  siteId: string | null;
  onOpenChange: (open: boolean) => void;
  onShowEntries: (siteId: string) => void;
  onReport: (siteId: string) => void;
  /** „+ Wpis tutaj” — arkusz nowego wpisu z tą budową. */
  onNewEntry: (siteId: string) => void;
}) {
  const study = useStudy();
  const shifts = useShifts();
  const dir = useSiteDirectory();
  const site = siteId ? dir.find((s) => s.id === siteId) ?? null : null;
  /** H3.4: karta jest fuchą, gdy ma wpis w mapie zleceń. */
  const job = useJob(siteId ?? "");
  const [form, setForm] = useState<SiteForm>(EMPTY_FORM);
  /** Formularz danych rozwinięty; każda karta otwiera się zwinięta. */
  const [editing, setEditing] = useState(false);
  /** Formularz odbiorców raportu (1.11) rozwinięty; każda karta otwiera się zwinięta. */
  const [recipientsOpen, setRecipientsOpen] = useState(false);
  /** Okno „Godziny na budowach” nad kartą — dzień do zmiany w oknie, ta budowa zawsze na liście. */
  const [hoursOpen, setHoursOpen] = useState(false);
  /** Protokół odbioru w trakcie drukowania; `null` = nie drukujemy. */
  const [handover, setHandover] = useState<Handover | null>(null);
  const endHandover = useCallback(() => setHandover(null), [setHandover]);
  const [signOpen, setSignOpen] = useState(false);
  const [sendOpen, setSendOpen] = useState(false);
  const [patternOpen, setPatternOpen] = useState(false);
  const [diaryOpen, setDiaryOpen] = useState(false);
  /** Okno dziennika składa cały dziennik budowy (`buildSiteDiary`) — montowane dopiero przy pierwszym otwarciu (karta −~70 ms przy 3000 wpisów). */
  const [diaryMounted, setDiaryMounted] = useState(false);
  /** P3.4 Odbiór częściowy: wybrane pomieszczenia (id); pusty = cała budowa. */
  const [scope, setScope] = useState<string[]>([]);
  // B2.2: pięć segmentów zamiast kilkunastu paneli pod sobą; start tam, gdzie skończyłeś (`cardSection.ts`).
  const sections = useMemo(() => visibleSections(!!job), [job]);
  const [section, setSection] = useState<CardSection>("dzis");
  const siteIdNow = site?.id;
  // Inna karta zaczyna od zapamiętanego segmentu — korekta w renderze (poprzedni klucz w stanie), nie setState w efekcie.
  const [sectionFor, setSectionFor] = useState<string | undefined>(undefined);
  if (sectionFor !== siteIdNow) {
    setSectionFor(siteIdNow);
    if (siteIdNow) setSection(startSection(siteIdNow, sections));
  }
  const pickSection = (sec: CardSection) => {
    if (canViewTransition() && !window.matchMedia("(prefers-reduced-motion)").matches) {
      withViewTransition(() => { setSection(sec); if (siteIdNow) rememberSection(siteIdNow, sec); });
    } else {
      setSection(sec);
      if (siteIdNow) rememberSection(siteIdNow, sec);
    }
  };
  /** „Brak” z paska kciuka: segment Materiał i fokus w polu „Czego brakuje” (klawiatura od razu). */
  // Fokus idzie po przełączeniu segmentu (w efekcie), bo przejście widoku podmienia segment dopiero w następnej klatce (audyt UI #13).
  const focusShortage = useRef(false);
  const addShortageHere = () => {
    focusShortage.current = true;
    pickSection("material");
  };
  useEffect(() => {
    if (section !== "material" || !focusShortage.current) return;
    focusShortage.current = false;
    document.querySelector<HTMLInputElement>('[data-testid="site-card"] [data-testid="site-shortages"] input')?.focus();
  }, [section]);
  // Segment, którego już nie ma (np. zlecenie zniknęło po synchronizacji), nie zostawia pustej karty (audyt UI #28).
  if (!sections.includes(section)) setSection(sections[0]);
  useTrackUse("karta-budowy", !!site);
  const cardOpen = !!site;
  useEffect(() => { if (cardOpen) measureSpan("otwarcie-karty-budowy")(); }, [cardOpen]);
  useTrackUse("paczka-budowy", sendOpen);
  useTrackUse("podpis-klienta", signOpen);

  // Tylko przy otwarciu innej karty — zmiany z drugiego telefonu nie kasują pisanego tekstu. Korekta w renderze.
  const [formFor, setFormFor] = useState<string | null | undefined>(undefined);
  if (formFor !== siteId) {
    setFormFor(siteId);
    if (site) setForm(formOf(site));
    setEditing(false);
    setRecipientsOpen(false);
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
    site, study, dir, shifts, persistDirty, onArchived: () => onOpenChange(false),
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
    if (!open && canViewTransition() && !window.matchMedia("(prefers-reduced-motion)").matches) {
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
  const tally = useMemo(() => (site ? siteTally(site, study.journal) : null), [site, study.journal]);
  const sitePoints = useSitePoints(site?.id ?? "");
  const sitePointsProgress = useMemo(() => pointsProgress(sitePoints.points), [sitePoints]);
  // P5.1: okładka karty — pierwszy plan albo najnowsze zdjęcie budowy; bez zdjęcia nagłówek jak dawniej.
  const cover = useMemo(() => (site ? siteCoverRef(study.journal, site) : null), [site, study.journal]);
  // Godziny budowy (1.4): łącznie i w bieżącym miesiącu, do dziś — Grafik ma zmiany zaplanowane naprzód.
  const dayTick = useDayClock();
  const hours = useMemo(() => {
    void dayTick;
    if (!site) return null;
    const today = localDayKey();
    const cards = Object.fromEntries(dir.map((x) => [x.id, x]));
    const workOf = (key: string) => workOn(shifts, key)?.minutes ?? 0;
    return {
      total: siteMinutesInRange(study.journal, cards, site.id, "0000-01-01", today, workOf, dayKeyOf),
      month: siteMinutesInRange(study.journal, cards, site.id, `${today.slice(0, 8)}01`, today, workOf, dayKeyOf),
      // P2.8: dni miesiąca dla panelu czasu (licznik, stawka, CSV).
      today,
      monthDays: siteMinutesByDay(study.journal, cards, site.id, `${today.slice(0, 8)}01`, today, workOf, dayKeyOf),
    };
  }, [site, dir, study.journal, shifts, dayTick]);
  /** Zwinięte dane w jednej linijce — widać, co jest w karcie, bez rozwijania. */
  const summary = site ? [site.address, site.investor, site.manager && `kier. ${site.manager}`].filter(Boolean).join(" · ") : "";
  /** Odbiorcy raportu w jednej linijce — widać, kto dostanie raport, bez rozwijania. */
  const recipients = [study.boss && (study.boss.name || "szef"), study.group && `„${study.group.name}”`].filter(Boolean).join(" · ");

  return (
    <Dialog open={!!site} onOpenChange={close}>
      <ResponsiveDialogContent
        className="max-h-sheet gap-0 overflow-y-auto p-0 sm:max-w-md"
        data-testid="site-card"
        // Esc w polu z własną obsługą (np. zmiana nazwy pomieszczenia) anuluje edycję, nie zamyka karty.
        onEscapeKeyDown={(e) => { if (e.target instanceof Element && e.target.closest("[data-own-escape]")) e.preventDefault(); }}
      >
        {site && (
          <>
            <div className={cover ? "space-y-2 border-b border-border px-5 pb-4 pt-12" : "space-y-1 border-b border-border px-5 pb-4 pt-5 pr-12"}>
              {cover ? (
                // P5.1: okładka ze zdjęcia budowy — pod rzędem z przyciskiem zamknięcia, żeby „×” był czytelny.
                <div className="relative -mx-1 aspect-[16/7] overflow-hidden rounded-card bg-muted" data-testid="site-cover">
                  <NoteImage imageRef={cover} alt="" className="absolute inset-0 h-full w-full object-cover" placeholderClassName="absolute inset-0 h-full w-full" />
                  <div className="absolute inset-x-0 bottom-0 space-y-1.5 bg-gradient-to-t from-black/80 via-black/45 to-transparent px-4 pb-3 pt-12 text-white">
                    <DialogTitle className="truncate font-display text-xl leading-tight text-white">{site.name}</DialogTitle>
                    {site.address && <p className="truncate text-xs text-white/85">{site.address}</p>}
                    {site.stages && <StageDots stages={siteStages(site)} onDark />}
                  </div>
                </div>
              ) : (
                <DialogTitle className="flex items-center gap-1.5 font-display text-lg">
                  <MapPin className="size-5 shrink-0 text-primary-ink" aria-hidden />
                  <span className="truncate">{site.name}</span>
                </DialogTitle>
              )}
              {!cover && site.stages && <div className="pt-1"><StageDots stages={siteStages(site)} /></div>}
              <DialogDescription className="font-mono text-xs tabular-nums" data-testid="site-card-stats">
                {[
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
                    <span className="text-warning-ink">{` · ${hours.total.unsplit} ${pluralPl(hours.total.unsplit, ["dzień", "dni", "dni"])} do podziału`}</span>
                  )}
                </p>
              ) : (
                <p className="pt-0.5 font-mono text-xs text-muted-foreground">Bez godzin</p>
              )}
                <button
                  type="button"
                  onClick={() => setHoursOpen(true)}
                  className="pressable -my-1 inline-flex shrink-0 items-center gap-1 rounded px-1.5 py-1 text-xs font-medium text-primary-ink hover:bg-primary/10 coarse:min-h-11"
                >
                  <Clock className="size-3.5" aria-hidden />Wpisz godziny
                </button>
              </div>
            </div>

            {(nav || call || callManager || site.access) && (
              <div className="space-y-2 border-b border-border px-5 py-3" data-testid="site-quick">
                {(nav || call || callManager) && (
                  <div className="grid grid-cols-2 gap-2">
                    {nav && <QuickLink href={nav} icon={Navigation}>Nawiguj</QuickLink>}
                    {call && <QuickLink href={call} icon={Phone} label={`Zadzwoń do inwestora: ${prettyPhone(site.phone!)}`}>{site.investor || "Inwestor"}</QuickLink>}
                    {sms && <QuickLink href={sms} icon={MessageSquare} label={`SMS do inwestora: ${prettyPhone(site.phone!)}`}>SMS</QuickLink>}
                    {callManager && <QuickLink href={callManager} icon={Phone} label={`Zadzwoń do kierownika: ${prettyPhone(site.managerPhone!)}`}>{site.manager || "Kierownik"}</QuickLink>}
                  </div>
                )}
                {site.access && (
                  <p className="flex items-start gap-2 rounded-field bg-warning/10 px-3 py-2 text-sm text-foreground" data-testid="site-access">
                    <KeyRound className="mt-0.5 size-4 shrink-0 text-warning-ink" aria-hidden />
                    <span className="min-w-0 whitespace-pre-line break-words"><span className="sr-only">Dostęp: </span>{site.access}</span>
                  </p>
                )}
              </div>
            )}

            <div className="space-y-3 px-5 pt-4">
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
              {/* Najczęstsze skróty zostają nad segmentami: wpisy tej budowy i raport dla szefa. */}
              <div className="grid grid-cols-2 gap-2">
                <Button variant="outline" onClick={() => leaveTo(onShowEntries)} disabled={site.count === 0} className="coarse:h-11">
                  <ListFilter className="mr-1.5 size-4" aria-hidden />Pokaż wpisy
                </Button>
                <Button variant="outline" onClick={() => leaveTo(onReport)} disabled={site.count === 0} className="coarse:h-11">
                  <FileText className="mr-1.5 size-4" aria-hidden />Raport
                </Button>
              </div>
              {tally && <SiteTallyBar tally={tally} points={sitePointsProgress} onSelect={(id) => { const sec = sectionOfPanel(id); if (sec && sections.includes(sec)) pickSection(sec); }} />}
              {job && <SiteJobPanel site={site} job={job} onSign={() => setSignOpen(true)} />}
              <OnceHint id="card-segments-hint" label="Karta budowy" title={job ? "Karta ma cztery części." : "Karta ma pięć części."} testId="card-segments-hint">
                {/* Fucha nie ma „Pieniędzy” — rozlicza się wyceną w panelu zlecenia. */}
                {job ? "Dziś (etapy, godziny, usterki), Materiał, Punkty i Papiery; pieniądze są w zleceniu." : "Dziś (etapy, godziny, usterki), Materiał, Punkty, Pieniądze i Papiery."} Karta otwiera się tam, gdzie skończyłeś.
              </OnceHint>
            </div>

            <Tabs value={section} onValueChange={(v) => isCardSection(v) && pickSection(v)}>
              {/* forceMount + Activity: panele zostają w drzewie (rozwinięte sekcje i wpisany tekst przeżywają zmianę segmentu), a ukryte renderują się z niskim priorytetem i bez efektów — karta otwiera się szybciej. */}
              <div className="sticky top-0 z-raised border-b border-border bg-background px-5 pb-2 pt-3" data-testid="site-sections">
                <TabsList aria-label="Sekcje karty budowy" className="h-auto w-full justify-start overflow-x-auto [scrollbar-width:none]">
                  {sections.map((sec) => (
                    <TabsTrigger key={sec} value={sec} className="min-w-fit flex-1 px-1.5 coarse:min-h-11">{SECTION_LABEL[sec]}</TabsTrigger>
                  ))}
                </TabsList>
              </div>
              <TabsContent value="dzis" forceMount className="mt-0 data-[state=inactive]:hidden space-y-3 px-5 pt-3 pb-3">
                <Activity mode={section === "dzis" ? "visible" : "hidden"}>
                <SiteTodaySegment site={site} journal={study.journal} hours={hours} />
                </Activity>
              </TabsContent>
              <TabsContent value="material" forceMount className="mt-0 data-[state=inactive]:hidden space-y-3 px-5 pt-3 pb-3">
                <Activity mode={section === "material" ? "visible" : "hidden"}>
                <SiteMaterialSegment site={site} journal={study.journal} />
                </Activity>
              </TabsContent>
              <TabsContent value="punkty" forceMount className="mt-0 data-[state=inactive]:hidden space-y-3 px-5 pt-3 pb-3">
                <Activity mode={section === "punkty" ? "visible" : "hidden"}>
                <SitePointsPanel site={site} journal={study.journal} />
                </Activity>
              </TabsContent>
              {!job && (
                <TabsContent value="pieniadze" forceMount className="mt-0 data-[state=inactive]:hidden space-y-3 px-5 pt-3 pb-3">
                  <Activity mode={section === "pieniadze" ? "visible" : "hidden"}>
                  {/* Fucha rozlicza się wyceną w panelu zlecenia — „Rozliczenie” jest dla budów szefa. */}
                  <SiteBillingPanel site={site} hours={hours?.total} />
                  <SiteExtraWorksPanel site={site} journal={study.journal} />
                  </Activity>
                </TabsContent>
              )}
              <TabsContent value="papiery" forceMount className="mt-0 data-[state=inactive]:hidden pb-3 pt-3">
                <Activity mode={section === "papiery" ? "visible" : "hidden"}>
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
                    <RecipientsForm boss={study.boss} group={study.group} onDone={() => setRecipientsOpen(false)} className="" />
                  </div>
                )}
              </div>

              <div className="space-y-3 px-5 py-3">
                <SiteDocsPanel site={site} />
                <SiteServicePanel site={site} />
              </div>

              <div className="grid grid-cols-2 gap-2 border-t border-border px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
                <Button
                  variant="outline"
                  onClick={zip}
                  disabled={site.count === 0 || zipping}
                  title="Raport i zdjęcia całej budowy w jednym pliku ZIP"
                  className="col-span-2 coarse:h-11"
                >
                  <Package className="mr-1.5 size-4" aria-hidden />{zipping ? "Pakuję…" : "Paczka ZIP"}
                </Button>
                <SiteStorageLine site={site} journal={study.journal} />
                {sitePoints.rooms.length > 1 && (
                  <div className="col-span-2 space-y-1" data-testid="handover-scope-pick">
                    <p className="ui-label" id="handover-scope-label">Zakres protokołu odbioru</p>
                    <div className="flex flex-wrap gap-1.5" role="group" aria-labelledby="handover-scope-label">
                      <Button type="button" variant="chip" size="chip-md" aria-pressed={scope.length === 0} onClick={() => setScope([])}
                        className={scope.length === 0 ? "font-medium" : "text-muted-foreground"}>
                        Cała budowa
                      </Button>
                      {sitePoints.rooms.map((r) => {
                        const on = scope.includes(r.id);
                        return (
                          <Button key={r.id} type="button" variant="chip" size="chip-md" aria-pressed={on} onClick={() => setScope((s) => (on ? s.filter((x) => x !== r.id) : [...s, r.id]))}
                            className={on ? "font-medium" : "text-muted-foreground"}>
                            {r.name}
                          </Button>
                        );
                      })}
                    </div>
                  </div>
                )}
                <Button
                  variant="outline"
                  onClick={() => setHandover(buildHandover(study.journal, site, Date.now(), sitePoints, scope))}
                  disabled={site.count === 0 && !site.stages}
                  title="Etapy, próby szczelności, uwagi i zdjęcia na jednej kartce z miejscem na podpisy — wydruk albo PDF"
                  className="coarse:h-11"
                >
                  <ClipboardCheck className="mr-1.5 size-4" aria-hidden />Protokół odbioru
                </Button>
                <Button
                  variant="outline"
                  onClick={() => void shareHandover(scope)}
                  disabled={site.count === 0 && !site.stages}
                  title="Ten sam protokół jako tekst — do wiadomości dla inwestora albo szefa"
                  className="coarse:h-11"
                >
                  <Share2 className="mr-1.5 size-4" aria-hidden />Tekst protokołu
                </Button>
                <Button
                  variant="outline"
                  onClick={() => void pdfHandover(scope)}
                  disabled={(site.count === 0 && !site.stages) || pdfBusy}
                  title="Protokół jako plik PDF z nagłówkiem firmy, zdjęciami i numerami stron — do wysłania albo wydruku"
                  className="coarse:h-11"
                >
                  <FileText className="mr-1.5 size-4" aria-hidden />{pdfBusy ? "Przygotowuję…" : "PDF protokołu"}
                </Button>
                <Button
                  variant="outline"
                  onClick={() => { setDiaryMounted(true); setDiaryOpen(true); }}
                  disabled={site.count === 0}
                  title="Wpisy dzień po dniu z osobami i miniaturami zdjęć, decyzje i roboty dodatkowe wyróżnione — cała budowa albo zakres dat"
                  className="col-span-2 coarse:h-11"
                  data-testid="site-diary-open"
                >
                  <BookOpen className="mr-1.5 size-4" aria-hidden />Dziennik budowy (PDF)
                </Button>
                {diaryMounted && <SiteDiaryDialog site={site} journal={study.journal} open={diaryOpen} onOpenChange={setDiaryOpen} />}
                <Button
                  variant="outline"
                  onClick={() => setSignOpen(true)}
                  title={site.signature ? "Podpis klienta jest na protokole — obejrzyj, złóż od nowa albo usuń" : "Klient podpisuje palcem na telefonie; podpis trafia na wydruk i PDF protokołu"}
                  className="coarse:h-11"
                  data-testid="site-signature-open"
                >
                  <PenLine className="mr-1.5 size-4" aria-hidden />{site.signature ? "Podpisany" : "Podpis klienta"}
                </Button>
                <Button
                  variant="outline"
                  onClick={() => setSendOpen(true)}
                  title="Plik .budowa dla pomocnika: etapy, braki, punkty, plan i wpisy — bez pieniędzy i telefonów"
                  className="col-span-2 coarse:h-11"
                  data-testid="site-package-open"
                >
                  <Send className="mr-1.5 size-4" aria-hidden />Wyślij budowę pomocnikowi
                </Button>
                <Button
                  variant="outline"
                  onClick={() => setPatternOpen(true)}
                  title="Etapy i pomieszczenia tej budowy jako wzorzec dla następnych (bez odhaczeń, wpisów i pieniędzy)"
                  className="col-span-2 coarse:h-11"
                  data-testid="site-pattern-open"
                >
                  <Copy className="mr-1.5 size-4" aria-hidden />Zapisz jako wzorzec
                </Button>
                <SavePatternDialog site={site} open={patternOpen} onOpenChange={setPatternOpen} />
                {!job && (
                  <Button variant="ghost" onClick={() => { setJobMeta(site.id, {}); toastWithUndo(`„${site.name}” to teraz zlecenie własne`, () => { removeJob(site.id); }); }} className="col-span-2 text-muted-foreground coarse:h-11"
                    title="Twoje zlecenie, nie budowa szefa: wycena, status, termin i PDF dla klienta">
                    <Wrench className="mr-1.5 size-4" aria-hidden />To zlecenie własne (fucha)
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
                    <label className="flex items-start gap-2 text-sm">
                      <Checkbox checked={shrinkWithZip} onCheckedChange={(v) => setShrinkWithZip(v === true)} className="mt-0.5" />
                      <span>Zapisz paczkę ZIP i zmniejsz zdjęcia do miniatur (800 px)<span className="block text-xs text-muted-foreground">Oryginały zostaną tylko w paczce. Tej zmiany nie da się cofnąć, dlatego najpierw powstaje ZIP.</span></span>
                    </label>
                    <AlertDialogFooter>
                      <AlertDialogCancel disabled={archiving}>Anuluj</AlertDialogCancel>
                      <AlertDialogAction disabled={archiving} onClick={(e) => { e.preventDefault(); void doArchive(true, shrinkWithZip); }}>{shrinkWithZip ? "Zapisz ZIP i zarchiwizuj" : "Zarchiwizuj"}</AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              </div>
                </Activity>
              </TabsContent>
            </Tabs>
            {/* B2.3: na telefonie stałe akcje przy kciuku — wpis, zdjęcie, brak i godziny zawsze pod ręką, bez przewijania do góry karty. */}
            <div className="sticky bottom-0 z-raised grid grid-cols-4 gap-1.5 border-t border-border bg-background px-3 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:hidden" data-testid="site-thumb-bar">
              {/* Cztery przyciski wprost, nie przez tablicę z `.map`: React Compiler brał funkcje czytające refy w tablicy za odczyt w renderze. */}
              <ThumbButton label="Wpis tutaj" icon={Plus} primary onClick={() => leaveTo(onNewEntry)} />
              <ThumbButton label="Zdjęcie" aria="Zdjęcie do wpisu" icon={Camera} onClick={pickPhoto} />
              <ThumbButton label="Brak" aria="Dodaj brak materiału" icon={PackageX} onClick={addShortageHere} />
              <HoursThumb siteId={site.id} onClick={() => setHoursOpen(true)} />
            </div>
          </>
        )}
      </ResponsiveDialogContent>
      {site && (
        <DayHoursDialog day={hoursOpen ? localDayKey() : null} siteId={site.id} onOpenChange={(o) => { if (!o) setHoursOpen(false); }} />
      )}
      {site && <SiteSignatureDialog site={site} open={signOpen} onOpenChange={setSignOpen} />}
      {site && <SitePackageExportDialog site={site} open={sendOpen} onOpenChange={setSendOpen} />}
      {handover && (
        <PrintRoot testId="handover-print" onDone={endHandover}>
          <HandoverPaper handover={handover} />
        </PrintRoot>
      )}
    </Dialog>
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
  const record = useEntryCheck().records.get(recordKey(siteId, localDayKey()));
  return record?.at !== undefined && record.leftAt === undefined
    ? <RunningHoursThumb at={record.at} onClick={onClick} />
    : <ThumbButton label="Godziny" aria="Wpisz godziny" icon={Clock} onClick={onClick} />;
}

function RunningHoursThumb({ at, onClick }: { at: number; onClick: () => void }) {
  const running = runningPresence({ site: "", day: "", done: [], at }, useNow());
  return <ThumbButton label={running ?? "Godziny"} aria={running ? `Wpisz godziny (na budowie ${running})` : "Wpisz godziny"} icon={Clock} onClick={onClick} />;
}
