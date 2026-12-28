import { useEffect, useMemo, useRef, useState, Suspense } from "react";
import { lazyPart } from "@/lib/lazyOptional";
import { useSearchParams } from "react-router-dom";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { readViewMemory, writeViewMemory } from "@/lib/viewMemory";
import { Settings, LayoutGrid, Pencil, HardHat, Bell, Database, Wifi, Search, ChevronRight } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { toast } from "@/lib/notify";
import { cardVariant } from "@/components/ui/card";
import { findSettingsTarget, searchSettings } from "@/lib/settingsIndex";
import { AppearanceSettings } from "@/components/settings/AppearanceSettings";
import { GeneralSettings } from "@/components/settings/GeneralSettings";
import { NotificationSettings } from "@/components/settings/NotificationSettings";
import { WorkSettings } from "@/components/settings/WorkSettings";
import { BackupSettings } from "@/components/settings/BackupSettings";
import { consumeRequestedSettingsSection, consumeRequestedSettingsTab, peekRequestedSettingsTab, settingsTabFromParam, SETTINGS_PARAM } from "@/lib/settingsDeepLink";
import { isMotionReduced } from "@/hooks/useMotionPref";
import { scrollToStartWithin } from "@/lib/scrollBehavior";
import { SyncFileSection } from "@/components/settings/SyncFileSection";
import { clearPairFromLocation, pairCodeFromLocation, pairTextIsV3 } from "@/lib/pairLink";
import { useLatestRef } from "@/hooks/useLatestRef";
import { onSettingsOpenPath, openAppPath } from "@/lib/settingsOpenPath";

// qrcode.react (used only here, for device pairing) kept out of the eager
// main bundle — TabsContent below only mounts this once the Sync tab is active.
const SyncSettings = lazyPart(() => import("@/components/SyncSettings").then((m) => ({ default: m.SyncSettings })));

interface SettingsDialogProps {
  open: boolean;
  onOpenChange: (v: boolean) => void;
}

const SETTINGS_TABS = ["appearance", "general", "work", "notifications", "backup", "sync"] as const;
const TAB_NAME = { appearance: "Wygląd", general: "Ogólne", work: "Praca", notifications: "Powiadomienia", backup: "Kopia i dane", sync: "Sync" } as const;
const TAB_ICON = { appearance: LayoutGrid, general: Pencil, work: HardHat, notifications: Bell, backup: Database, sync: Wifi } as const;
/** Zakładka: na telefonie mały tekst i cel dotyku co najmniej 44 px w obu kierunkach. */
const TAB = "gap-1.5 px-2 max-sm:min-w-[44px] max-sm:px-1 max-sm:text-xs max-sm:whitespace-normal";

export function SettingsDialog({ open, onOpenChange }: SettingsDialogProps) {
  const [searchParams, setSearchParams] = useSearchParams();
  // Plan 3.6: otwiera się na ostatniej zakładce wybranej przez użytkownika (link z parametrem ma pierwszeństwo).
  // Zamówiona karta: tu tylko podgląd, zużywa ją efekt niżej (inicjalizator może się wykonać dwa razy).
  const [activeTab, setActiveTab] = useState<string>(() => peekRequestedSettingsTab() ?? readViewMemory("settingsTab", SETTINGS_TABS, "appearance"));
  const [query, setQuery] = useState("");
  // Zmiana karty zaczyna od góry — dawniej zostawało przewinięcie poprzedniej (np. „Ogólne” od razu przy Skrótach).
  const scrollRef = useRef<HTMLDivElement>(null);
  // C4: wiersz historii powiadomień otwiera adres — jak „Ostatnie akcje”: najpierw zamknięcie, potem przejście.
  // Okno jest zamontowane cały czas, więc zamknięcie czyści szukanie: następne otwarcie zaczyna od zakładek.
  const changeOpen = (v: boolean) => { if (!v) setQuery(""); onOpenChange(v); };
  const closeRef = useLatestRef(changeOpen);
  useEffect(() => onSettingsOpenPath((url) => {
    closeRef.current(false);
    openAppPath(url);
  }), [closeRef]);
  const chooseTab = (tab: string) => {
    setActiveTab(tab);
    writeViewMemory("settingsTab", tab);
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
  };
  // U3.1: szukanie sekcji. Wyniki zasłaniają zakładki, ale ich nie odmontowują (wpisany kod grupy zostaje).
  const searching = query.trim().length > 1;
  const hits = useMemo(() => (searching ? searchSettings(query, 12) : []), [query, searching]);
  const flashTimer = useRef(0);
  /** Przewija do sekcji o tym tytule i na chwilę ją podświetla; karta może się jeszcze rysować, stąd ponawianie. */
  const jumpTo = (section: { title: string; expand?: string }, focus = false) => {
    window.clearTimeout(flashTimer.current);
    let tries = 0;
    const find = () => {
      if (section.expand) scrollRef.current?.querySelector<HTMLElement>(`[aria-controls="${section.expand}"][aria-expanded="false"]`)?.click();
      const target = scrollRef.current && findSettingsTarget(scrollRef.current, section.title);
      if (!target) {
        // Karta dociągana z sieci (Synchronizacja): czekamy, aż się wczyta, i dopiero wtedy liczymy próby.
        const loading = scrollRef.current?.querySelector("[data-settings-loading]");
        if (loading || ++tries < 20) flashTimer.current = window.setTimeout(find, 50);
        else if (!scrollRef.current) return; // okno zamknięte w trakcie
        // Część sekcji pokazuje się tylko wtedy, gdy jest po co (np. pliki do sprzątnięcia).
        else toast(`„${section.title}”: teraz nie ma tu nic do ustawienia`, { id: "settings-section-missing" });
        return;
      }
      const isSwitch = target.getAttribute("role") === "switch";
      const card = (isSwitch ? target.parentElement : target.closest<HTMLElement>("section")) ?? target;
      if (focus) { if (!isSwitch) target.tabIndex = -1; target.focus({ preventScroll: true }); }
      scrollToStartWithin(card, isMotionReduced() ? "auto" : "smooth");
      card.classList.add("note-flash");
      // Osobny licznik: zdjęcie podświetlenia musi się wykonać także po zamknięciu okna.
      window.setTimeout(() => card.classList.remove("note-flash"), 1600);
    };
    flashTimer.current = window.setTimeout(find, 0);
  };
  const jumpRef = useLatestRef(jumpTo);
  const [joinPrefill, setJoinPrefill] = useState("");
  const [joinPrefillV3, setJoinPrefillV3] = useState(false);

  // Okno jest zamontowane cały czas, więc karta zamówiona przed otwarciem (kropka synchronizacji, paleta)
  // musi być odebrana przy każdym otwarciu, nie tylko przy pierwszym renderze. Sekcja z palety (5.3):
  // po narysowaniu karty przewijamy do nagłówka o tym tytule i na chwilę go podświetlamy.
  useEffect(() => {
    if (!open) return;
    const tab = consumeRequestedSettingsTab();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- żądanie z adresu albo z innego modułu (zewnętrzne źródło), odczytywane raz przy otwarciu
    if (tab) setActiveTab(tab);
    const section = consumeRequestedSettingsSection();
    if (!section) return;
    jumpRef.current(section);
    return () => window.clearTimeout(flashTimer.current);
  }, [open, jumpRef]);

  // Link ?settings=<karta> otwiera Ustawienia na tej karcie (faza 3c); parametr znika z adresu.
  useEffect(() => {
    const tab = settingsTabFromParam(searchParams.get(SETTINGS_PARAM));
    if (!tab) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- żądanie z adresu albo z innego modułu (zewnętrzne źródło), odczytywane raz przy otwarciu
    setActiveTab(tab);
    setQuery(""); // wyniki szukania zasłaniałyby kartę z linku
    onOpenChange(true);
    const next = new URLSearchParams(searchParams);
    next.delete(SETTINGS_PARAM);
    setSearchParams(next, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- tylko zmiana adresu; `onOpenChange` i `setSearchParams` nie mają wyzwalać efektu ponownie
  }, [searchParams]);

  // A QR code from another device links here as ?pair=<code> — jump straight
  // to the Sync tab with the code pre-filled and open the dialog if needed.
  useEffect(() => {
    const pairCode = pairCodeFromLocation(window.location.search, window.location.hash);
    if (!pairCode) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- żądanie z adresu albo z innego modułu (zewnętrzne źródło), odczytywane raz przy otwarciu
    setJoinPrefill(pairCode);
    setJoinPrefillV3(pairTextIsV3(window.location.href));
    setActiveTab("sync");
    setQuery("");
    onOpenChange?.(true);
    // Kod jest we fragmencie (`#pair=`) albo, w starych linkach, w zapytaniu.
    const next = new URLSearchParams(searchParams);
    next.delete("pair");
    setSearchParams(next, { replace: true });
    clearPairFromLocation();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- tylko zmiana adresu; `onOpenChange` i `setSearchParams` nie mają wyzwalać efektu ponownie
  }, [searchParams]);

  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      {/* Stała wysokość: okno nie skacze przy zmianie zakładki. Na telefonie pełny ekran. */}
      {/* `overflow-clip`, nie `hidden`: okno `hidden` da się przewinąć z kodu i fokusem (scrollIntoView, Tab do pola niżej),
          a wtedy nagłówek „Ustawienia” uciekał w górę, zostawiając pusty pas na dole ekranu telefonu. */}
      <DialogContent
        // Fokus na wybraną zakładkę, nie na pole szukania: na telefonie otwierałby klawiaturę.
        onOpenAutoFocus={(e) => { e.preventDefault(); (e.currentTarget as HTMLElement).querySelector<HTMLElement>('[role="tab"][data-state="active"]')?.focus(); }}
        // Escape najpierw czyści szukanie, dopiero potem zamyka okno.
        onEscapeKeyDown={(e) => { if (query) { e.preventDefault(); setQuery(""); } }}
        className="max-sm:[--close-inset:env(safe-area-inset-top)] h-[calc(100dvh-var(--kb-inset,0px))] max-h-none max-sm:max-w-none rounded-none border-0 pt-[max(1.5rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:h-[min(88dvh,44rem)] sm:max-w-2xl sm:rounded-card sm:border sm:py-6 overflow-clip flex flex-col">
        <DialogHeader className="text-left">
          <DialogTitle className="flex items-center gap-2">
            <Settings className="size-5 text-primary-ink" />
            Ustawienia
          </DialogTitle>
          <DialogDescription>Zmiany zapisują się od razu.</DialogDescription>
        </DialogHeader>

        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input
            type="search"
            enterKeyHint="search"
            autoComplete="off"
            aria-label="Szukaj w ustawieniach"
            placeholder="Szukaj w ustawieniach"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="pl-9 coarse:h-11"
          />
        </div>

        {searching && (
          <div className="-mx-1 min-h-0 flex-1 overflow-y-auto px-1" data-testid="settings-search-results">
            <p role="status" className={hits.length > 0 ? "sr-only" : "py-6 text-center text-sm text-muted-foreground"}>
              {hits.length > 0 ? `Wyniki: ${hits.length}` : "Nic nie pasuje. Spróbuj innego słowa albo zajrzyj do zakładek."}
            </p>
            {hits.length > 0 && (
              <ul className={cn(cardVariant(), "divide-y divide-border/50")}>
                {hits.map((h) => (
                  <li key={h.title}>
                    <Button
                      type="button"
                      variant="ghost"
                      onClick={() => { setQuery(""); chooseTab(h.tab); jumpTo(h, true); }}
                      className="h-auto min-h-11 w-full justify-start gap-2 whitespace-normal px-3 py-2 text-left font-normal"
                    >
                      <span className="min-w-0 flex-1 text-sm">{h.title}</span>
                      <span className="shrink-0 text-xs text-muted-foreground">{TAB_NAME[h.tab]}</span>
                      <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        <Tabs value={activeTab} onValueChange={chooseTab} className={searching ? "hidden" : "flex-1 flex flex-col min-h-0"}>
          {/* Na telefonie same nazwy (ikona bez podpisu nie mówi, co jest w zakładce). */}
          {/* Telefon: sześć zakładek w dwóch rzędach po trzy — w jednym nie mieszczą się podpisy. Kolumny od długości nazwy, nie po równo: „Powiadomienia” wychodziły z pola. */}
          <TabsList className="mb-3 grid grid-cols-[repeat(3,auto)] gap-1 w-full h-auto sm:grid-cols-[repeat(6,auto)]">
            {SETTINGS_TABS.map((tab) => {
              const Icon = TAB_ICON[tab];
              return <TabsTrigger key={tab} value={tab} className={TAB}><Icon className="hidden sm:block size-3.5" aria-hidden /><span>{TAB_NAME[tab]}</span></TabsTrigger>;
            })}
          </TabsList>

          {/* -mx-1 px-1: pierścień zaznaczenia przy lewej krawędzi nie jest przycinany. Odstęp od kart jest nad
              kontenerem (`mb-3` listy), nie w nim: górny `padding` przewijania zostawiał szczelinę nad przyklejonym
              paskiem sekcji, w której prześwitywała przewijana treść. */}
          <div ref={scrollRef} className="flex-1 overflow-y-auto -mx-1 px-1">
            <TabsContent value="appearance" className="mt-0">
              <AppearanceSettings />
            </TabsContent>

            <TabsContent value="general" className="mt-0">
              <GeneralSettings />
            </TabsContent>

            <TabsContent value="work" className="mt-0">
              <WorkSettings />
            </TabsContent>

            <TabsContent value="notifications" className="mt-0">
              <NotificationSettings />
            </TabsContent>

            <TabsContent value="backup" className="mt-0">
              <BackupSettings />
            </TabsContent>

            <TabsContent value="sync" className="mt-0">
              <Suspense fallback={<div data-settings-loading className="h-40 animate-pulse rounded-card bg-muted/40" aria-hidden />}>
                <SyncSettings prefillCode={joinPrefill} prefillV3={joinPrefillV3} />
              </Suspense>
              <div className="pt-4"><SyncFileSection /></div>
            </TabsContent>
          </div>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}
