import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Camera, ChevronRight, Clock, Mic, PackageX, Wrench } from "lucide-react";
import { cn } from "@/lib/utils";
import { SITE_GLYPH } from "@/lib/emptyGlyphs";
import { Sketch } from "@/components/art/Sketch";
import { StatusPanel } from "@/components/StatusPanel";
import { cardVariant } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { haptic } from "@/lib/haptics";
import { enqueuePhoto } from "@/lib/study/photoQueue";
import { requestVoiceOnOpen, openJournalSheet, setSheetSiteFiller } from "@/lib/study/entrySheet";
import type { SiteInfo } from "@/lib/study/sites";
import { useCurrentSite } from "@/lib/study/currentSite";
import { pointsProgress } from "@/lib/study/points";
import { useSitePoints } from "@/lib/study/pointsStore";
import { siteTally } from "@/lib/study/siteTally";
import { faultStatus, openFaults } from "@/lib/study/faults";
import { pluralPl } from "@/lib/plural";
import { setSite, useSiteDirectory, useStudyJournal, useStudySlice } from "@/lib/study/store";
import { EntryCheckCard } from "./EntryCheck";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { readUsage, trackUse } from "@/lib/study/usage";
import { dismissOneHandOffer, setOneHand, shouldOfferOneHand, useOneHand, useOneHandOffered } from "@/lib/study/oneHandPrefs";
import { IS_TOUCH } from "@/lib/platform";
import { PICK_FROM, PICK_RECENT, SitePickDialog } from "./SitePickDialog";
import { SitePlan } from "./SitePlan";
import { SiteShortagesPanel } from "./SiteShortagesPanel";
import { isDemoSite } from "@/lib/study/demoSite";
import { NewSiteDialog } from "./NewSiteDialog";
import { DayHoursDialog } from "./DayHoursDialog";
import { WorkSetupCard } from "./WorkSetupCard";
import { DataStatusLine } from "./DataStatusLine";
import { useWorkSetupDone } from "@/lib/study/workSetup";
import { OnceHint } from "@/components/guide/OnceHint";
import { requestJournalReport } from "@/lib/study/reportLink";
import { entrySiteId } from "@/lib/study/siteKey";
import { nextAction, type NextActionKind } from "@/lib/study/nextAction";
import { dayStrip } from "@/lib/study/dayStrip";
import { enterEntryCheck, useEntryCheck } from "@/lib/study/entryCheckStore";
import { openCheckDay, recordKey } from "@/lib/study/entryCheck";
import { latestPointPhotos } from "@/lib/study/points";
import { pointsOnWallPhotos, wallShots } from "@/lib/study/wallPhotos";
import { siteStages, toggleStage } from "@/lib/study/stages";
import { setSiteStages } from "@/lib/study/siteActions";
import { requestCardSection } from "@/lib/study/cardSection";
import { dayKey } from "@/lib/reminderOccurrences";
import { CircleCheck, Flag, Images, Sunrise, type LucideIcon } from "lucide-react";
import { toastWithUndo } from "@/lib/undoToast";
import { toast } from "sonner";
import { failToast } from "@/lib/study/failToast";
import { BASE_TRADE, tradeOf, tradePack } from "@/lib/study/trades/registry";
import { changeSiteTrade } from "@/lib/study/tradeSwitch";
import { TradeContext } from "./tradeContext";
import { TradeIcon } from "./TradeIcon";

// W3.2: kafel to klikalna karta; nieaktywny jak w `docs/komponenty.md` (`--faint`, bez `opacity`).
const TILE = cn(cardVariant("interactive"), "flex min-h-24 min-w-0 flex-col items-center justify-center gap-1.5 px-1 py-3 text-center text-xs font-medium sm:text-sm text-foreground hover:bg-muted disabled:pointer-events-none disabled:text-faint coarse:min-h-28");

function QuickTile({ icon: Icon, label, onClick, testId }: { icon: LucideIcon; label: string; onClick: () => void; testId: string }) {
  return (
    <button type="button" onClick={onClick} className={TILE} data-testid={testId}>
      <Icon className="size-6 text-primary-ink" aria-hidden />{label}
    </button>
  );
}

/**
 * Rząd budów nad ekranem „Budowa”. Znak branży stoi przy nazwie tylko wtedy, gdy na liście są budowy różnych branż.
 * Bez bieżącej budowy (branża bez żadnej) żadna pigułka nie jest wciśnięta, ale wszystkie zostają pod ręką.
 */
function SiteChips({ sites, currentId, oneHand, onPick }: { sites: readonly SiteInfo[]; currentId: string; oneHand: boolean; onPick: (s: SiteInfo) => void }) {
  const [picking, setPicking] = useState(false);
  const many = sites.length >= PICK_FROM;
  const mixed = new Set(sites.map(tradeOf)).size > 1;
  return (
    <>
      <div className="flex items-center gap-1.5">
        <div className="-ml-1 flex min-w-0 flex-1 gap-1.5 overflow-x-auto scroll-fade-x px-1 pb-0.5 scrollbar-none" role="group" aria-label="Budowa">
          {(many ? sites.filter((s, i) => i < PICK_RECENT || s.id === currentId) : sites).map((s) => (
            <button
              key={s.id}
              type="button"
              aria-pressed={s.id === currentId}
              onClick={() => onPick(s)}
              className={cn(
                "pressable inline-flex max-w-64 shrink-0 items-center gap-1.5 rounded-full border px-3 py-1 text-sm coarse:min-h-11", oneHand && "coarse:min-h-14",
                s.id === currentId ? "border-primary/50 bg-primary/10 font-medium text-foreground" : "border-border text-muted-foreground hover:bg-muted",
              )}
            >
              {mixed && <><TradeIcon trade={tradeOf(s)} className="size-3.5 shrink-0" /><span className="sr-only">{tradePack(tradeOf(s)).label}: </span></>}
              <span className="truncate">{s.name}</span>
            </button>
          ))}
        </div>
        {/* Obok rzędu, nie na jego końcu: za długą nazwą budowy przycisk był poza ekranem telefonu. */}
        {many && (
          <Button type="button" variant="outline" size="sm" onClick={() => setPicking(true)} className={cn("shrink-0 rounded-full coarse:min-h-11", oneHand && "coarse:min-h-14")} data-testid="site-home-pick">
            Wszystkie ({sites.length})
          </Button>
        )}
      </div>
      {picking && <SitePickDialog sites={sites} currentId={currentId} onPick={onPick} onOpenChange={setPicking} />}
    </>
  );
}

/**
 * Zakładka „Budowa” (plan Pracy na budowie, B2.1): bieżąca budowa na jednym ekranie — trzy duże przyciski
 * (zdjęcie, wpis głosem, brak materiału), plan na dziś, braki i skrót do karty. Nic tu nie zastępuje Dziennika:
 * pełne wpisy, raporty i karta budowy zostają tam, a stąd prowadzi do nich jedno stuknięcie.
 */
export function SiteHome({ onOpenCard, onOpenJournal, tools }: { onOpenCard: (siteId: string) => void; onOpenJournal: () => void; /** Narzędzia Pracy (wysokości, kalkulatory, przewodnik) pod planem i brakami. */ tools?: ReactNode }) {
  const journal = useStudyJournal();
  const draftSite = useStudySlice((s) => s.site);
  const dir = useSiteDirectory();
  // Bieżąca budowa = budowa arkusza wpisu (`study.site`), żeby ekran zgadzał się z „+ Wpis”; wybór pigułki ustawia właśnie ją.
  // Bez niej (pusty szkic, budowa spoza listy) — ostatnio używana w bieżącej branży (`currentSite.ts`).
  const { sites, current, trade } = useCurrentSite();
  // W1.1: „+” w dolnym pasku bierze budowę ze szkicu — przy pustym szkicu dostaje budowę z ekranu (też przykładową, D-5:
  // „Usuń przykład” zabierze taki wpis razem z nią). Tylko przy otwarciu arkusza i tylko póki Budowa jest widoczna
  // (efekty w ukrytym `<Activity>` stoją), więc wybór budowy w samym arkuszu zostaje.
  const fillName = !draftSite.trim() && current ? current.name : null;
  useEffect(() => {
    if (!fillName) return;
    setSheetSiteFiller(() => setSite(fillName));
    return () => setSheetSiteFiller(null);
  }, [fillName]);
  const { rooms, points } = useSitePoints(current?.id ?? "");
  const progress = useMemo(() => pointsProgress(points), [points]);
  const input = useRef<HTMLInputElement>(null);
  const faultInput = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [addShortage, setAddShortage] = useState(false);
  const [newSiteOpen, setNewSiteOpen] = useState(false);
  const [hoursOpen, setHoursOpen] = useState(false);
  const check = useEntryCheck();
  const panelRef = useRef<HTMLDivElement>(null);
  const oneHand = useOneHand();
  // Telefon: „Przed wejściem” w wersji skróconej na górze Budowy (Faza 3 planu wyglądu).
  const phone = useMediaQuery("(width < 40rem)");
  const offered = useOneHandOffered();
  const setupDone = useWorkSetupDone();
  // Przykładowa budowa jest hydrauliczna.
  const demo = trade === BASE_TRADE;
  const select = (s: SiteInfo) => { setSite(s.name); haptic("tap"); };

  async function showDemo() {
    setBusy(true);
    try {
      const { showDemoSite } = await import("@/lib/study/demoSiteIo");
      await showDemoSite();
      trackUse("przyklad-budowa");
    } catch (err) {
      failToast("Nie udało się dodać przykładowej budowy.", err);
    } finally {
      setBusy(false);
    }
  }

  async function removeDemo() {
    const { removeDemoSite, restoreDemoSite } = await import("@/lib/study/demoSiteIo");
    const cut = removeDemoSite();
    toastWithUndo("Usunięto przykładową budowę", () => restoreDemoSite(cut));
  }

  if (!current) {
    const others = sites.length > 0;
    // Do zmiany branży: ostatnio używana prawdziwa budowa — zwykle ta, która przed chwilą była na ekranie.
    const last = sites.find((s) => !isDemoSite(s.id));
    return (
      <section className={cn(others && "space-y-4 md:max-w-2xl")} data-testid="site-home-empty">
        {others && <SiteChips sites={sites} currentId="" oneHand={oneHand} onPick={select} />}
        <StatusPanel
          size="inline"
          // Telefon (2.5): bez rysunku i z mniejszym odstępem — trzy przyciski mieszczą się nad dolnym paskiem.
          className="max-sm:py-3 max-sm:[&_.sketch]:hidden"
          art={<Sketch paths={SITE_GLYPH} size="inline" />}
          title={others ? `${tradePack(trade).label}: nie masz jeszcze budowy` : "Nie masz jeszcze żadnej budowy"}
          description={others
            ? "Nowa budowa dostanie etapy, punkty, materiał i listy tej branży. Pozostałe budowy są powyżej."
            : `Tu będzie bieżąca budowa: zdjęcie, wpis głosem, plan na dziś i braki.${demo ? " Przykładowa ma etapy, punkty i wpisy." : ""}`}
          actions={<>
          <Button type="button" onClick={() => setNewSiteOpen(true)} className="coarse:min-h-11" data-testid="site-home-new">{others ? "Dodaj budowę" : "Dodaj pierwszą budowę"}</Button>
          {others && last && (
            <Button type="button" variant="outline" onClick={() => changeSiteTrade(last, trade)} className="max-w-full coarse:min-h-11" data-testid="site-home-retrade">
              <span className="truncate">Zmień branżę budowy „{last.name}”</span>
            </Button>
          )}
          {demo && <Button type="button" variant="outline" onClick={showDemo} disabled={busy} className="coarse:min-h-11" data-testid="demo-site-show">Pokaż przykładową budowę</Button>}
          <Button type="button" variant="ghost" onClick={onOpenJournal} className="coarse:min-h-11">Otwórz Dziennik</Button>
          </>}
        />
        <NewSiteDialog open={newSiteOpen} onOpenChange={setNewSiteOpen} dir={dir} onCreated={() => trackUse("budowa-pierwsza")} />
        {tools}
      </section>
    );
  }

  const tally = siteTally(current, journal);
  const stages = siteStages(current);
  const stage = stages.find((st) => st.done === undefined);
  // P1.1: jedna główna akcja zależna od pory dnia i stanu budowy (`nextAction.ts`).
  const now = new Date();
  const today = dayKey(now);
  const siteEntries = journal.filter((e) => entrySiteId(e) === current.id);
  const record = check.records.get(recordKey(current.id, openCheckDay(check.records, current.id, now.getTime())));
  const todayEntries = siteEntries.filter((e) => dayKey(e.at) === today);
  const strip = dayStrip({ now: now.getTime(), record, today: todayEntries, all: siteEntries, shortages: current.shortages ?? [] });
  const main = nextAction({
    siteName: current.name,
    hour: now.getHours(),
    record,
    entriesToday: todayEntries.length,
    stages,
    points,
    pointsWithPhoto: new Set([...latestPointPhotos(siteEntries).keys(), ...pointsOnWallPhotos(rooms, points, wallShots(siteEntries))]),
    trade: tradeOf(current),
  });
  // P1.5: odhaczenie bieżącego etapu w 2 stuknięciach; „Cofnij” w dymku jest potwierdzeniem.
  function markStage() {
    if (!current || !stage) return;
    // eslint-disable-next-line react-hooks/purity -- obsługa kliknięcia, nie render (fałszywy alarm reguły)
    const after = toggleStage(stages, stage.id, Date.now());
    haptic("success");
    setSiteStages(current.id, after, stages);
    const id = current.id;
    toastWithUndo(`Etap zrobiony: ${stage.name}`, () => setSiteStages(id, stages, after));
  }
  const MAIN_ICON: Record<NextActionKind, typeof Camera> = { "start-day": Sunrise, photo: Camera, "end-day": Flag, "cover-photos": Images };
  const MainIcon = MAIN_ICON[main.kind];
  const endDay = () => { requestJournalReport({ endDay: true }); onOpenJournal(); };
  function runMain() {
    if (!current) return;
    haptic("tap");
    if (main.kind === "start-day") { enterEntryCheck(current.id, today); toast.success(`Zapisano wejście: ${current.name}`); }
    else if (main.kind === "photo") input.current?.click();
    else if (main.kind === "end-day") endDay();
    else { requestCardSection("punkty"); onOpenCard(current.id); }
  }
  const openHours = () => { haptic("tap"); trackUse("godziny-budowa"); setHoursOpen(true); };
  const pickPhoto = () => input.current?.click();
  // W1.2: przy głównym „Zrób zdjęcie” kafel zdjęcia byłby drugim takim samym przyciskiem — wtedy „Godziny”.
  const first = main.kind === "photo"
    ? { onClick: openHours, testId: "site-home-hours", Icon: Clock, label: "Godziny" }
    : { onClick: pickPhoto, testId: "site-home-photo", Icon: Camera, label: "Zdjęcie" };

  // R4.2: zdjęcie idzie do kolejki i przycisk od razu przyjmuje następne; komunikat pokazuje widok Pracy.
  function onFile(file: File) {
    if (!current) return;
    trackUse("zdjecie-budowa");
    void enqueuePhoto(file, current.name);
  }

  // PR1: aparat i gotowe; opis, osobę i termin dopisuje się z dymku albo później w karcie.
  function onFault(file: File) {
    if (!current) return;
    trackUse("usterka-budowa");
    void enqueuePhoto(file, current.name, { fault: true });
  }

  function voice() {
    if (!current) return;
    trackUse("wpis-glosem-budowa");
    setSite(current.name);
    requestVoiceOnOpen();
    openJournalSheet();
  }

  function shortage() {
    trackUse("brak-budowa");
    setAddShortage(true);
    // Panel pojawia się w następnej klatce; fokus na polu „Czego brakuje” otwiera klawiaturę od razu.
    // P1.4: przy częstych pozycjach fokus na pierwszej z nich (bez klawiatury — „+1” to drugie stuknięcie), inaczej na polu.
    requestAnimationFrame(() => (panelRef.current?.querySelector<HTMLElement>("[data-quick-shortage]") ?? panelRef.current?.querySelector<HTMLInputElement>('input[aria-label="Czego brakuje"], input'))?.focus());
  }

  // R4.1: w trybie jednej ręki informacje idą na górę, a to, czego dotyka kciuk (budowa, karta, akcje), na dół.
  const at = (n: number) => (oneHand ? { style: { order: n } } : {});
  // W0.1: po pierwszej prawdziwej budowie (nie przykładzie) — jedna karta z ustawieniami pod pracę; propozycja jednej ręki czeka.
  const setup = !setupDone && sites.some((s) => !isDemoSite(s.id));
  const offer = !setup && shouldOfferOneHand({ usage: readUsage(), enabled: oneHand, offered, touch: IS_TOUCH });
  // W2.1: pełny panel braków tylko po „Brak” (szybkie dodawanie); na co dzień jedna linia prowadzi do karty → Materiał.
  const shortageLine = [tally.missing > 0 ? `${tally.missing} brakuje` : null, tally.ordered > 0 ? `${tally.ordered} w drodze` : null].filter(Boolean).join(" · ");
  const faults = openFaults(siteEntries, current.id);
  const late = faults.filter((f) => faultStatus(f, today) === "overdue").length;
  const toCheck = faults.filter((f) => f.faultStage === "check").length;
  const faultLine = faults.length > 0 ? [`${faults.length} ${pluralPl(faults.length, ["usterka", "usterki", "usterek"])}`, late > 0 ? `${late} po terminie` : null, toCheck > 0 ? `${toCheck} do sprawdzenia` : null].filter(Boolean).join(" · ") : "";
  const openMaterial = () => { requestCardSection("material"); onOpenCard(current.id); };

  return (
    <div className={cn("md:max-w-2xl", oneHand ? "flex flex-col gap-4" : "space-y-4")} data-testid="site-home" data-one-hand={oneHand || undefined}>
      {offer && (
        <div className={cn(cardVariant("inset"), "flex flex-col gap-2 p-3")} role="region" aria-label="Układ do jednej ręki" data-testid="one-hand-offer" style={{ order: -1 }}>
          <p className="text-sm font-medium">Włączyć układ do jednej ręki?</p>
          <p className="ui-hint">Budowa, karta i szybkie akcje przesuną się na dół ekranu, pod kciuk. Zmienisz to w Ustawieniach.</p>
          <div className="flex gap-2">
            <Button type="button" size="sm" onClick={() => setOneHand(true)} className="coarse:min-h-11">Włącz</Button>
            <Button type="button" size="sm" variant="outline" onClick={dismissOneHandOffer} className="coarse:min-h-11">Nie, dziękuję</Button>
          </div>
        </div>
      )}
      {sites.length > 1 && (
        <div {...at(5)}><SiteChips sites={sites} currentId={current.id} oneHand={oneHand} onPick={select} /></div>
      )}

      <button
        type="button"
        onClick={() => onOpenCard(current.id)}
        className={cn(cardVariant("interactive"), "flex w-full items-center gap-3 p-4 text-left", oneHand && "min-h-14")}
        data-testid="site-home-card"
        {...at(6)}
      >
        {/* Nazwa dostępna = widoczny tekst z przedrostkiem (WCAG 2.5.3, reguła label-content-name-mismatch). */}
        <span className="sr-only">Karta budowy: </span>
        <span className="min-w-0 flex-1">
          <span className="flex min-w-0 items-center gap-2">
            <span className="title-section truncate">{current.name}</span>
            {isDemoSite(current.id) && <span className="shrink-0 rounded-full border border-primary/40 bg-primary/10 px-2 py-0.5 text-xs font-medium text-foreground" data-testid="demo-site-badge">Przykład</span>}
          </span>
          {/* W1.5: braki i postęp najpierw (krótkie, nie obcinane), adres w drugiej linii — na 390 px obcięty byłby on, nie braki. */}
          <span className="ui-meta block" data-testid="site-home-tally">
            {[tally.missing > 0 ? `Braki ${tally.missing}` : null, `Etapy ${tally.stages.done}/${tally.stages.total}`, progress.total > 0 ? `Punkty ${progress.done}/${progress.total}` : null].filter(Boolean).join(" · ")}
          </span>
          {current.address && <span className="ui-meta block truncate" data-testid="site-home-address">{current.address}</span>}
        </span>
        <ChevronRight className="size-5 shrink-0 text-muted-foreground" aria-hidden />
      </button>

      {stage && (
        <div className="flex items-center gap-2 px-1" {...at(6)}>
          <span className="ui-meta shrink-0">Etap</span>
          <Button
            type="button"
            variant="chip" size="chip-md"
            onClick={markStage}
            aria-label={`Odhacz etap: ${stage.name}`}
            className={cn("min-w-0 bg-card text-sm", oneHand && "coarse:min-h-14")}
            data-testid="site-home-stage"
          >
            <CircleCheck className="size-4 shrink-0 text-primary-ink" aria-hidden />
            <span className="truncate">{stage.name}</span>
          </Button>
        </div>
      )}

      <div className="space-y-1.5" {...at(7)}>
        <Button type="button" size="lg" onClick={runMain} className={cn("h-auto min-h-14 w-full justify-start gap-3 px-4 py-3 text-base", oneHand && "min-h-16")} data-testid="site-home-main" data-kind={main.kind}>
          <MainIcon className="size-5 shrink-0" aria-hidden />
          <span className="min-w-0 truncate">{main.label}</span>
        </Button>
        <p className="ui-hint px-1" data-testid="site-home-main-detail">{main.detail}</p>
        {/* P1.2: pasek dnia — czas na budowie, dzisiejsze zdjęcia i wpisy, najbliższy termin. */}
        {strip.length > 0 && <p className="ui-meta px-1" data-testid="site-home-day">{strip.join(" · ")}</p>}
      </div>

      <div className="grid grid-cols-4 gap-2" role="group" aria-label="Szybkie akcje" {...at(7)}>
        <input
          ref={input}
          type="file"
          accept="image/*"
          capture="environment"
          className="hidden"
          tabIndex={-1}
          aria-hidden
          data-testid="site-home-photo-input"
          onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) onFile(f); }}
        />
        <input ref={faultInput} type="file" accept="image/*" capture="environment" className="hidden" tabIndex={-1} aria-hidden data-testid="site-home-fault-input"
          onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) onFault(f); }} />
        <QuickTile icon={first.Icon} label={first.label} onClick={first.onClick} testId={first.testId} />
        <QuickTile icon={Mic} label="Wpis głosem" onClick={voice} testId="site-home-voice" />
        <QuickTile icon={PackageX} label="Brak" onClick={shortage} testId="site-home-shortage" />
        <QuickTile icon={Wrench} label="Usterka" onClick={() => faultInput.current?.click()} testId="site-home-fault" />
      </div>

      {/* Telefon: „Przed wejściem” stoi tutaj, nie nad listą Dziennika (Faza 3 planu wyglądu), i pod główną akcją: nad nią spychał ją pod dolny pasek (audyt E7). */}
      {phone && <EntryCheckCard compact forSite={current.id} className="mb-0" onNewEntry={(name) => { setSite(name); openJournalSheet(); }} />}
      {setup && <WorkSetupCard />}

      {/* W3.1: czy zapisane rzeczy są bezpieczne — też bez zasięgu. Pod szybkimi akcjami, żeby nie spychała ich z ekranu. */}
      <div {...at(7)}><DataStatusLine /></div>

      {/* P0.6: po pierwszym wpisie z dziś — jednorazowo, gdzie jest „Zakończ dzień”. */}
      {todayEntries.length > 0 && (
        <div {...at(4)}>
          <OnceHint id="end-day-hint" label="Koniec dnia" title="Na koniec dnia:" testId="end-day-hint" action={{ label: "Zakończ dzień", onClick: endDay }}>
            „Zakończ dzień” w Dzienniku przeprowadzi przez godziny, raport dla szefa, braki do hurtowni i kopię — w 4 krokach.
          </OnceHint>
        </div>
      )}

      <DayHoursDialog day={hoursOpen ? today : null} siteId={current.id} onOpenChange={(o) => { if (!o) setHoursOpen(false); }} />
      <div {...at(1)}><SitePlan site={current} /></div>
      {addShortage ? (
        <div ref={panelRef} {...at(2)}><SiteShortagesPanel site={current} /></div>
      ) : shortageLine && (
        <Button type="button" variant="ghost" onClick={openMaterial} className={cn(cardVariant("interactive"), "h-auto w-full justify-start px-3 py-2.5 text-left font-normal whitespace-normal coarse:min-h-11")} data-testid="site-home-shortages" {...at(2)}>
          <PackageX className="text-primary-ink" aria-hidden />
          <span className="sr-only">Braki materiału: </span>
          <span className="min-w-0 flex-1">{shortageLine}</span>
          <ChevronRight className="text-muted-foreground" aria-hidden />
        </Button>
      )}
      {faultLine && (
        <Button type="button" variant="ghost" onClick={() => { requestCardSection("dzis"); onOpenCard(current.id); }} className={cn(cardVariant("interactive"), "h-auto w-full justify-start px-3 py-2.5 text-left font-normal whitespace-normal coarse:min-h-11")} data-testid="site-home-faults" {...at(2)}>
          <Wrench className="text-primary-ink" aria-hidden />
          <span className="min-w-0 flex-1">{faultLine}</span>
          <ChevronRight className="text-muted-foreground" aria-hidden />
        </Button>
      )}
      {/* B6: na dole, żeby na telefonie nie spychała głównej akcji pod pasek nawigacji. */}
      {isDemoSite(current.id) && (
        <div className={cn(cardVariant("inset"), "flex flex-wrap items-center justify-between gap-2 p-3")} data-testid="demo-site-note" {...at(3)}>
          <p className="ui-hint min-w-0 flex-1">Przykładowa budowa do obejrzenia. Zmieniaj ją śmiało, a gdy nie będzie potrzebna — usuń.</p>
          <Button type="button" size="sm" variant="outline" onClick={() => void removeDemo()} className="coarse:min-h-11" data-testid="demo-site-remove">Usuń przykład</Button>
        </div>
      )}
      {/* P0.4 (decyzja PR-1): rzadkie narzędzia schowane, nie usunięte — na wierzchu zostają Zdjęcie, Wpis, Brak, karta. */}
      {tools && (
        <details className="group" data-testid="site-home-tools" {...at(3)}>
          <summary className="pressable inline-flex cursor-pointer list-none items-center gap-1.5 rounded-full px-2 py-1 text-sm text-muted-foreground hover:bg-muted hover:text-foreground coarse:min-h-11 [&::-webkit-details-marker]:hidden">
            <ChevronRight className="size-4 transition-transform group-open:rotate-90 motion-reduce:transition-none" aria-hidden />
            Więcej narzędzi
          </summary>
          <div className="pt-2"><TradeContext value={tradeOf(current)}>{tools}</TradeContext></div>
        </details>
      )}
    </div>
  );
}
