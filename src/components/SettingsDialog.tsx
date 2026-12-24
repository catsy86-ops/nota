import { useEffect, useRef, useState, Suspense } from "react";
import { lazyPart } from "@/lib/lazyOptional";
import { useSearchParams } from "react-router-dom";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { readViewMemory, writeViewMemory } from "@/lib/viewMemory";
import { Settings, LayoutGrid, Pencil, Database, Wifi } from "lucide-react";
import { AppearanceSettings } from "@/components/settings/AppearanceSettings";
import { GeneralSettings } from "@/components/settings/GeneralSettings";
import { BackupSettings } from "@/components/settings/BackupSettings";
import { consumeRequestedSettingsSection, consumeRequestedSettingsTab, peekRequestedSettingsTab, settingsTabFromParam, SETTINGS_PARAM } from "@/lib/settingsDeepLink";
import { isMotionReduced } from "@/hooks/useMotionPref";
import { scrollToStartWithin } from "@/lib/scrollBehavior";
import { SyncFileSection } from "@/components/settings/SyncFileSection";
import { clearPairFromLocation, pairCodeFromLocation, pairTextIsV3 } from "@/lib/pairLink";
import { useLatestRef } from "@/hooks/useLatestRef";
import { onSettingsOpenPath, openAppPath } from "@/lib/settingsOpenPath";
import { isNativeShell } from "@/lib/native/platform";

// qrcode.react (used only here, for device pairing) kept out of the eager
// main bundle — TabsContent below only mounts this once the Sync tab is active.
const SyncSettings = lazyPart(() => import("@/components/SyncSettings").then((m) => ({ default: m.SyncSettings })));

interface SettingsDialogProps {
  open: boolean;
  onOpenChange: (v: boolean) => void;
}

const SETTINGS_TABS = ["appearance", "general", "backup", "sync"] as const;
/** Zakładka: na telefonie mały tekst i cel dotyku co najmniej 44 px w obu kierunkach. */
const TAB = "gap-1.5 max-sm:min-w-[44px] max-sm:px-1 max-sm:text-xs max-sm:whitespace-normal";

export function SettingsDialog({ open, onOpenChange }: SettingsDialogProps) {
  const [searchParams, setSearchParams] = useSearchParams();
  // Plan 3.6: otwiera się na ostatniej zakładce wybranej przez użytkownika (link z parametrem ma pierwszeństwo).
  // Zamówiona karta: tu tylko podgląd, zużywa ją efekt niżej (inicjalizator może się wykonać dwa razy).
  const [activeTab, setActiveTab] = useState<string>(() => peekRequestedSettingsTab() ?? readViewMemory("settingsTab", SETTINGS_TABS, "appearance"));
  // Zmiana karty zaczyna od góry — dawniej zostawało przewinięcie poprzedniej (np. „Ogólne” od razu przy Skrótach).
  const scrollRef = useRef<HTMLDivElement>(null);
  // C4: wiersz historii powiadomień otwiera adres — jak „Ostatnie akcje”: najpierw zamknięcie, potem przejście.
  const closeRef = useLatestRef(onOpenChange);
  useEffect(() => onSettingsOpenPath((url) => {
    closeRef.current(false);
    openAppPath(url);
  }), [closeRef]);
  const chooseTab = (tab: string) => {
    setActiveTab(tab);
    writeViewMemory("settingsTab", tab);
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
  };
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
    let tries = 0;
    let timer = 0;
    const find = () => {
      if (section.expand) scrollRef.current?.querySelector<HTMLElement>(`[aria-controls="${section.expand}"][aria-expanded="false"]`)?.click();
      const heading = [...(scrollRef.current?.querySelectorAll<HTMLElement>("h2, h3, h4") ?? [])].find((h) => h.textContent?.trim() === section.title);
      if (!heading) { if (++tries < 20) timer = window.setTimeout(find, 50); return; }
      const card = heading.closest<HTMLElement>("section") ?? heading;
      scrollToStartWithin(card, isMotionReduced() ? "auto" : "smooth");
      card.classList.add("note-flash");
      // Osobny licznik: zdjęcie podświetlenia musi się wykonać także po zamknięciu okna.
      window.setTimeout(() => card.classList.remove("note-flash"), 1600);
    };
    timer = window.setTimeout(find, 0);
    return () => window.clearTimeout(timer);
  }, [open]);

  // Link ?settings=<karta> otwiera Ustawienia na tej karcie (faza 3c); parametr znika z adresu.
  useEffect(() => {
    const tab = settingsTabFromParam(searchParams.get(SETTINGS_PARAM));
    if (!tab) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- żądanie z adresu albo z innego modułu (zewnętrzne źródło), odczytywane raz przy otwarciu
    setActiveTab(tab);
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
    onOpenChange?.(true);
    // Kod jest we fragmencie (`#pair=`) albo, w starych linkach, w zapytaniu.
    const next = new URLSearchParams(searchParams);
    next.delete("pair");
    setSearchParams(next, { replace: true });
    clearPairFromLocation();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- tylko zmiana adresu; `onOpenChange` i `setSearchParams` nie mają wyzwalać efektu ponownie
  }, [searchParams]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {/* Stała wysokość: okno nie skacze przy zmianie zakładki. Na telefonie pełny ekran. */}
      {/* `overflow-clip`, nie `hidden`: okno `hidden` da się przewinąć z kodu i fokusem (scrollIntoView, Tab do pola niżej),
          a wtedy nagłówek „Ustawienia” uciekał w górę, zostawiając pusty pas na dole ekranu telefonu. */}
      <DialogContent className="h-[calc(100dvh-var(--kb-inset,0px))] max-h-none max-sm:max-w-none rounded-none border-0 pt-[max(1.5rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:h-[min(88dvh,44rem)] sm:max-w-2xl sm:rounded-card sm:border sm:py-6 overflow-clip flex flex-col">
        <DialogHeader className="text-left">
          <DialogTitle className="flex items-center gap-2">
            <Settings className="size-5 text-primary-ink" />
            Ustawienia
          </DialogTitle>
          <DialogDescription>Zmiany zapisują się od razu {isNativeShell() ? "w tej aplikacji" : "w tej przeglądarce"}. Sync i kopia przenoszą dane na inne urządzenia.</DialogDescription>
        </DialogHeader>

        <Tabs value={activeTab} onValueChange={chooseTab} className="flex-1 flex flex-col min-h-0">
          {/* Na telefonie same nazwy (ikona bez podpisu nie mówi, co jest w zakładce). */}
          {/* Telefon: kolumny od długości nazwy, nie po równo — w równych „Kopia i dane” wychodziła poza swoje pole i stykała się
              z wybraną zakładką obok. Wolne miejsce dzieli się po równo, więc odstępy między nazwami są jednakowe. */}
          <TabsList className="mb-3 grid grid-cols-4 max-sm:grid-cols-[repeat(4,auto)] max-sm:justify-stretch max-sm:gap-1 w-full h-auto">
            <TabsTrigger value="appearance" className={TAB}><LayoutGrid className="hidden sm:block size-3.5" aria-hidden /><span>Wygląd</span></TabsTrigger>
            <TabsTrigger value="general" className={TAB}><Pencil className="hidden sm:block size-3.5" aria-hidden /><span>Ogólne</span></TabsTrigger>
            {/* Przy bardzo dużym tekście „Kopia i dane” się zawija — zakładka nie ma mieć stałej wysokości na jeden wiersz. */}
            <TabsTrigger value="backup" className={TAB}><Database className="hidden sm:block size-3.5" aria-hidden /><span>Kopia i dane</span></TabsTrigger>
            <TabsTrigger value="sync" className={TAB}><Wifi className="hidden sm:block size-3.5" aria-hidden /><span>Sync</span></TabsTrigger>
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

            <TabsContent value="backup" className="mt-0">
              <BackupSettings />
            </TabsContent>

            <TabsContent value="sync" className="mt-0">
              <Suspense fallback={<div className="h-40 animate-pulse rounded-card bg-muted/40" aria-hidden />}>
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
