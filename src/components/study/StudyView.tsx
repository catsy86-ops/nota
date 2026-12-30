import { Button } from "@/components/ui/button";
import { WeatherFill } from "./WeatherFill";
import { cardVariant } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Stat } from "@/components/ui/stat";
import { cn } from "@/lib/utils";
import { MODULES, TOPICS } from "@/lib/study/content";
import { STUDY_TOPIC_PARAM } from "@/lib/study/questionSearch";
import { columnOf, dueToday, useStudy } from "@/lib/study/store";
import { pluralPl } from "@/lib/plural";
import { ChartColumn, CircleQuestionMark, RotateCcw, Wrench } from "lucide-react";
import { PageActions } from "@/components/PageActions";
import { IconButton } from "@/components/ui/icon-button";
import { openGuide } from "@/lib/guides";
import { WorkGuide } from "@/components/guide/WorkGuide";
import { HeightsButton } from "./HeightsSheet";
import { CalculatorsButton } from "./CalculatorsButton";
import { STUDY_DUE_PARAM } from "@/components/review/TodayStudyCard";
import { setJournalDraftTopic } from "@/lib/study/draft";
import { useStudyReady } from "@/lib/study/data";
import { CardSkeleton, ViewSkeleton } from "@/components/ViewSkeleton";
import { closeJournalSheet, JOURNAL_ENTRY_PARAM, JOURNAL_VOICE_PARAM, JOURNAL_PHOTO_PARAM, CARD_SECTION_PARAM, openJournalSheet, requestVoiceOnOpen, useJournalSheet } from "@/lib/study/entrySheet";
import { requestCardSection, isCardSection } from "@/lib/study/cardSection";
import { findSiteByName } from "@/lib/study/sites";
import { getStudy, siteDirectoryOf } from "@/lib/study/studyProjection";
import { JOURNAL_REPORT_PARAM, parseReportParam, requestJournalReport, useJournalReportRequest } from "@/lib/study/reportLink";
import { readSiteParam, siteCardUrl } from "@/lib/study/siteLink";
import { SiteHome } from "./SiteHome";
import { CUSTOM_PREFILL_EVENT, type CustomPrefill } from "@/lib/study/customPrefill";
import { CustomQuestionsDialog } from "./CustomQuestionsDialog";
import { Activity, lazy, Suspense, useEffect, useRef, useState } from "react";
import { trackUse } from "@/lib/study/usage";
import { measureSpan, startPerfProbe } from "@/lib/perf";
import { prefetchPdfWhenIdle } from "@/lib/study/pdfOffline";
import { flushSync } from "react-dom";
import { cameFromOtherSite, isInstalledApp } from "@/lib/startView";
import { useLocation, useNavigate } from "react-router-dom";
import { ViewErrorBoundary } from "@/components/ViewErrorBoundary";
import { hiddenViewsStore, useHiddenViews, isViewShown } from "@/lib/hiddenViews";
import { loadPlansView, preloadView } from "@/lib/viewPreload";
import { PLAN_PARAM } from "@/lib/plans/planParam";
import { useDayClock } from "@/lib/dayClock";
import { MOBILE_QUERY } from "@/hooks/use-mobile";
import { ReportNudgeCard } from "./ReportNudgeCard";
import { CLIENT_PARAM, CLIENTS_TAB_VALUE, LEARN_TABS, PLANS_TAB_VALUE, readStudyTab, STUDY_TAB_PARAM, studyTabGroup, learnShownNow, useLearnShown, writeStudyTab } from "@/lib/study/tab";
import { learnShownStore } from "@/lib/study/learnShown";
import { onPlanHandoff } from "@/lib/plans/planHandoff";
import type { QuizScope } from "./QuizPanel";
import { useLatch } from "@/hooks/useLatch";
import { StudyJournal } from "./StudyJournal";
import { toggleTrade, tradePrefsStore } from "@/lib/study/tradePrefs";
import { BASE_TRADE } from "@/lib/study/trades/registry";
import { useCurrentSite } from "@/lib/study/currentSite";
import { TradeContext, useTrade } from "./tradeContext";
import { TradeSwitch } from "./TradeSwitch";
import { EditDraftNotice } from "./EditDraftNotice";
import { CompanyDialog } from "./CompanyDialog";
import { PressureRunWatcher } from "./PressureRunWatcher";
import { RunningTestCards } from "./RunningTestCards";
import { photoEntryToast, photoSaveFailed, photoUnreadable } from "./useJournalPhotoEdits";
import { enqueuePhoto, resumePhotoQueue, setPhotoQueueReporter } from "@/lib/study/photoQueue";
import { toast } from "sonner";

/**
 * Pasek opanowania (nowy plan 3.5): jeden odcinek na moduł zamiast 18 kwadracików.
 * Ciemna część to „Umiem”, jasna „W trakcie”. Tematy są na Tablicy, tu tylko postęp i pieczątka.
 */
/** Telefon: mniejszy tekst i ciaśniej, żeby pięć zakładek mieściło się na szerokości ekranu (U2.2). */
const TAB = "shrink-0 flex-1 max-sm:px-1.5 max-sm:text-xs sm:flex-none coarse:min-h-11";

function MasteryStrip() {
  const study = useStudy();
  const done = TOPICS.filter((t) => columnOf(study, t.id) === "done").length;
  const doing = TOPICS.filter((t) => columnOf(study, t.id) === "doing").length;
  return (
    <div className="max-w-xl space-y-3">
      <Stat label="Opanowane tematy" size="lg" tone="primary" value={<span data-testid="mastery-count">{done}</span>}
        suffix={`z ${TOPICS.length}`} hint={doing > 0 ? `${doing} w trakcie` : undefined} />
      <div className="space-y-2" role="group" aria-label={`Opanowane tematy: ${done} z ${TOPICS.length}`}>
        {MODULES.map((m) => {
          const topics = TOPICS.filter((t) => t.module === m.id);
          if (topics.length === 0) return null;
          const modDone = topics.filter((t) => columnOf(study, t.id) === "done").length;
          const modDoing = topics.filter((t) => columnOf(study, t.id) === "doing").length;
          return (
            <div key={m.id} className="flex items-center gap-3" data-mastery-module={m.id}>
              <span className="w-32 shrink-0 truncate text-sm sm:w-40">{m.label}</span>
              <div
                role="img"
                aria-label={`${m.label}: ${modDone} z ${topics.length} w „Umiem”${modDoing > 0 ? `, ${modDoing} w trakcie` : ""}`}
                className="flex h-2.5 min-w-0 flex-1 overflow-hidden rounded-full bg-muted"
              >
                <span className="h-full bg-primary" style={{ width: `${(modDone / topics.length) * 100}%` }} />
                <span className="h-full bg-primary/35" style={{ width: `${(modDoing / topics.length) * 100}%` }} />
              </div>
              <span className="flex shrink-0 items-center gap-1.5">
                {modDone === topics.length && (
                  // Pieczątka: moduł cały w „Umiem” — krzywo, jak stempel w zeszycie.
                  <span data-mastery-stamp className="-rotate-3 rounded-sm border-2 border-success-ink px-1.5 text-2xs font-semibold uppercase leading-4 tracking-widest text-success-ink">Umiem</span>
                )}
                <span className="w-12 text-right font-mono text-sm tabular-nums">{modDone}/{topics.length}</span>
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** „Na dziś: N” pod paskiem opanowania — skrót do rundy powtórek z każdej zakładki. */
function DueTodayChip({ onClick }: { onClick: () => void }) {
  const study = useStudy();
  // Po północy liczba „na dziś” ma się przeliczyć sama, bez przeładowania.
  useDayClock();
  const n = dueToday(study).length;
  if (n === 0) return null;
  return (
    <Button
      type="button"
      onClick={onClick}
      data-testid="due-chip"
      variant="pill" size="chip-md" className="bg-primary/10 font-medium"
    >
      <RotateCcw className="size-4" aria-hidden />
      <span className="tabular-nums">Na dziś: {n}</span>
      <span className="font-normal text-muted-foreground">{pluralPl(n, ["powtórka", "powtórki", "powtórek"])}</span>
    </Button>
  );
}

/** Szkielet na czas wczytywania Yjs: dwie karty o wysokości prawdziwych, bez migotania przy pierwszym renderze. */
function StudySkeleton() {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Wczytywanie Pracy" data-testid="study-skeleton">
      <CardSkeleton />
      <CardSkeleton />
    </div>
  );
}

// Plany (Analizator planów) poza precache (D2) — zakładka ładuje je dopiero przy wejściu.
const PlansView = lazy(loadPlansView);
// Nauka (plan Pracy 2026-12-08, P1.2, decyzja właściciela): Quiz, Tablica, Lista i Statystyki leniwie i poza precache —
// pobierają się przy pierwszym wejściu do Nauki (potem leżą w `static-assets`, więc działają też offline).
const QuizPanel = lazy(() => import("./QuizPanel").then((m) => ({ default: m.QuizPanel })));
const StudyBoard = lazy(() => import("./StudyBoard").then((m) => ({ default: m.StudyBoard })));
const StudyChecklist = lazy(() => import("./StudyChecklist").then((m) => ({ default: m.StudyChecklist })));
const StudyStatsDialog = lazy(() => import("./StudyStats").then((m) => ({ default: m.StudyStatsDialog })));
// Kartoteka klientów (plan wycen i klientów, 1.4) — leniwie, poza paczką startową.
const ClientsView = lazy(() => import("@/components/clients/ClientsView"));

const TOOL_PILL = "pressable inline-flex items-center gap-2 rounded-full border border-border px-3 py-1.5 text-sm text-muted-foreground hover:bg-muted hover:text-foreground coarse:min-h-11";

/** Rząd narzędzi Pracy (nowy plan 3.5): każdy przycisk ma ikonę i podpis, na wąskim ekranie zawija się. */
function StudyTools({ onStats, className }: { onStats?: () => void; className?: string }) {
  const heights = useTrade() === BASE_TRADE;
  return (
    <div className={cn("flex flex-wrap items-center gap-2", className)}>
      {onStats && (
        <button type="button" onClick={onStats} className={TOOL_PILL}>
          <ChartColumn className="size-4" aria-hidden />Statystyki
        </button>
      )}
      {/* Tabela wysokości podejść jest hydrauliczna. */}
      {heights && <HeightsButton />}
      <CalculatorsButton />
      <button type="button" onClick={() => { trackUse("przewodnik"); openGuide("work"); }} aria-label="Przewodnik po Pracy" className={TOOL_PILL}>
        <CircleQuestionMark className="size-4" aria-hidden />Przewodnik
      </button>
    </div>
  );
}

/** Jeden komunikat z licznikiem kolejki zdjęć (R4.2), aktualizowany w miejscu. */
const PHOTO_QUEUE_TOAST = "photo-queue";

/** Dział „Praca” (dawniej „Nauka”): quiz, tablica tematów, lista do nauki z materiałów G-HEAT, dziennik i Plany. */

/** Czy zakładka jest widoczna: Plany i Nauka da się ukryć (Ustawienia → Układ), reszta zawsze. */
function isTabShown(t: string, shown: { plans: boolean; learn: boolean }): boolean {
  return t === "plans" ? shown.plans : LEARN_TABS.includes(t) ? shown.learn : true;
}
/** To samo wprost z magazynów — `setTab` nie zależy wtedy od renderu (efekty wołają go przy montażu). */
const tabShownNow = (t: string) => isTabShown(t, { plans: isViewShown(hiddenViewsStore.get(), "plans"), learn: learnShownNow() });

export default function StudyView() {
  // Do wczytania dokumentu szkielet o kształcie widoku, a nie pusty ekran — pusta Nauka mignęłaby zerami (§8 D3).
  return useStudyReady() ? <><StudyScreen /><WeatherFill /></> : <StudySkeleton />;
}

function StudyScreen() {
  // Zapamiętana zakładka; bez zapisu telefon zaczyna od Dziennika (`lib/study/tab.ts`).
  const hiddenViews = useHiddenViews();
  const plansShown = isViewShown(hiddenViews, "plans");
  const learnShown = useLearnShown();
  const [storedTab, setTabState] = useState<string>(() => readStudyTab(window.matchMedia?.(MOBILE_QUERY).matches ?? false));
  // Ukryte Plany albo Nauka (Ustawienia → Układ) chowają zakładkę; zapamiętana ukryta zakładka wraca do Quizu albo Budowy.
  const tab = isTabShown(storedTab, { plans: plansShown, learn: learnShown }) ? storedTab : learnShown ? "quiz" : "site";
  const location = useLocation();
  const navigate = useNavigate();
  const setTab = (t: string) => {
    // Ukryta zakładka (quiz z „Ćwicz”, powtórki, statystyk): komunikat zamiast cichego skoku na Budowę i bez
    // nadpisania zapamiętanej zakładki.
    if (!tabShownNow(t)) {
      if (LEARN_TABS.includes(t)) {
        // Materiał Nauki jest o hydraulice: przy wyłączonej branży „Pokaż Naukę” włącza też ją.
        const prefs = tradePrefsStore.get();
        const withPlumbing = prefs.on.includes(BASE_TRADE) ? null : toggleTrade(prefs, BASE_TRADE);
        toast("Nauka jest ukryta", {
          id: "learn-hidden",
          description: withPlumbing ? "Jest o hydraulice, a branża Hydraulik jest wyłączona w Ustawieniach → Praca." : "Włączysz ją w Ustawieniach → Wygląd.",
          action: { label: withPlumbing ? "Włącz obie" : "Pokaż Naukę", onClick: () => { if (withPlumbing) tradePrefsStore.set(withPlumbing); learnShownStore.set(true); setTabState(t); writeStudyTab(t); } },
        });
      }
      return;
    }
    setTabState(t);
    writeStudyTab(t);
  };
  // „Nauka” grupuje Quiz, Tablicę i Listę: powrót do grupy wraca do ostatniej z nich.
  // Ostatnia podzakładka Nauki — stan pochodny aktualizowany w renderze, nie ref czytany w renderze.
  const [lastLearn, setLastLearn] = useState(LEARN_TABS.includes(tab) ? tab : "quiz");
  if (LEARN_TABS.includes(tab) && tab !== lastLearn) setLastLearn(tab);
  const group = studyTabGroup(tab);
  // Nauka i Statystyki montują się dopiero po pierwszym użyciu (P1.2) — ukryta `<Activity>` też by je pobrała.
  const learnUsed = useLatch(group === "learn");
  const onGroup = (g: string) => setTab(g === "learn" ? lastLearn : g);
  const { sites, current, trade } = useCurrentSite();
  // Karta budowy mieszka w Dzienniku: link `?budowa=` otwiera ją po wejściu w zakładkę (jak z „Dziś”), a gdy Dziennik już
  // jest na ekranie, na znak `cardRequest` — sama zmiana adresu niczego w nim nie uruchamia.
  const [cardRequest, setCardRequest] = useState(0);
  const openCard = (siteId: string) => { window.history.replaceState(window.history.state, "", siteCardUrl(siteId)); setTab("journal"); setCardRequest((n) => n + 1); };
  // Karta otwarta z „Budowy” leży w Dzienniku, więc po zamknięciu wraca się na „Budowę”. Wyjście z karty dalej w Dziennik
  // (wpisy, raport, nowy wpis) zostawia Dziennik.
  const cardFromHome = useRef(false);
  const openCardFromHome = (siteId: string) => { openCard(siteId); cardFromHome.current = true; };
  const leaveCard = (closed: boolean) => {
    const back = closed && cardFromHome.current;
    cardFromHome.current = false;
    // Od razu, bo zaraz potem okno oddaje fokus przyciskowi na „Budowie”, a ukrytemu by się nie dało.
    if (back) flushSync(() => setTab("site"));
  };
  // PR1: „Opisz” w dymku po zdjęciu usterki. Kolejka zdjęć zna tylko nazwę budowy, a jej odbiorca ustawia się raz — stąd ref.
  const openFaults = (siteName: string) => {
    const site = findSiteByName(siteDirectoryOf(getStudy()), siteName);
    if (!site) return;
    // Dymek przy zamykaniu oddaje fokus temu, co miało go wcześniej — często zakładce „Budowa”, a jej fokus przełącza
    // widok. Zdjęcie fokusu z przycisku robi to teraz, przed przejściem do karty.
    (document.activeElement as HTMLElement | null)?.blur();
    requestCardSection("dzis");
    openCard(site.id);
  };
  const openFaultsRef = useRef(openFaults);
  useEffect(() => { openFaultsRef.current = openFaults; });
  // Wyjście z Planów zdejmuje otwartą analizę z adresu — inaczej „wstecz” i odświeżenie wracałyby do edytora.
  // Tylko przy przejściu z „plans” na inną zakładkę: link `?analiza=` przy wejściu ma najpierw otworzyć Plany.
  const prevTab = useRef(tab);
  // P0.1: kod PDF i czcionki protokołu w tle, żeby pierwszy PDF działał bez sieci (`lib/study/pdfOffline.ts`).
  useEffect(() => { startPerfProbe(); prefetchPdfWhenIdle(); }, []);
  // R4.2: wyniki kolejki zdjęć jako komunikaty; zdjęcia zostawione przez zamkniętą aplikację dokańczają się tutaj.
  useEffect(() => {
    setPhotoQueueReporter(
      (outcome, item, err, kept) => {
        if (outcome === "error") {
          // Bez pliku w bazie kolejki (brak miejsca, tryb prywatny) „Ponów” wysyła zdjęcie z pamięci jeszcze raz.
          photoSaveFailed(err, kept
            ? { queued: true, run: () => { void resumePhotoQueue({ now: true }); } }
            : { atRisk: true, run: () => { void enqueuePhoto(item.file, item.site, item); } });
        } else if (outcome === "too-big") photoUnreadable(kept);
        else if (item.fault) photoEntryToast(outcome, `Dodano usterkę: ${item.site}`, { label: "Opisz", onClick: () => openFaultsRef.current(item.site) });
        else photoEntryToast(outcome, item.ok ?? `Dodano zdjęcie do budowy „${item.site}”`);
      },
      (n) => {
        if (n > 0) toast.loading(`Zapisuję ${n} ${pluralPl(n, ["zdjęcie", "zdjęcia", "zdjęć"])}…`, { id: PHOTO_QUEUE_TOAST });
        else toast.dismiss(PHOTO_QUEUE_TOAST);
      },
    );
    void resumePhotoQueue();
  }, []);
  useEffect(() => { const done = measureSpan(`zakladka-${tab}`); trackUse(`zakladka-${tab}`); done(); }, [tab]);
  useEffect(() => {
    const left = prevTab.current === "plans" && tab !== "plans";
    prevTab.current = tab;
    const params = new URLSearchParams(location.search);
    if (!left || !params.has(PLAN_PARAM)) return;
    params.delete(PLAN_PARAM);
    const rest = params.toString();
    navigate({ pathname: location.pathname, search: rest ? `?${rest}` : "" }, { replace: true });
  }, [tab, location.pathname, location.search, navigate]);
  // „Do Planów” z karty budowy (P3 planu końcowego): plik odłożony w `planHandoff`, zakładka Plany go odbiera.
  useEffect(() => onPlanHandoff(() => {
    if (!plansShown) return;
    setTabState("plans");
    writeStudyTab("plans");
  }), [plansShown]);
  // Plany z adresu: `?zakladka=plany` (go("plans"), paleta, `g r`), stary `/plany` albo link do analizy `?analiza=`.
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const fromOldPath = location.pathname.replace(/\/+$/, "") === "/plany";
    const wantsPlans = fromOldPath || params.get(STUDY_TAB_PARAM) === PLANS_TAB_VALUE || params.has(PLAN_PARAM);
    if (!wantsPlans || !plansShown) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- żądanie z adresu albo z innego modułu; zmiana zakładki zapisuje wybór (localStorage), więc nie w renderze
    setTabState("plans");
    writeStudyTab("plans");
    if (!fromOldPath && !params.has(STUDY_TAB_PARAM)) return;
    params.delete(STUDY_TAB_PARAM);
    const rest = params.toString();
    navigate({ pathname: "/praca", search: rest ? `?${rest}` : "" }, { replace: true, state: location.state });
  }, [location.pathname, location.search, location.state, plansShown, navigate]);
  // Klient z adresu (`?zakladka=klienci&klient=<id>`, paleta poleceń): zakładka Klienci i otwarta karta; parametry znikają z adresu.
  const [clientRequest, setClientRequest] = useState<string | null>(null);
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    if (params.get(STUDY_TAB_PARAM) !== CLIENTS_TAB_VALUE) return;
    const id = params.get(CLIENT_PARAM);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- żądanie z adresu albo z innego modułu; zmiana zakładki zapisuje wybór (localStorage), więc nie w renderze
    setTabState("clients");
    writeStudyTab("clients");
    if (id) setClientRequest(id);
    params.delete(STUDY_TAB_PARAM);
    params.delete(CLIENT_PARAM);
    const rest = params.toString();
    navigate({ pathname: "/praca", search: rest ? `?${rest}` : "" }, { replace: true, state: location.state });
  }, [location.search, location.state, navigate]);
  const [scope, setScope] = useState<QuizScope>({ kind: "all" });
  const [statsOpen, setStatsOpen] = useState(false);
  const statsUsed = useLatch(statsOpen);
  // Telefon (Faza 3 planu wyglądu): narzędzia Pracy za przyciskiem obok tytułu, rozwijane nad zakładkami — nie dwa rzędy
  // pigułek nad treścią. Rozwijany rząd, nie okienko: Wysokości i Kalkulatory trzymają własne okna w swoim przycisku.
  const [toolsOpen, setToolsOpen] = useState(false);
  const toolsRef = useRef<HTMLDivElement>(null);
  // Stuknięcie w treść Pracy albo przejście tam klawiaturą zamyka panel.
  // Panel zasłania zakładki, więc znika też po zamknięciu okna narzędzia: okno oddaje fokus do panelu, a my dalej na klucz.
  useEffect(() => {
    if (!toolsOpen) return;
    let inTool = false;
    const leave = () => { setToolsOpen(false); document.querySelector<HTMLElement>("[aria-controls='work-tools']")?.focus(); };
    const close = (e: Event) => {
      const t = e.target as Element | null;
      if (e.type === "focusin" && t?.closest("[role='dialog']")) { inTool = true; return; }
      // Fokus wrócił z okna: do panelu albo, w Safari, do treści strony. Po `returnFocus`, które jeszcze sprawdza, czy doszedł.
      if (e.type === "focusin" && inTool) { inTool = false; setTimeout(leave); return; }
      if (t && !toolsRef.current?.contains(t) && toolsRef.current?.parentElement?.contains(t)) setToolsOpen(false);
    };
    // Escape działa też z klucza; okno nad panelem samo zużywa klawisz (`defaultPrevented`). Fokus wraca na klucz.
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      leave();
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("focusin", close);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("focusin", close);
      document.removeEventListener("keydown", onKey);
    };
  }, [toolsOpen]);
  // `run` wymusza świeży start, także gdy ćwiczysz ten sam temat drugi raz.
  const [run, setRun] = useState(0);
  // Problem zamieniony w pytanie (§4.2): jeden dialog dla całego ekranu, otwierany zdarzeniem.
  const [prefill, setPrefill] = useState<CustomPrefill | null>(null);
  const [ownOpen, setOwnOpen] = useState(false);
  useEffect(() => {
    const onPrefill = (e: Event) => { setPrefill((e as CustomEvent<CustomPrefill>).detail); setOwnOpen(true); };
    window.addEventListener(CUSTOM_PREFILL_EVENT, onPrefill);
    return () => window.removeEventListener(CUSTOM_PREFILL_EVENT, onPrefill);
  }, []);
  const practice = (topic: string) => { setScope({ kind: "topic", topic }); setRun((n) => n + 1); setTab("quiz"); };
  const changeScope = (s: QuizScope) => { setScope(s); setRun((n) => n + 1); };
  // P4.2: wynik szukania pytań w palecie (`/praca?temat=<id>`) — quiz z tego tematu.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const topic = params.get(STUDY_TOPIC_PARAM);
    if (!topic) return;
    params.delete(STUDY_TOPIC_PARAM);
    const rest = params.toString();
    window.history.replaceState(window.history.state, "", window.location.pathname + (rest ? `?${rest}` : ""));
    // eslint-disable-next-line react-hooks/set-state-in-effect -- żądanie z adresu albo z innego modułu; zmiana zakładki zapisuje wybór (localStorage), więc nie w renderze
    if (TOPICS.some((t) => t.id === topic)) practice(topic);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps -- jednorazowo przy montażu: żądanie z adresu
  // „Powtórz” z karty na stronie „Dziś” (`/praca?powtorka=1`): od razu quiz „Na dziś”.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (!params.has(STUDY_DUE_PARAM)) return;
    params.delete(STUDY_DUE_PARAM);
    const rest = params.toString();
    window.history.replaceState(window.history.state, "", window.location.pathname + (rest ? `?${rest}` : ""));
    // eslint-disable-next-line react-hooks/set-state-in-effect -- żądanie z adresu albo z innego modułu; zmiana zakładki zapisuje wybór (localStorage), więc nie w renderze
    setScope({ kind: "due" });
    setRun((n) => n + 1);
    setTab("quiz");
  }, []);
  // Z karty tematu „Wpis z budowy” otwiera dziennik z już wybranym tematem.
  // Zmienia tylko temat szkicu — niezapisany tekst i zdjęcia zostają.
  const openJournal = (topic: string) => { setJournalDraftTopic(topic); openJournalSheet(true); };

  // Arkusz wpisu otwierany z zewnątrz („+” w dolnym pasku, skrót z ekranu głównego) pokazuje też listę wpisów pod spodem.
  const sheet = useJournalSheet();
  // eslint-disable-next-line react-hooks/set-state-in-effect -- żądanie z adresu albo z innego modułu; zmiana zakładki zapisuje wybór (localStorage), więc nie w renderze
  useEffect(() => { if (sheet.open) setTab("journal"); }, [sheet.open]);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const hasEntry = params.has(JOURNAL_ENTRY_PARAM);
    const hasPhoto = params.has(JOURNAL_PHOTO_PARAM);
    const sectionReq = params.get(CARD_SECTION_PARAM);
    if (!hasEntry && !hasPhoto && !sectionReq) return;
    if (hasEntry || hasPhoto) {
      params.delete(JOURNAL_ENTRY_PARAM);
      // Mikrofon sam rusza tylko ze skrótu zainstalowanej aplikacji; link z obcej strony otwiera arkusz bez nasłuchu.
      if (params.get(JOURNAL_VOICE_PARAM) === "1" && isInstalledApp() && !cameFromOtherSite()) requestVoiceOnOpen();
      params.delete(JOURNAL_PHOTO_PARAM);
      params.delete(JOURNAL_VOICE_PARAM);
      openJournalSheet();
    } else if (sectionReq && isCardSection(sectionReq)) {
      const siteId = readSiteParam();
      if (siteId) {
        requestCardSection(sectionReq);
        // eslint-disable-next-line react-hooks/set-state-in-effect -- żądanie z adresu albo z innego modułu; zmiana zakładki zapisuje wybór (localStorage), więc nie w renderze
        openCard(siteId);
      }
      params.delete(CARD_SECTION_PARAM);
    }
    const rest = params.toString();
    window.history.replaceState(window.history.state, "", window.location.pathname + (rest ? "?" + rest : ""));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- adres czytany raz przy wejściu do Pracy; `openCard` zmienia tylko zakładkę i adres
  }, []);
  // Raport dnia z przypomnienia (dymek albo powiadomienie `?raport=dzis`): Dziennik otworzy okno raportu.
  const reportRequested = useJournalReportRequest();
  // eslint-disable-next-line react-hooks/set-state-in-effect -- żądanie z adresu albo z innego modułu; zmiana zakładki zapisuje wybór (localStorage), więc nie w renderze
  useEffect(() => { if (reportRequested) setTab("journal"); }, [reportRequested]);
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (!params.has(JOURNAL_REPORT_PARAM)) return;
    const req = parseReportParam(params.get(JOURNAL_REPORT_PARAM) ?? "");
    params.delete(JOURNAL_REPORT_PARAM);
    const rest = params.toString();
    window.history.replaceState(window.history.state, "", window.location.pathname + (rest ? `?${rest}` : ""));
    requestJournalReport(req);
  }, []);
  // Link do karty budowy (`?budowa=`, też z palety przy otwartej Pracy) ma otworzyć Dziennik, bo tam leży karta.
  useEffect(() => {
    if (readSiteParam() === null) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- żądanie z adresu albo z innego modułu; zmiana zakładki zapisuje wybór (localStorage), więc nie w renderze
    setTab("journal");
    setCardRequest((n) => n + 1);
  }, [location.key]);
  // Wyjście z Nauki zamyka arkusz — inaczej otworzyłby się sam przy powrocie.
  useEffect(() => closeJournalSheet, []);

  // Aktywna zakładka zawsze w polu widzenia przewijanego paska (np. Plany po wejściu z linku).
  const tabsRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    tabsRef.current?.querySelector<HTMLElement>('[data-state="active"]')?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  }, [tab]);

  // Nagłówek Nauki (plan wyglądu U5, P4 planu rozwoju): na każdym ekranie w zakładce Nauka pod paskiem zakładek, bez
  // skrótów narzędzi — te są w rzędzie tytułu. Wcześniej na komputerze stał nad zakładkami ze skrótami,
  // czyli narzędzia i postęp nauki były przed nawigacją działu.
  const learnHeader = (
    <header className="space-y-4" data-study-header="full">
      {/* Bez h2 „Nauka” (plan UI 2026-11-06, 3.1): pod h1 „Praca” od razu zakładki, trzeci poziom tytułu był szumem. */}
      <p className="ui-hint">Materiał do nauki (woda, kanalizacja) i pytania z dokumentacji KAN-therm.</p>
      <MasteryStrip />
      <div className="flex flex-wrap items-center gap-2 empty:hidden">
        <DueTodayChip onClick={() => { changeScope({ kind: "due" }); setTab("quiz"); }} />
      </div>
    </header>
  );

  return (
    <div className="relative space-y-6" data-testid="study-view">
      <WorkGuide />
      <CustomQuestionsDialog open={ownOpen} onOpenChange={setOwnOpen} prefill={prefill} />
      {/* Rząd tytułu: na telefonie i tablecie klucz rozwija narzędzia pod tytułem; od `lg` skróty stoją wprost obok tytułu (węziej na niego nachodziły)
          (P4 planu rozwoju — widoczne jednym kliknięciem, ale już nie nad zakładkami). */}
      <PageActions>
        <div data-inline-actions className="flex flex-wrap items-center gap-2">
          <TradeSwitch trade={trade} sites={sites} current={current} onOpenCard={openCard} />
          <IconButton className="lg:hidden" aria-label="Narzędzia Pracy" aria-expanded={toolsOpen} aria-controls="work-tools" onClick={() => setToolsOpen((o) => !o)}>
            <Wrench className="size-5" aria-hidden />
          </IconButton>
          <div className="max-lg:hidden"><TradeContext value={trade}><StudyTools onStats={() => setStatsOpen(true)} /></TradeContext></div>
        </div>
      </PageActions>
      {/* U2.3: panel nad treścią, nie w niej — rozwinięcie spychało zakładki o 126 px. */}
      <div id="work-tools" ref={toolsRef} hidden={!toolsOpen} className={cn(cardVariant("plain"), "absolute inset-x-0 -top-2 z-raised p-3 shadow-elevation-3 lg:hidden")}><TradeContext value={trade}><StudyTools onStats={() => setStatsOpen(true)} /></TradeContext></div>
      {/* Jedno okno statystyk dla wszystkich zakładek — otwiera je menu z kluczem. */}
      {statsUsed && <Suspense fallback={null}><StudyStatsDialog open={statsOpen} onOpenChange={setStatsOpen} onPractice={() => { setStatsOpen(false); setToolsOpen(false); changeScope({ kind: "all" }); setTab("quiz"); }} /></Suspense>}
      <PressureRunWatcher />
      <CompanyDialog />
      <RunningTestCards />
      <EditDraftNotice />
      <ReportNudgeCard onOpen={() => setTab("journal")} />
      <Tabs value={group} onValueChange={onGroup}>
        {/* Na wąskim ekranie (albo przy dużym tekście) zakładki przewijają się w bok zamiast łamać się w dwie linie. */}
        <TabsList ref={tabsRef} className="h-auto w-full justify-start overflow-x-auto scroll-fade-x scrollbar-none sm:w-auto">
          <TabsTrigger value="site" className={TAB}>Budowa</TabsTrigger>
          <TabsTrigger value="journal" className={TAB}>Dziennik</TabsTrigger>
          <TabsTrigger value="clients" className={TAB}>Klienci</TabsTrigger>
          {plansShown && (
            <TabsTrigger value="plans" onPointerDown={() => preloadView("plans")} onFocus={() => preloadView("plans")} className={TAB}>Plany</TabsTrigger>
          )}
          {learnShown && <TabsTrigger value="learn" className={TAB}>Nauka</TabsTrigger>}
        </TabsList>
        {/*
          B5.3: zakładki zostają zamontowane w `<Activity>` — ukryta zakładka zachowuje stan i przewinięcie, a jej efekty
          (timery, nasłuchy) stoją, dopóki nie wróci. Powrót na Dziennik nie renderuje osi od nowa (na telefonie z 3000
          wpisami to było ~600 ms). `forceMount` utrzymuje poddrzewo w Radix; ukrywa je atrybut `hidden`.
        */}
        <TabsContent value="site" forceMount className="mt-4 data-[state=inactive]:hidden">
          <Activity mode={group === "site" ? "visible" : "hidden"}>
            <SiteHome onOpenCard={openCardFromHome} onOpenJournal={() => setTab("journal")} tools={<StudyTools />} />
          </Activity>
        </TabsContent>
        <TabsContent value="journal" forceMount className="mt-4 data-[state=inactive]:hidden">
          <Activity mode={group === "journal" ? "visible" : "hidden"}>
            <TradeContext value={trade}><StudyJournal onPractice={practice} cardRequest={cardRequest} onLeaveCard={leaveCard} /></TradeContext>
          </Activity>
        </TabsContent>
        <TabsContent value="clients" className="mt-4">
          <ViewErrorBoundary name="Klienci">
            <Suspense fallback={<CardSkeleton />}>
              <ClientsView onOpenSite={openCard} onOpenDebts={() => navigate("/dlugi")} requestedId={clientRequest} onRequestHandled={() => setClientRequest(null)} />
            </Suspense>
          </ViewErrorBoundary>
        </TabsContent>
        {plansShown && (
          <TabsContent value="plans" className="mt-4">
            <ViewErrorBoundary name="Plany">
              <Suspense fallback={<ViewSkeleton view="plans" />}>
                <PlansView />
              </Suspense>
            </ViewErrorBoundary>
          </TabsContent>
        )}
        {/* forceMount + Activity: runda quizu w toku nie ginie po zajrzeniu do Dziennika ani Budowy, a ukryta Nauka nie liczy się w tle. */}
        {learnShown && (
        <TabsContent value="learn" forceMount className="mt-4 data-[state=inactive]:hidden">
          <Activity mode={group === "learn" ? "visible" : "hidden"}>
          {learnUsed && <div className="mb-4">{learnHeader}</div>}
          {learnUsed && <Suspense fallback={<div className="space-y-3"><CardSkeleton /><CardSkeleton /></div>}>
          <Tabs value={LEARN_TABS.includes(tab) ? tab : lastLearn} onValueChange={setTab}>
            <TabsList className="h-auto w-full justify-start overflow-x-auto scroll-fade-x scrollbar-none sm:w-auto" aria-label="Nauka">
              <TabsTrigger value="quiz" className={TAB}>Quiz</TabsTrigger>
              <TabsTrigger value="board" className={TAB}>Tablica</TabsTrigger>
              <TabsTrigger value="list" className={TAB} aria-label="Lista kontrolna"><span className="sm:hidden">Lista</span><span className="max-sm:hidden">Lista kontrolna</span></TabsTrigger>
            </TabsList>
            <TabsContent value="quiz" forceMount className="mt-4 data-[state=inactive]:hidden">
              <QuizPanel key={run} scope={scope} onScopeChange={changeScope} />
            </TabsContent>
            <TabsContent value="board" className="mt-4"><StudyBoard onPractice={practice} onJournal={openJournal} /></TabsContent>
            <TabsContent value="list" className="mt-4"><StudyChecklist /></TabsContent>
          </Tabs>
          </Suspense>}
          </Activity>
        </TabsContent>
        )}
      </Tabs>
    </div>
  );
}
