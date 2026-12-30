import { Fragment, lazy, Suspense, useCallback, useDeferredValue, useEffect, useMemo, useState, type MouseEvent } from "react";
import { flushSync } from "react-dom";
import { useInvoicing } from "@/lib/study/invoicing";
import { weekSeparators } from "@/lib/study/journalWeeks";
import { Archive, Car, FileArchive, Clock, ChevronDown, ChevronRight, FileText, Flag, Images, LayoutGrid, MapPin, PackageCheck, Receipt, Plus, Search, SlidersHorizontal, Sunrise, Trash2, TriangleAlert, Truck, Wrench, X } from "lucide-react";
import { studyReminders } from "@/lib/study/reminders";
import { Select } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { StatusPanel } from "@/components/StatusPanel";
import { EmptySketch } from "@/components/EmptyIllustration";
import { JOURNAL_GLYPH } from "@/lib/emptyGlyphs";
import { cn } from "@/lib/utils";
import { pluralPl } from "@/lib/plural";
import { useLatestRef } from "@/hooks/useLatestRef";
import { TOPICS, topicTitle } from "@/lib/study/content";
import { openProblems, setSite, useSiteDirectory, useStudyLists, useStudyJournal, useStudySites } from "@/lib/study/store";
import {
  cleanJournalFilter, contextSiteName, entriesPl, filterJournal, groupJournal, isFiltered, activeFilterCount, NO_FILTER, OLDER_STEP, problemsPl, RECENT_DAYS, RESULTS_FIRST, resultsUpToDay, splitRecent, splitResults,
  type JournalFilter, type KindFilter,
} from "@/lib/study/journalView";
import { draftElsewhere, patchJournalDraft, useHasJournalDraft } from "@/lib/study/draft";
import { openJournalSheet } from "@/lib/study/entrySheet";
import { coverPhotoCount } from "@/lib/study/coverPhotos";
import { JournalEntrySheet } from "./JournalEntrySheet";
import { JournalItem } from "./JournalItem";
import { JournalPhotoButton } from "./JournalPhotoButton";
import { JournalReportDialog } from "./JournalReport";
import { SiteCardHost } from "./SiteCardHost";
import { PhotoGalleryDialog } from "./PhotoGallery";
import { ReminderRow } from "./ReminderRow";
import { readSiteParam, takeSiteParam } from "@/lib/study/siteLink";
import { NewSiteDialog } from "./NewSiteDialog";
import { SitePackageImportDialog } from "./SitePackageDialogs";
import { PhotoDayDialog } from "./PhotoDayDialog";
import { useJournalDialogs } from "./useJournalDialogs";
import { JobsDialog } from "./JobsDialog";
import { WholesaleOrderDialog } from "./WholesaleOrderDialog";
import { tradeOf } from "@/lib/study/trades/registry";
import { useTradePack } from "./tradeContext";

const InvoicesDialog = lazy(() => import("./InvoicesDialog").then((m) => ({ default: m.InvoicesDialog })));
const AccountantExportDialog = lazy(() => import("./AccountantExportDialog").then((m) => ({ default: m.AccountantExportDialog })));
const VanDialog = lazy(() => import("./VanDialog").then((m) => ({ default: m.VanDialog })));
const MileageDialog = lazy(() => import("./MileageDialog").then((m) => ({ default: m.MileageDialog })));
const JournalTrashDialog = lazy(() => import("./JournalTrashDialog").then((m) => ({ default: m.JournalTrashDialog })));
import { useJournalTrash } from "@/lib/study/journalTrash";
import { EndDaySheet } from "./EndDaySheet";
import { StartDaySheet } from "./StartDaySheet";
import { JournalToolsSheet, type JournalTool } from "./JournalToolsSheet";
import { useVan } from "@/lib/study/vanStore";
import { vanStock } from "@/lib/study/van";
import { wholesaleGroups } from "@/lib/study/order";
import { useJobs } from "@/lib/study/jobsStore";
import { formatBoth } from "@/lib/format/money";
import { unpaidTotal } from "@/lib/study/jobs";
import { useInvoices, useInvoicedBySite } from "@/lib/ksef/invoicesStore";
import { DayHoursDialog } from "./DayHoursDialog";
import { EntryCheckCard } from "./EntryCheck";
import { useShifts } from "@/lib/shifts";
import { formatHoursShort } from "@/lib/shifts/time";
import { dayKeyOf, workOn } from "@/lib/study/report";
import { dayHours, entriesByDay, type DayHours } from "@/lib/study/siteHours";
import { siteStages, stageName, stageProgress } from "@/lib/study/stages";
import { useSitePoints } from "@/lib/study/pointsStore";
import { PRACA } from "@/lib/storage/names";
import { SiteCalendar } from "./SiteCalendar";
import { entrySiteId } from "@/lib/study/sites";
import { OnceHint } from "@/components/guide/OnceHint";
import { IS_TOUCH } from "@/lib/platform";
import { useNow } from "@/lib/dayClock";
import { useMediaQuery } from "@/hooks/useMediaQuery";

const DAY_MS = 24 * 60 * 60 * 1000;

const KIND_CHIPS: { value: KindFilter | null; label: string }[] = [
  { value: null, label: "Wszystkie" },
  { value: "ok", label: "Zrobione" },
  { value: "problem", label: "Problemy" },
  { value: "open", label: "Otwarte" },
  { value: "note", label: "Notatki" },
  { value: "decision", label: "Decyzje" },
  { value: "extra", label: "Roboty dodatkowe" },
];

/** P4.1: filtr osi pamiętany w sesji (do zamknięcia karty) — powrót do dziennika nie gubi wybranych pigułek. */
function loadFilter(): JournalFilter {
  try { const raw = sessionStorage.getItem(PRACA.journalFilter); return raw ? cleanJournalFilter(JSON.parse(raw)) : NO_FILTER; } catch { return NO_FILTER; }
}
function saveFilter(f: JournalFilter) {
  try { sessionStorage.setItem(PRACA.journalFilter, JSON.stringify(f)); } catch { /* prywatne okno — filtr tylko w pamięci */ }
}


/**
 * Dziennik z budowy: na górze to, co już zapisane, nowy wpis w arkuszu („+ Wpis”, „+” w dolnym
 * pasku, skrót z ekranu głównego). Problem cofa temat do powtórki, a „Zrobione” liczy się jako praktyka.
 * Problem zostaje otwarty, dopóki nie oznaczysz go jako rozwiązanego; poprawka i usunięcie wpisu — w arkuszu.
 * Oś czasu: dzień → budowa, ostatnie 30 dni (starsze porcjami za „Pokaż starsze”); z filtrem najnowsze wyniki z całego dziennika, też porcjami.
 * Pisanie w arkuszu nie przerysowuje osi: dziennik słucha tylko „czy jest szkic”, a wiersze są w `memo`.
 */
export function StudyJournal({ onPractice, cardRequest = 0, onLeaveCard }: { /** Koniec karty budowy: `true` = zamknięta, `false` = przejście z niej do wpisów, raportu albo nowego wpisu. */ onLeaveCard?: (closed: boolean) => void; onPractice: (topicId: string) => void; /** Rośnie, gdy ktoś prosi o kartę budowy z adresu (`?budowa=`), a Dziennik już jest na ekranie. */ cardRequest?: number }) {
  const journal = useStudyJournal();
  const studySites = useStudySites();
  const hasDraft = useHasJournalDraft();
  const lists = useStudyLists();
  /** Punkty listy kontrolnej na temat — „punkty 3/7” przy wpisie. */
  const pointsByTopic = useMemo(() => {
    const out = new Map<string, number>();
    for (const c of lists.checklist) out.set(c.topic, (out.get(c.topic) ?? 0) + 1);
    return out;
  }, [lists]);
  /** Powiększone zdjęcia wpisu i bieżące — galeria przewija wszystkie zdjęcia jednego wpisu. */
  const [zoom, setZoom] = useState<{ refs: string[]; index: number } | null>(null);
  const [filter, setFilter] = useState<JournalFilter>(loadFilter);
  useEffect(() => saveFilter(filter), [filter]);
  // P4.1: etap i pomieszczenie dotyczą wybranej budowy.
  const filterPoints = useSitePoints(filter.site ?? "");
  const roomOf = useMemo(() => new Map(filterPoints.points.map((p) => [p.id, p.room] as const)), [filterPoints]);
  /** Ile starszych niż 30 dni wpisów pokazać — „Pokaż starsze” dokłada `OLDER_STEP`. */
  const [olderShown, setOlderShown] = useState(0);
  // Pole szukania reaguje od razu, a oś liczy się i rysuje w tle — inaczej każda litera czekała na cały dziennik.
  // Pozostałe filtry działają bez opóźnienia (kalendarz budowy startuje od wpisów wybranej budowy).
  const { kind, site, topic, stage, room, photos } = filter;
  const query = useDeferredValue(filter.query);
  const applied = useMemo<JournalFilter>(() => ({ kind, site, topic, stage, room, photos, query }), [kind, site, topic, stage, room, photos, query]);
  /** Ile wyników pokazać — dla tego filtra; po zmianie filtra znowu `RESULTS_FIRST`. */
  const [portion, setPortion] = useState<{ filter: JournalFilter; limit: number } | null>(null);
  const resultsLimit = portion?.filter === applied ? portion.limit : RESULTS_FIRST;
  const dlg = useJournalDialogs();
  const { open: is, show, toggler, cardRef, setCard, setHoursDay, openReport } = dlg;
  const shifts = useShifts();
  const [showArchived, setShowArchived] = useState(false);
  // Przypomnienia „> 3 dni” liczą się od dzisiaj — po północy lista ma się odświeżyć sama.
  // Chwila z zegara doby (północ, powrót na kartę): granice „ostatnich 30 dni”, tygodnia i terminów przesuwają się z dniem.
  const dayNow = useNow(0);
  const patch = (p: Partial<JournalFilter>) => setFilter((f) => ({ ...f, ...p }));
  // Stabilne callbacki dla wierszy w `memo` — `onPractice` z widoku bywa nowy przy każdym renderze.
  const practiceRef = useLatestRef(onPractice);
  const practice = useCallback((topicId: string) => practiceRef.current(topicId), [practiceRef]);
  const showTopic = useCallback((topic: string) => setFilter((f) => ({ ...f, topic })), []);
  const zoomPhoto = useCallback((refs: string[], index: number) => setZoom({ refs, index }), []);
  /** Nowy wpis na tej budowie (`""` = bez budowy): z filtra dziennika albo z „+ Wpis tutaj” w karcie. */
  function openEntryAt(siteName: string | null) {
    if (siteName !== null) setSite(siteName);
    openJournalSheet();
  }
  const filtered = isFiltered(applied);
  const chipFilters = activeFilterCount(filter);
  const phone = useMediaQuery("(width < 40rem)");
  const [remindersOpen, setRemindersOpen] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);

  const dir = useSiteDirectory();
  // Wpisy bez budowy mówią słowami bieżącej branży.
  const defPack = useTradePack();
  const dirById = useMemo(() => new Map(dir.map((x) => [x.id, x] as const)), [dir]);
  // Link `/praca?budowa=<id>` (z Dziś albo z push): karta otwiera się od razu. Parametr zdejmujemy dopiero,
  // gdy budowa jest znana — katalog mógłby być pusty przy pierwszym renderze.
  useEffect(() => {
    const id = readSiteParam();
    if (id === null || !dirById.has(id)) return;
    takeSiteParam();
    setCard(id);
  }, [dirById, setCard, cardRequest]);
  // „+ Wpis” przy filtrze budowy zaczyna wpis na tej budowie; „Dokończ wpis” zostawia budowę szkicu.
  const newEntry = () => openEntryAt(hasDraft ? null : contextSiteName(filter.site, dir));
  // Budowa z filtrów dla przycisku „Zdjęcie” (P2.1); pusty ciąg (bez budowy) to brak budowy.
  const photoSite = contextSiteName(filter.site, dir) || null;
  // Postęp etapów przy nazwie budowy — tylko budowy z własną listą (ktoś już odhaczał).
  const stagesBySite = useMemo(
    () => new Map(dir.filter((x) => x.stages).map((x) => [x.id, stageProgress(x.stages!)] as const)),
    [dir],
  );
  // Pigułki: budowy z wpisami; archiwalne za „Archiwum”, chyba że wybrana.
  // Budowy z wpisami i zapisane karty bez wpisów (nowa budowa), żeby nowa była od razu na liście.
  const used = useMemo(() => dir.filter((x) => x.count > 0 || x.stored), [dir]);
  const jobs = useJobs();
  const received = useInvoicedBySite();
  const trashCount = useJournalTrash(dayNow).length;
  const invoiceCount = useInvoices().length;
  const unpaid = useMemo(() => unpaidTotal(jobs, received), [jobs, received]);
  const unpaidEur = useMemo(() => unpaidTotal(jobs, received, "EUR"), [jobs, received]);
  // H1.4: wspólna lista do hurtowni ze wszystkich budów w toku.
  const wholesale = useMemo(() => wholesaleGroups(journal, dir), [journal, dir]);
  // H1.3: materiał w aucie — poniżej minimum idzie do listy hurtowni jako „Do auta”.
  const van = useVan();
  const vanBuy = useMemo(
    () => van.items.map((i) => vanStock(i, van.events, journal)).filter((s) => s.toBuy > 0).map((s) => ({ name: s.item.name, qty: s.toBuy, unit: s.item.unit })),
    [van, journal],
  );
  const wholesaleCount = wholesale.length + (vanBuy.length > 0 ? 1 : 0);
  const invoicing = useInvoicing();
  // W2.3: narzędzia dziennika w arkuszu „Narzędzia” — kolejność w grupie jak dawniej w pasku.
  const tools: JournalTool[] = [
    { testId: "start-day-open", group: "Dzień", label: "Zacznij dzień", icon: <Sunrise />, onSelect: () => show("startDay") },
    { testId: "end-day-open", group: "Dzień", label: "Zakończ dzień", icon: <Flag />, onSelect: () => show("endDay") },
    { testId: "photo-day-open", group: "Dzień", label: "Zdjęcia z dnia", icon: <Images />, title: "Zdjęcia z galerii jako wpisy z godziną zrobienia", onSelect: () => show("photoDay") },
    { testId: "mileage-open", group: "Dzień", label: "Kilometrówka", icon: <Car />, onSelect: () => show("mileage") },
    ...(trashCount > 0 ? [{ testId: "journal-trash-open", group: "Dzień" as const, label: `Kosz wpisów (${trashCount})`, icon: <Trash2 />, title: "Usunięte wpisy z ostatnich 30 dni", onSelect: () => show("trash") }] : []),
    { testId: "van-open", group: "Materiał", label: "Auto", icon: <Truck />, badge: vanBuy.length > 0 ? <span className="text-warning-ink">dokupić {vanBuy.length}</span> : undefined, onSelect: () => show("van") },
    ...(wholesaleCount > 0 ? [{ testId: "wholesale-open", group: "Materiał" as const, label: `Do hurtowni (${wholesaleCount})`, icon: <PackageCheck />, onSelect: () => show("wholesale") }] : []),
    { testId: "jobs-open", group: "Pieniądze", label: jobs.size > 0 ? `Zlecenia (${jobs.size})` : "Zlecenia", icon: <Wrench />, badge: unpaid + unpaidEur > 0 ? <span className="font-mono tabular-nums text-primary-ink">{formatBoth(unpaid, unpaidEur)}</span> : undefined, onSelect: () => show("jobs") },
    ...(invoiceCount > 0 ? [{ testId: "invoices-open", group: "Pieniądze" as const, label: `Faktury (${invoiceCount})`, icon: <Receipt />, onSelect: () => show("invoices") }] : []),
    ...(invoicing || invoiceCount > 0 ? [{ testId: "accountant-open", group: "Pieniądze" as const, label: "Dla księgowej", icon: <FileArchive />, onSelect: () => show("accountant") }] : []),
  ];
  const archivedCount = used.filter((x) => x.archived !== undefined).length;
  const sites = used.filter((x) => x.archived === undefined || showArchived || x.id === filter.site);
  const hasUnsited = useMemo(() => used.length > 0 && journal.some((e) => !entrySiteId(e)), [used, journal]);
  const topics = useMemo(() => {
    const used = new Set(journal.map((e) => e.topic));
    return TOPICS.filter((t) => used.has(t.id));
  }, [journal]);

  // Filtr szuka w całym dzienniku — inaczej wpis sprzed dwóch miesięcy „nie istnieje”.
  const view = useMemo(() => {
    const matches = filterJournal(journal, applied, topicTitle, roomOf);
    if (filtered) {
      const { shown, older } = splitResults(matches, resultsLimit);
      return { days: groupJournal(shown), matches, shown: shown.length, older };
    }
    // Granica „ostatnich 30 dni” przesuwa się o północy (audyt UI #32).
    const { recent, older } = splitRecent(matches, dayNow, olderShown);
    return { days: groupJournal(recent), matches, shown: recent.length, older };
  }, [journal, applied, filtered, resultsLimit, olderShown, dayNow, roomOf]);

  const showOlder = () => (filtered ? setPortion({ filter: applied, limit: view.shown + OLDER_STEP }) : setOlderShown((n) => n + OLDER_STEP));
  // Kalendarz budowy zna wszystkie dni, oś tylko pokazaną porcję: dzień spoza niej dokładamy, zanim kalendarz do niego
  // przewinie (faza przechwytywania jest przed `onClick` przycisku dnia).
  const revealCalendarDay = (ev: MouseEvent) => {
    const key = (ev.target as Element).closest<HTMLElement>("[data-calendar-day]")?.dataset.calendarDay;
    if (!key || view.days.some((d) => d.key === key)) return;
    flushSync(() => setPortion({ filter: applied, limit: resultsUpToDay(view.matches, key) }));
  };

  // Podział godzin każdego dnia (H2, `siteHours.ts`): zegar w nagłówku otwiera okno zawsze (1.5 planu
  // Praca 2026-10-24); godziny przy budowach i „a + b h” tylko przy kilku budowach albo wpisanych godzinach.
  // Z całego dziennika, nie z wyników filtra: godziny dnia zależą od wszystkich budów tego dnia.
  const journalByDay = useMemo(() => entriesByDay(journal, dayKeyOf), [journal]);
  const hoursByDay = useMemo(() => {
    const out = new Map<string, { split: DayHours; detailed: boolean }>();
    for (const d of view.days) {
      const work = workOn(shifts, d.key)?.minutes ?? 0;
      const split = dayHours(journalByDay.get(d.key) ?? [], studySites, work, d.key, dayKeyOf);
      out.set(d.key, { split, detailed: split.sites.length > 1 || split.sites.some((s) => s.set) });
    }
    return out;
  }, [view.days, shifts, journalByDay, studySites]);
  // P5.3: separatory tygodni na osi — suma godzin budów z dni tygodnia widocznych na osi.
  const weeks = useMemo(() => weekSeparators(view.days.map((d) => d.key), (k) => hoursByDay.get(k)?.split.sites.reduce((t, x) => t + (x.minutes ?? 0), 0) ?? 0), [view.days, hoursByDay]);

  const week = useMemo(() => {
    const since = dayNow - 7 * DAY_MS;
    const recent = journal.filter((e) => e.at >= since);
    return { all: recent.length, problems: recent.filter((e) => e.kind === "problem").length };
  }, [journal, dayNow]);
  const open = useMemo(() => openProblems(journal), [journal]);
  const reminders = useMemo(() => studyReminders(journal, dayNow, studySites, jobs), [journal, studySites, jobs, dayNow]);

  return (
    <>
    <div className="space-y-6" data-testid="study-journal">
      {/* Szeroki ekran (xl): wpisy w kolumnie do 48 rem, obok przyklejony panel filtrów — przewijanie
          dziennika nie zabiera wyszukiwarki ani „Otwarte” (plan UI 2.4). Węższe: jedna kolumna jak dotąd. */}
      <section aria-label="Wpisy" className="xl:grid xl:grid-cols-[minmax(0,48rem)_20rem] xl:grid-rows-[auto_auto_1fr] xl:justify-between xl:gap-x-10">
        {/* Podsumowanie tygodnia w osobnym wierszu na całą szerokość: obok trzech przycisków łamało się w trzy linijki. */}
        <header className="mb-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 xl:col-start-1 xl:row-start-1">
          <h3 className="min-w-0 font-display text-lg leading-tight">Dziennik</h3>
          <p className="ui-meta order-last basis-full font-mono" data-testid="journal-week">
            7 dni: {entriesPl(week.all)}, {problemsPl(week.problems)}
          </p>
          <div className="flex shrink-0 gap-2">
            {journal.length > 0 && (
              <Button variant="outline" onClick={() => openReport()} className="max-sm:w-9 max-sm:px-0 coarse:h-11 max-sm:coarse:w-11" title="Raport dnia albo okresu dla budowy">
                <FileText className="size-4 sm:mr-1" aria-hidden /><span className="max-sm:sr-only">Raport</span>
              </Button>
            )}
            {journal.length > 0 && (
              <Button variant="outline" onClick={() => show("tools")} className="max-sm:w-9 max-sm:px-0 coarse:h-11 max-sm:coarse:w-11" data-testid="journal-tools-open" title="Zlecenia, auto, dzień na budowie, kilometrówka, księgowa">
                <LayoutGrid className="size-4 sm:mr-1" aria-hidden /><span className="max-sm:sr-only">Narzędzia</span>
              </Button>
            )}
            {/* C3: pusty dziennik ma ten przycisk w pustym stanie — drugi „+” obok byłby powtórzeniem. */}
            {journal.length > 0 && (
              <Button onClick={newEntry} className="coarse:h-11">
                <Plus className="mr-1 size-4" aria-hidden />{hasDraft ? "Dokończ wpis" : "Wpis"}
              </Button>
            )}
          </div>
        </header>

        {/* Telefon: karta jest na zakładce Budowa (Faza 3 planu wyglądu). Warunek w JS, nie CSS: obie zakładki są zamontowane. */}
        {!phone && <EntryCheckCard onNewEntry={openEntryAt} />}

        {/* Telefon: od dwóch przypomnień jeden wiersz, inaczej pierwszy wpis zaczynał się pod ekranem (audyt E15). */}
        {phone && reminders.length > 1 && (
          <Button type="button" variant="outline" onClick={() => setRemindersOpen((o) => !o)} aria-expanded={remindersOpen} className="mb-3 w-full justify-start gap-2 border-warning/60 bg-warning/10 coarse:h-11" data-testid="journal-reminders-toggle">
            <TriangleAlert className="size-4 text-warning-ink" aria-hidden />{reminders.length} {pluralPl(reminders.length, ["przypomnienie", "przypomnienia", "przypomnień"])}
            <ChevronDown className={cn("ml-auto size-4 text-muted-foreground transition-transform motion-reduce:transition-none", !remindersOpen && "-rotate-90")} aria-hidden />
          </Button>
        )}
        {reminders.length > 0 && (!phone || reminders.length === 1 || remindersOpen) && (
          <ul aria-label="Przypomnienia" className="mb-4 space-y-2 xl:col-start-1" data-testid="journal-reminders">
            {reminders.map((r) => (
              <ReminderRow
                key={r.kind === "stale-problems" ? "stale" : `${r.kind}-${r.siteId}`}
                reminder={r}
                onShowProblems={() => patch({ kind: "open" })}
                onAddTest={openTestEntry}
                onOpenCard={setCard}
                coverPhotos={r.kind === "pre-cover-test" ? coverPhotoCount(journal, r.siteId) : 0}
              />
            ))}
          </ul>
        )}

        {journal.length === 0 ? (
          <StatusPanel
            size="inline"
            icon={null}
            art={<EmptySketch paths={JOURNAL_GLYPH} size="inline" />}
            title="Brak wpisów"
            description="Zapisz, co robisz na budowie — dziennik połączy to z tematami, które przerabiasz."
            actions={<div className="flex flex-wrap justify-center gap-2"><Button size="sm" className="coarse:h-11" onClick={newEntry}><Plus className="size-4" aria-hidden />{hasDraft ? "Dokończ wpis" : "Dodaj wpis"}</Button><Button size="sm" variant="outline" className="coarse:h-11" onClick={() => show("newSite")}>Nowa budowa</Button>{/* Auto i kilometrówka nie zależą od wpisów dziennika — nie znikają przy pustym dzienniku. */}<Button size="sm" variant="outline" className="coarse:h-11" onClick={() => show("van")} data-testid="van-open-empty">Auto</Button><Button size="sm" variant="outline" className="coarse:h-11" onClick={() => show("mileage")} data-testid="mileage-open-empty">Kilometrówka</Button>{trashCount > 0 && <Button size="sm" variant="outline" className="coarse:h-11" onClick={() => show("trash")} data-testid="journal-trash-open-empty">Kosz wpisów ({trashCount})</Button>}</div>}
            className="xl:col-start-1"
          />
        ) : (
          <>
            <OnceHint id="journal-hold-hint" label="Wpisy" title="Wpis ma więcej opcji." testId="journal-hold-hint" className="mb-4 xl:col-start-1">
              {IS_TOUCH ? "Przytrzymaj wpis" : "Kliknij wpis prawym przyciskiem"}, żeby go skopiować, oznaczyć problem jako rozwiązany albo usunąć.
            </OnceHint>
            <div className="mb-3 space-y-2 sm:mb-4 xl:col-start-2 xl:row-span-3 xl:row-start-1 xl:mb-0 xl:sticky xl:top-24 xl:self-start xl:rounded-card xl:border xl:border-border/60 xl:bg-card xl:p-4 xl:shadow-elevation-1" role="search" aria-label="Filtry dziennika">
              <h4 className="hidden xl:block section-caps">Filtry</h4>
              {/* Telefon (Faza 3 planu wyglądu): wyszukiwarka i „Filtry (n)” w jednym rzędzie; chipy rozwijają się pod nimi. */}
              <div className="flex items-center gap-2">
              <label className="relative block min-w-0 flex-1">
                <span className="sr-only">Szukaj w dzienniku</span>
                <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
                <input
                  type="search"
                  value={filter.query}
                  onChange={(ev) => patch({ query: ev.target.value })}
                  placeholder={`Szukaj: ${defPack.examples.journalSearch}`}
                  enterKeyHint="search"
                  className="h-9 w-full rounded-control border border-input bg-background pl-8 pr-3 text-base focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring coarse:h-11 md:text-sm"
                />
              </label>
              <Button type="button" variant="outline" aria-expanded={filtersOpen} aria-controls="journal-filter-chips" onClick={() => setFiltersOpen((o) => !o)}
                className="shrink-0 gap-1.5 sm:hidden coarse:h-11">
                <SlidersHorizontal className="size-4" aria-hidden />Filtry{chipFilters > 0 && <span className="font-mono tabular-nums">({chipFilters})</span>}
              </Button>
              </div>
              <div id="journal-filter-chips" className={cn("space-y-2", !filtersOpen && "max-sm:hidden")}>
              <div className="-mx-1 flex gap-1.5 overflow-x-auto scroll-fade-x px-1 pb-0.5 scrollbar-none xl:flex-wrap xl:overflow-visible" role="group" aria-label="Rodzaj wpisu">
                {KIND_CHIPS.map((c) => {
                  const on = filter.kind === c.value;
                  // Jedno sterowanie „Otwarte” z licznikiem zamiast dawnej pigułki nad listą (3.7).
                  const label = c.value === "open" && open > 0 ? `Otwarte (${open})` : c.label;
                  return (
                    <button
                      key={c.label}
                      type="button"
                      aria-pressed={on}
                      onClick={() => patch({ kind: c.value })}
                      className={cn(
                        "pressable shrink-0 rounded-full border px-3 py-1 text-xs coarse:min-h-11 coarse:px-4 coarse:text-sm",
                        on ? "border-primary bg-primary/10 font-medium text-primary-ink" : "border-border text-muted-foreground hover:text-foreground",
                      )}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
              {/* Filtr budów; narzędzia dziennika są w arkuszu „Narzędzia” w nagłówku (W2.3). */}
              {(
                <div className="-mx-1 flex gap-1.5 overflow-x-auto scroll-fade-x px-1 pb-0.5 scrollbar-none xl:flex-wrap xl:overflow-visible">
                  <div className="flex shrink-0 gap-1.5 xl:shrink xl:flex-wrap" role="group" aria-label="Budowa">
                    {[null, ...sites, ...(hasUnsited ? [""] : [])].map((x) => {
                      const id = typeof x === "object" && x !== null ? x.id : x;
                      const s = typeof x === "object" && x !== null ? x.name : x;
                      const on = filter.site === id;
                      return (
                        <button
                          key={id ?? "all"}
                          type="button"
                          aria-pressed={on}
                          onClick={() => patch({ site: id, stage: null, room: null })}
                          className={cn(
                            "pressable inline-flex max-w-56 shrink-0 items-center gap-1 rounded-full border px-3 py-1 text-xs coarse:min-h-11 coarse:px-4 coarse:text-sm",
                            on ? "border-primary bg-primary/10 font-medium text-primary-ink" : "border-border text-muted-foreground hover:text-foreground",
                          )}
                        >
                          {s && (id && jobs.has(id) ? <Wrench className="size-3.5 shrink-0" aria-label="Zlecenie własne" /> : <MapPin className="size-3.5 shrink-0" aria-hidden />)}
                          <span className="truncate">{s === null ? "Wszystkie budowy" : s || "Bez budowy"}</span>
                        </button>
                      );
                    })}
                    {archivedCount > 0 && (
                      <button
                        type="button"
                        aria-pressed={showArchived}
                        onClick={() => setShowArchived((v) => !v)}
                        className={cn(
                          "pressable inline-flex shrink-0 items-center gap-1 rounded-full border border-dashed px-3 py-1 text-xs coarse:min-h-11 coarse:px-4 coarse:text-sm",
                          showArchived ? "border-primary text-primary-ink" : "border-border text-muted-foreground hover:text-foreground",
                        )}
                      >
                        <Archive className="size-3.5 shrink-0" aria-hidden />Archiwum ({archivedCount})
                      </button>
                    )}
                    <Button
                      type="button"
                      onClick={() => dlg.openNewSite(false)}
                      variant="chip-add" size="chip" className="shrink-0 text-primary-ink"
                    >
                      + Nowa budowa
                    </Button>
                  </div>
                </div>
              )}
              {/* P4.1: etap, pomieszczenie i „ze zdjęciami” — przy wybranej budowie. */}
              {filter.site && dirById.has(filter.site) && (
                <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filtry budowy" data-testid="journal-site-filters">
                  <Select aria-label="Etap" value={filter.stage ?? ""} onChange={(ev) => patch({ stage: ev.target.value || null })} size="sm" className="w-full truncate sm:w-auto sm:max-w-56">
                    <option value="">Wszystkie etapy</option>
                    {siteStages(dirById.get(filter.site)!).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                  </Select>
                  {filterPoints.rooms.length > 0 && (
                    <Select aria-label="Pomieszczenie" value={filter.room ?? ""} onChange={(ev) => patch({ room: ev.target.value || null })} size="sm" className="w-full truncate sm:w-auto sm:max-w-56">
                      <option value="">Wszystkie pomieszczenia</option>
                      {filterPoints.rooms.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                    </Select>
                  )}
                  <Button type="button" variant="chip" size="chip" aria-pressed={filter.photos} onClick={() => patch({ photos: !filter.photos })}
                    className={cn("shrink-0", filter.photos ? "font-medium text-primary-ink" : "text-muted-foreground")}>
                    <Images className="size-3.5 shrink-0" aria-hidden />Ze zdjęciami
                  </Button>
                </div>
              )}
              {topics.length > 0 && (
                <Select
                  aria-label="Temat"
                  value={filter.topic ?? ""}
                  onChange={(ev) => patch({ topic: ev.target.value || null })}
                  size="sm" className="w-full truncate sm:w-auto sm:max-w-56"
                >
                  <option value="">Wszystkie tematy</option>
                  {topics.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
                </Select>
              )}
              </div>
              {filtered && (
                <p className="ui-hint flex items-center justify-between gap-2" aria-live="polite" data-testid="journal-results">
                  <span className="font-mono tabular-nums">Pasuje: {entriesPl(view.matches.length)}</span>
                  {filter.site && (
                    <button type="button" onClick={() => setCard(filter.site)} className="ml-auto inline-flex items-center gap-1 rounded px-1.5 py-0.5 hover:bg-muted hover:text-foreground coarse:min-h-11">
                      <MapPin className="size-3.5" aria-hidden />Karta budowy
                    </button>
                  )}
                  <button type="button" onClick={() => setFilter(NO_FILTER)} className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 hover:bg-muted hover:text-foreground coarse:min-h-11">
                    <X className="size-3.5" aria-hidden />Wyczyść filtry
                  </button>
                </p>
              )}
            </div>

            {view.days.length === 0 ? (
              <StatusPanel
                size="inline"
                tone={filtered ? "no-results" : "empty"}
                title={filtered ? "Nic nie pasuje. Zmień słowa albo wyczyść filtry." : `Brak wpisów z ostatnich ${RECENT_DAYS} dni.`}
                className="xl:col-start-1"
              />
            ) : (
              <div className="space-y-5 xl:col-start-1" data-testid="journal-list">
                {/* P4.3: kalendarz budowy przy wybranej budowie — dni z wpisami przewijają oś. */}
                {filter.site && dirById.has(filter.site) && (
                  <div onClickCapture={revealCalendarDay}><SiteCalendar key={filter.site} entries={view.matches} /></div>
                )}
                {view.days.map((d) => {
                  const sep = weeks.get(d.key);
                  return (
                  <Fragment key={d.key}>
                  {sep && (
                    // P5.3: separator tygodnia z sumą godzin na budowach.
                    <div role="separator" aria-label={`${sep.label}${sep.minutes > 0 ? `, ${formatHoursShort(sep.minutes)} h na budowach` : ""}`} data-journal-week={sep.start}
                      className="flex items-center gap-2 pt-1 section-caps">
                      <span className="h-px flex-1 bg-border" aria-hidden />
                      <span className="shrink-0 tabular-nums">{sep.label}{sep.minutes > 0 && ` · ${formatHoursShort(sep.minutes)} h`}</span>
                      <span className="h-px flex-1 bg-border" aria-hidden />
                    </div>
                  )}
                  <section key={d.key} aria-label={d.label} data-journal-day={d.key} className="[content-visibility:auto] [contain-intrinsic-block-size:auto_240px]">
                    <h4 className="scroll-enter sticky top-(--app-header-h,0px) z-raised -mx-1 mb-2 flex items-baseline justify-between gap-2 border-b border-border/60 bg-background/95 px-1 py-1.5 text-xs font-medium text-muted-foreground transition-[top] duration-slow ease-out motion-reduce:transition-none [html.header-hidden_&]:top-0">
                      <span className="min-w-0 truncate">{d.label}</span>
                      <span className="flex shrink-0 items-baseline gap-2">
                        {hoursByDay.has(d.key) && (() => {
                          const { split: h, detailed } = hoursByDay.get(d.key)!;
                          const unsplit = h.work > 0 && h.sites.some((s) => s.minutes === null);
                          const sum = h.sites.reduce((t, s) => t + (s.minutes ?? 0), 0);
                          // Jak grupy budów pod nagłówkiem (od najnowszej); budowa z samymi godzinami — na końcu.
                          const order = (id: string) => { const i = d.sites.findIndex((g) => g.siteId === id); return i < 0 ? d.sites.length : i; };
                          const shown = unsplit
                            ? "podziel godziny"
                            : detailed
                              ? ([...h.sites].filter((s) => s.minutes).sort((x, y) => order(x.siteId) - order(y.siteId)).map((s) => formatHoursShort(s.minutes ?? 0)).join(" + ") || "0") + " h"
                              : sum > 0 ? `${formatHoursShort(sum)} h` : "";
                          return (
                            <button
                              type="button"
                              onClick={() => setHoursDay({ key: d.key, label: d.label })}
                              className={cn(
                                "-my-1 inline-flex items-center justify-center gap-1 rounded px-1 py-1 font-mono normal-case tracking-normal tabular-nums hover:bg-muted coarse:min-h-11 coarse:min-w-11",
                                unsplit ? "text-warning-ink" : "text-muted-foreground",
                              )}
                              // Datę daje nagłówek dnia; nazwa niesie widoczną wartość (WCAG 2.5.3) — wcześniej czytnik nie słyszał godzin.
                              aria-label={unsplit ? "Podziel godziny między budowy" : shown ? `Godziny na budowach: ${shown}` : "Godziny na budowach"}
                              data-day-hours={d.key}
                            >
                              <Clock className="size-3.5" aria-hidden />
                              {shown}
                            </button>
                          );
                        })()}
                        <span className="font-mono normal-case tracking-normal tabular-nums">{entriesPl(d.count)}</span>
                      </span>
                    </h4>
                    <div className="space-y-3">
                      {d.sites.map((g) => (
                        <div key={g.siteId}>
                          {g.siteId ? (
                            <div className="mb-1 flex min-w-0 items-center gap-2">
                              <button
                                type="button"
                                onClick={() => setCard(g.siteId)}
                                aria-label={`${g.site}: karta budowy`}
                                className="-mx-1 flex min-w-0 max-w-full items-center gap-1 rounded px-1 py-0.5 text-xs font-medium text-foreground/80 hover:bg-muted hover:text-foreground coarse:min-h-11"
                                data-journal-site={g.site}
                              >
                                <MapPin className="size-3.5 shrink-0 text-primary-ink" aria-hidden />
                                <span className="truncate">{g.site}</span>
                                <ChevronRight className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                              </button>
                              {(() => {
                                const hd = hoursByDay.get(d.key);
                                const m = hd?.detailed ? hd.split.sites.find((s) => s.siteId === g.siteId)?.minutes : undefined;
                                return typeof m === "number" && m > 0 && (
                                  <span className="shrink-0 font-mono text-2xs tabular-nums text-muted-foreground" data-site-hours title="Godziny na tej budowie">
                                    {formatHoursShort(m)} h
                                  </span>
                                );
                              })()}
                              {/* Postęp etapów obok, nie w przycisku — nazwa budowy zostaje czysta. */}
                              {stagesBySite.has(g.siteId) && (
                                <span className="shrink-0 font-mono text-2xs tabular-nums text-muted-foreground" data-site-progress title="Etapy budowy">
                                  etapy {stagesBySite.get(g.siteId)!.done}/{stagesBySite.get(g.siteId)!.total}
                                </span>
                              )}
                            </div>
                          ) : d.sites.length > 1 && (
                            <p className="mb-1.5 flex items-center gap-1 text-xs font-medium text-foreground/80" data-journal-site="">
                              <MapPin className="size-3.5 shrink-0 text-primary-ink" aria-hidden />
                              <span className="truncate">Bez budowy</span>
                            </p>
                          )}
                          <ul>
                            {g.entries.map((e) => <JournalItem key={e.id} entry={e} total={(e.topic && pointsByTopic.get(e.topic)) || 0} stage={e.stage ? stageName(dirById.get(g.siteId), e.stage) : null} trade={dirById.has(g.siteId) ? tradeOf(dirById.get(g.siteId)) : defPack.id} onPractice={practice} onTopic={showTopic} onZoom={zoomPhoto} />)}
                          </ul>
                        </div>
                      ))}
                    </div>
                  </section>
                  </Fragment>
                  );
                })}
              </div>
            )}

            {view.older > 0 && (
              <Button variant="outline" className="mt-4 w-full coarse:h-11 xl:col-start-1 xl:self-start" onClick={showOlder}>
                Pokaż starsze ({entriesPl(view.older)})
              </Button>
            )}
          </>
        )}
      </section>
      <JournalEntrySheet onPractice={onPractice} />
      <NewSiteDialog key={dlg.newSiteJob ? "job" : "site"} open={is.newSite} onOpenChange={toggler("newSite")} dir={dir} initialJob={dlg.newSiteJob} onCreated={(id) => setCard(id)} onPackage={dlg.setSitePackage} />
      <SitePackageImportDialog pkg={dlg.sitePackage} onClose={() => dlg.setSitePackage(null)} onDone={(id) => { dlg.setSitePackage(null); setCard(id); }} />
      {is.invoices && (
        <Suspense fallback={null}>
          <InvoicesDialog open onOpenChange={toggler("invoices")} dir={dir} />
        </Suspense>
      )}
      {is.accountant && (
        <Suspense fallback={null}>
          <AccountantExportDialog open onOpenChange={toggler("accountant")} dir={dir} />
        </Suspense>
      )}
      {is.mileage && (
        <Suspense fallback={null}>
          <MileageDialog open onOpenChange={toggler("mileage")} dir={dir} />
        </Suspense>
      )}
      {is.trash && (
        <Suspense fallback={null}>
          <JournalTrashDialog open onOpenChange={toggler("trash")} dir={dir} now={dayNow} />
        </Suspense>
      )}
      <WholesaleOrderDialog open={is.wholesale} onOpenChange={toggler("wholesale")} groups={wholesale} van={vanBuy} dir={dir} />
      <JournalToolsSheet open={is.tools} onOpenChange={toggler("tools")} tools={tools} />
      {is.van && (
        <Suspense fallback={null}>
          <VanDialog open onOpenChange={toggler("van")} journal={journal} />
        </Suspense>
      )}
      <PhotoDayDialog open={is.photoDay} onOpenChange={toggler("photoDay")} />
      <JobsDialog open={is.jobs} onOpenChange={toggler("jobs")} jobs={jobs} dir={dir}
        onOpen={(id) => { toggler("jobs")(false); setCard(id); }}
        onNew={() => { toggler("jobs")(false); dlg.openNewSite(true); }} />
      <JournalReportDialog open={dlg.report.open} onOpenChange={dlg.setReportOpen} journal={journal} sites={dir} initialSite={dlg.report.site ?? filter.site} initialRequest={dlg.report.request} />
      <StartDaySheet open={is.startDay} onOpenChange={toggler("startDay")} sites={dir} onOpenCard={setCard} onNewSite={() => show("newSite")} />
      <EndDaySheet
        open={is.endDay}
        onOpenChange={toggler("endDay")}
        journal={journal}
        wholesaleCount={wholesaleCount}
        onHours={(key) => setHoursDay({ key, label: "" })}
        onReport={() => openReport(null, { range: "day", allSites: true })}
        onOrder={() => show("wholesale")}
      />
      <DayHoursDialog day={dlg.hoursDay?.key ?? null} label={dlg.hoursDay?.label ?? ""} onOpenChange={(o) => { if (!o) setHoursDay(null); }} />
      <SiteCardHost
        ref={cardRef}
        onClosed={() => onLeaveCard?.(true)}
        onShowEntries={(id) => { onLeaveCard?.(false); setCard(null); setFilter({ ...NO_FILTER, site: id }); }}
        onReport={(id) => { onLeaveCard?.(false); setCard(null); openReport(id); }}
        onNewEntry={(id) => { onLeaveCard?.(false); setCard(null); openEntryAt(contextSiteName(id, dir)); }}
      />
      <PhotoGalleryDialog zoom={zoom} onIndex={(index) => setZoom((z) => (z ? { ...z, index } : z))} onClose={() => setZoom(null)} />
    </div>
    {/* Obok, nie w środku: treść zakładki wjeżdża z boku (`watchTabSlide`), a przycisk przyklejony do ekranu ma stać. */}
    <JournalPhotoButton siteName={photoSite} onNoSite={() => openJournalSheet()} />
    </>
  );
}

/** Arkusz nowego wpisu z budową i tematem próby — dla przypomnienia „montaż bez protokołu próby”. */
function openTestEntry(siteName: string) {
  setSite(siteName);
  // Szkic z innej budowy zostaje bez tematu próby — arkusz proponuje go dokończyć albo przenieść.
  if (!draftElsewhere(siteName)) patchJournalDraft({ topic: "proba-wody" });
  openJournalSheet();
}
