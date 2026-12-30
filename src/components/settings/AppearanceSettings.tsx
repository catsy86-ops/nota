import { useEffect, useRef, useState } from "react";
import { Sun, Moon, Monitor, Clock, Zap, Accessibility, HardHat, CircleOff, Contrast, Bell, BriefcaseBusiness, CalendarRange, CalendarDays, Flower2, Highlighter, Inbox, Leaf, Minus, RotateCcw, Snowflake, Sparkles, Waves, Square, SquareRoundCorner, Squircle, StickyNote, History } from "lucide-react";
import { Select } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { buttonVariants } from "@/components/ui/button-variants";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { useViewPrefs, setViewPref, resetViewPrefs, changedViewPrefs, VIEW_PREF_LABELS, type Density, type Layout } from "@/lib/viewPrefs";
import { changeView } from "@/lib/viewChange";
import { useEffectsSettings } from "@/lib/effectsSettings";
import { useTheme, type ThemeMode } from "@/hooks/useTheme";
import { isMotionReduced, useMotionPref, type MotionMode } from "@/hooks/useMotionPref";
import { scrollToStartWithin } from "@/lib/scrollBehavior";
import { SEASON_META, useSeasonPref, type SeasonPref } from "@/lib/seasonTheme";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { AdvancedBlock, FoldedSection, Section, SettingsGroup, ToggleRow } from "./SettingsShared";
import { EffectsSettings } from "./EffectsSettings";
import { Segmented } from "@/components/ui/segmented";
import { SkinPicker } from "./SkinPicker";
import { AccentPicker } from "./AccentPicker";
import { CustomThemeControl } from "./CustomThemeControl";
import { FrameLookPicker } from "./FrameLookPicker";
import { GlowPicker } from "./GlowPicker";
import { FontPicker } from "./FontPicker";
import { setAppFont, useAppFont } from "@/lib/appFont";
import { TextSizeControl } from "./TextSizeControl";
import { SKIN_SCHEME } from "@/lib/skins";
import { trySkin } from "@/lib/skinTry";
import { NightSkinSettings } from "./NightSkinSettings";
import { AppearanceCode } from "./AppearanceCode";
import { setOled, useOled } from "@/lib/oled";
import { setSectionColors, useSectionColors, type SectionColors } from "@/lib/sectionColors";
import { setUiDensity, useUiDensity, type UiDensity } from "@/lib/uiDensity";
import { resetAppearance, applyAppearanceValues } from "@/lib/appearanceCode";
import { toastWithUndo } from "@/lib/undoToast";
import { setBackdrop, useBackdrop, type Backdrop } from "@/lib/backdrop";
import { setShape, useShape, type Shape } from "@/lib/shape";
import { setFrames, useFrames, type Frames } from "@/lib/frames";
import { BASE_SORTS } from "@/lib/sortOptions";
import { HIDEABLE_VIEWS, setViewHidden, useHiddenViews, type HideableView } from "@/lib/hiddenViews";
import { setBottomSlot, useBottomSlot, type BottomSlotView } from "@/lib/bottomSlot";
import { startViewStore, useStartView, type StartView } from "@/lib/startView";
import { learnShownStore } from "@/lib/study/learnShown";
import { useLearnShown, useLearnTrade } from "@/lib/study/tab";

const START_VIEW_OPTIONS: { value: StartView; label: string; Icon: typeof Bell }[] = [
  { value: "notes", label: "Notatki", Icon: StickyNote },
  { value: "today", label: "Dziś", Icon: CalendarDays },
  { value: "study", label: "Praca", Icon: HardHat },
  { value: "last", label: "Ostatni", Icon: History },
];

const BOTTOM_SLOT_OPTIONS: { value: BottomSlotView; label: string; Icon: typeof Bell }[] = [
  { value: "reminders", label: "Terminy", Icon: Bell },
  { value: "shifts", label: "Grafik", Icon: BriefcaseBusiness },
  { value: "study", label: "Praca", Icon: HardHat },
  { value: "calendar", label: "Kalendarz", Icon: CalendarRange },
  { value: "inbox", label: "Skrzynka", Icon: Inbox },
];
import { TodayCardsSettings } from "@/components/settings/TodayCardsSettings";

const HIDEABLE_LABELS: Record<HideableView, string> = {
  inbox: "Skrzynka",
  reminders: "Terminy",
  calendar: "Kalendarz",
  shifts: "Grafik",
  study: "Praca",
  debts: "Długi",
  cwiczenia: "Ćwiczenia",
  plans: "Plany",
};
import { useTodayCards } from "@/lib/todayCards";
import { SKIN_META } from "@/lib/skinGallery";
import { setSiteMode, useSiteMode, type SiteMode } from "@/lib/siteMode";
import { POWLOKA } from "@/lib/storage/names";
import { themeHoursStore } from "@/lib/themeHours";

const hoursField = "h-9 coarse:h-11 rounded-control border border-input bg-background px-2 text-sm text-foreground";

/** Q3.3: godziny jasnego przy „Według pory” (domyślnie 7:00–19:00). */
function ThemeHoursFields() {
  const h = themeHoursStore.use();
  return (
    <div className="mt-2 grid grid-cols-2 gap-2">
      <label className="flex flex-col gap-1 text-xs text-muted-foreground">
        Jasny od
        <input type="time" value={h.from} onChange={(e) => e.target.value && themeHoursStore.set({ ...h, from: e.target.value })} className={hoursField} />
      </label>
      <label className="flex flex-col gap-1 text-xs text-muted-foreground">
        do
        <input type="time" value={h.to} onChange={(e) => e.target.value && themeHoursStore.set({ ...h, to: e.target.value })} className={hoursField} />
      </label>
    </div>
  );
}

const themeOptions: { value: ThemeMode; label: string; Icon: typeof Sun }[] = [
  { value: "light", label: "Jasny", Icon: Sun },
  { value: "dark", label: "Ciemny", Icon: Moon },
  { value: "system", label: "System", Icon: Monitor },
  { value: "time", label: "Wg pory", Icon: Clock },
];

const siteOptions: { value: SiteMode; label: string; Icon: typeof Sun }[] = [
  { value: "off", label: "Wyłączony", Icon: CircleOff },
  { value: "on", label: "Włączony", Icon: HardHat },
  { value: "auto", label: "Automatycznie", Icon: Contrast },
];

const backdropOptions: { value: Backdrop; label: string; Icon: typeof Sun }[] = [
  { value: "full", label: "Pełne", Icon: Sparkles },
  { value: "quiet", label: "Ciche", Icon: Waves },
  { value: "plain", label: "Gładkie", Icon: Square },
];

const shapeOptions: { value: Shape; label: string; Icon: typeof Sun }[] = [
  { value: "sharp", label: "Ostry", Icon: Square },
  { value: "normal", label: "Zwykły", Icon: SquareRoundCorner },
  { value: "soft", label: "Miękki", Icon: Squircle },
];

const uiDensityOptions: { value: UiDensity; label: string; Icon: typeof Sun }[] = [
  { value: "compact", label: "Kompakt", Icon: Minus },
  { value: "normal", label: "Standard", Icon: Square },
  { value: "comfy", label: "Luźno", Icon: Sparkles },
];

const sectionOptions: { value: SectionColors; label: string; Icon: typeof Sun }[] = [
  { value: "subtle", label: "Subtelne", Icon: Minus },
  { value: "bold", label: "Wyraźne", Icon: Highlighter },
];

const framesOptions: { value: Frames; label: string; Icon: typeof Sun }[] = [
  { value: "soft", label: "Delikatne", Icon: Waves },
  { value: "normal", label: "Zwykłe", Icon: SquareRoundCorner },
  { value: "strong", label: "Wyraźne", Icon: Square },
];

const motionOptions: { value: MotionMode; label: string; Icon: typeof Sun }[] = [
  { value: "full", label: "Pełne", Icon: Zap },
  { value: "reduced", label: "Ograniczone", Icon: Accessibility },
  { value: "system", label: "System", Icon: Monitor },
];

/**
 * Części karty Wygląd — kolejność = kolejność na stronie. Plan motywów 2026-10-30 (1.1): „Szybko” to to,
 * co zmienia się często (styl, jasność, akcent, rozmiar tekstu, tryb budowa); reszta w zwiniętych „Zaawansowanych”.
 */
const APPEARANCE_GROUPS = [
  { id: "wyglad-szybko", label: "Szybko" },
  { id: "wyglad-zaawansowane", label: "Zaawansowane" },
  { id: "wyglad-uklad", label: "Układ" },
  { id: "wyglad-ruch", label: "Ruch" },
] as const;

const ADVANCED_KEY = POWLOKA.appearanceAdvanced;
const readAdvanced = () => { try { return localStorage.getItem(ADVANCED_KEY) === "1"; } catch { return false; } };

/** Pory roku: ikony zamiast emoji (spójnie z resztą Ustawień). */
const SEASON_ICON = { auto: CalendarDays, spring: Flower2, summer: Sun, autumn: Leaf, winter: Snowflake } as const;

/** Skok do grupy: przewinięcie karty i fokus na nagłówku (czytnik ekranu ogłasza, gdzie jest). */
function jumpTo(id: string) {
  const el = document.getElementById(id);
  if (!el) return;
  scrollToStartWithin(el, isMotionReduced() ? "auto" : "smooth");
  const heading = el.querySelector<HTMLElement>("h3");
  if (heading) { heading.tabIndex = -1; heading.focus({ preventScroll: true }); }
}

/** "Wygląd" tab: style (skin), brightness, motion, seasonal theme, grid layout/density/columns. */
export function AppearanceSettings() {
  const settings = useEffectsSettings();
  const prefs = useViewPrefs();
  const [resetOpen, setResetOpen] = useState(false);
  const [lookResetOpen, setLookResetOpen] = useState(false);
  const [advanced, setAdvancedState] = useState(readAdvanced);
  const setAdvanced = (on: boolean) => { setAdvancedState(on); try { localStorage.setItem(ADVANCED_KEY, on ? "1" : "0"); } catch { /* prywatne okno */ } };
  function resetLook() {
    const before = resetAppearance();
    toastWithUndo("Przywrócono domyślny wygląd", () => applyAppearanceValues(before, { replace: true }));
  }
  const { schemeMode, setMode: setThemeMode, skin } = useTheme();
  const skinScheme = SKIN_SCHEME[skin];
  const hiddenViews = useHiddenViews();
  const bottomSlot = useBottomSlot();
  const startView = useStartView();
  const learnShown = useLearnShown();
  const learnTrade = useLearnTrade();
  const siteMode = useSiteMode();
  const appFont = useAppFont();
  const backdrop = useBackdrop();
  const shape = useShape();
  const frames = useFrames();
  const { mode: motionMode, reduced: motionReduced, setMode: setMotionMode } = useMotionPref();
  const { pref: seasonPref, season: activeSeason, setPref: setSeasonPref } = useSeasonPref();
  const oled = useOled();
  const sectionColors = useSectionColors();
  const uiDensity = useUiDensity();
  const todayCards = useTodayCards();
  const cardsOn = [...todayCards.order, "personal" as const].filter((k) => todayCards[k]).length;
  const [noteView, setNoteView] = useState(false);
  // Przyklejony pasek części ma zmienną wysokość (zawija się na wąskim telefonie). Ta wysokość jako `scroll-padding-top` karty:
  // fokus z klawiatury i skok do grupy nie chowają już elementu pod paskiem (WCAG 2.4.11).
  const stickyRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = stickyRef.current;
    let scroller = el?.parentElement ?? null;
    while (scroller && !/(auto|scroll)/.test(getComputedStyle(scroller).overflowY)) scroller = scroller.parentElement;
    if (!el || !scroller || typeof ResizeObserver === "undefined") return;
    const target = scroller;
    const ro = new ResizeObserver(() => { target.style.scrollPaddingTop = `${el.offsetHeight}px`; });
    ro.observe(el);
    return () => { ro.disconnect(); target.style.scrollPaddingTop = ""; };
  }, []);

  return (
    <div className="space-y-8">
      {/* Pasek skoku do grup (plan motywów 3.4): przyklejony u góry przewijanej karty. Kontener przewijania
          nie ma górnego odstępu (jest nad nim, w `SettingsDialog`), więc `top-0` nie zostawia szczeliny. */}
      <div ref={stickyRef} className="sticky top-0 z-sticky -mx-1 bg-background px-1 pb-2 pt-1.5">
      {/* C3: zwykłe odnośniki, nie pigułki — drugi rząd „zakładek” pod zakładkami Ustawień mylił poziomy. Cztery nazwy mieszczą się w jednym rzędzie od 320 px. */}
      <nav aria-label="Części Wyglądu" className="flex justify-between gap-2 border-b border-border sm:justify-start sm:gap-6">
        {APPEARANCE_GROUPS.map((g) => (
          <a
            key={g.id}
            href={`#${g.id}`}
            onClick={(e) => {
              e.preventDefault();
              if (g.id === "wyglad-zaawansowane" && !advanced) { setAdvanced(true); window.requestAnimationFrame(() => jumpTo(g.id)); }
              else jumpTo(g.id);
            }}
            className="pressable inline-flex min-w-11 items-center justify-center whitespace-nowrap rounded-control px-1 py-1.5 text-sm font-medium text-muted-foreground underline-offset-4 hover:text-foreground hover:underline focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring coarse:min-h-11"
          >{g.label}</a>
        ))}
      </nav>
      </div>

      <SettingsGroup id="wyglad-szybko" title="Szybko">
        <Section title="Galeria stylów">
          <SkinPicker value={skin} onChange={trySkin} />
        </Section>

        <Section title="Jasność">
          <Segmented label="Jasność" options={themeOptions} value={schemeMode} onChange={setThemeMode} />
          {schemeMode === "time" && <ThemeHoursFields />}
          <p className="ui-hint mt-1.5">
            {schemeMode === "time"
              ? "Jasny w podanych godzinach, ciemny poza nimi — zmienia się sam, bez lokalizacji."
              : skin !== "zeszyt"
              ? `Każdy styl pamięta własną jasność. ${SKIN_META[skin].label} powstał jako ${skinScheme === "dark" ? "ciemny" : "jasny"}.`
              : schemeMode === "system"
                ? "Motyw dopasowuje się do ustawień Twojego systemu."
                : schemeMode === "dark"
                  ? "Ciemny tryb ułatwia pracę wieczorem."
                  : "Klasyczny jasny tryb."}
          </p>
        </Section>

        <Section title="Akcent">
          <AccentPicker skin={skin} />
        </Section>

        <Section title="Rozmiar tekstu">
          <TextSizeControl />
        </Section>

        <Section title="Tryb budowa: większy tekst i przyciski">
          <Segmented label="Tryb budowa" options={siteOptions} value={siteMode} onChange={setSiteMode} />
          <p className="ui-hint mt-1.5">
            {siteMode === "auto"
              ? "Włącza się, gdy system prosi o większy kontrast."
              : "Do pracy w rękawicach i w słońcu: większy tekst i przyciski, mocniejszy kontrast, gładkie tło, dłuższe „Cofnij”."}
          </p>
        </Section>
      </SettingsGroup>

      <SettingsGroup id="wyglad-zaawansowane" title="Zaawansowane">
        <AdvancedBlock id="wyglad-zaawansowane-tresc" contents="kształt, ramki, poświata, tło, styl na noc, pora roku, krój, własny styl, kod wyglądu" open={advanced} onOpenChange={setAdvanced} className="-mt-2">
        <Section title="Kształt">
          <Segmented label="Kształt" options={shapeOptions} value={shape} onChange={setShape} />
          <p className="ui-hint mt-1.5">Zaokrąglenie przycisków, pól, kafli i okien w każdym stylu.</p>
        </Section>

        <Section title="Ramki">
          <Segmented label="Ramki" options={framesOptions} value={frames} onChange={setFrames} />
          <p className="ui-hint mt-1.5">Jak mocno widać krawędzie kart i podziałów. Delikatne — prawie niewidoczne; Wyraźne — pełny kolor stylu.</p>
          <div className="mt-4">
            <FrameLookPicker />
          </div>
        </Section>

        <Section title="Poświata">
          <GlowPicker />
        </Section>

        <Section title="Tło">
          <Segmented label="Tło" options={backdropOptions} value={backdrop} onChange={setBackdrop} />
          <p className="ui-hint mt-1.5">
            {backdrop === "full"
              ? "Tło stylu z ozdobami i ruchem."
              : backdrop === "quiet"
                ? "Ruch tła stoi, ozdoby są przygaszone. Krótki efekt zapisu zostaje."
                : "Sam kolor tła, bez kratki i ozdób."}
          </p>
        </Section>

        <Section title="Kolory działów">
          <Segmented label="Kolory działów" options={sectionOptions} value={sectionColors} onChange={setSectionColors} />
          <p className="ui-hint mt-1.5">Kreska pod nagłówkiem każdego działu w jego kolorze. Subtelne — cienka, stonowana; Wyraźne — grubsza i pełna.</p>
        </Section>
        <ToggleRow label="Czarne tło w ciemnym (OLED)" desc={oled ? "Czarne tło — mniej prądu na ekranie OLED, mocniejszy kontrast na słońcu" : "Tło jak w stylu"} checked={oled} onCheck={setOled} />
        <Section title="Styl na noc">
          <NightSkinSettings skin={skin} />
        </Section>

        <Section title="Styl pory roku">
          <div className="grid grid-cols-5 gap-2">
            {(["auto", "spring", "summer", "autumn", "winter"] as SeasonPref[]).map((s) => {
              const label = s === "auto" ? "Auto" : SEASON_META[s].label;
              const Icon = SEASON_ICON[s];
              const active = seasonPref === s;
              return (
                <button
                  key={s}
                  onClick={() => setSeasonPref(s)}
                  aria-pressed={active}
                  className={cn(
                    "flex flex-col items-center justify-center gap-1 py-3 rounded-card border text-xs font-semibold transition-colors",
                    active
                      ? "border-primary bg-primary/10 text-primary-ink"
                      : "border-border/60 bg-muted/30 text-muted-foreground hover:bg-muted/60"
                  )}
                >
                  <Icon className="size-5" aria-hidden />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>
          <p className="ui-hint mt-1.5">
            {skin !== "zeszyt"
              ? `W stylu ${SKIN_META[skin].label} pora roku dodaje tylko delikatne plamy światła na tle; kolory i poświata zostają w barwach stylu.`
              : seasonPref === "auto"
                ? settings.seasonalTheme
                  ? `Dopasowany do daty (teraz: ${SEASON_META[activeSeason].label.toLowerCase()}). Tło papieru i akcenty.`
                  : "Auto działa, gdy „Motyw sezonowy” jest włączony niżej, w części Ruch. Wybrana pora działa od razu."
                : `Wymuszona kolorystyka: ${SEASON_META[activeSeason].label.toLowerCase()}. Tło papieru i akcenty.`}
          </p>
        </Section>

        <Section title="Kod wyglądu">
          <AppearanceCode />
        </Section>
        <Section title="Krój tekstu">
          <FontPicker value={appFont} onChange={setAppFont} />
          {skinScheme && appFont !== "default" && (
            <p className="ui-hint mt-1.5">Nagłówki zostają w kroju stylu {SKIN_META[skin].label}.</p>
          )}
        </Section>

        <Section title="Własny styl (eksperyment)">
          <CustomThemeControl />
        </Section>

        <Section title="Gęstość interfejsu (komputer)">
          <Segmented label="Gęstość interfejsu" options={uiDensityOptions} value={uiDensity} onChange={setUiDensity} />
          <p className="ui-hint mt-1.5">Odstępy i wysokości w całej aplikacji. Działa przy myszy i klawiaturze; na telefonie cele dotyku zostają bez zmian.</p>
        </Section>
        </AdvancedBlock>
        <Button variant="outline" size="sm" onClick={() => setLookResetOpen(true)}>
          <RotateCcw className="size-4" aria-hidden />Przywróć domyślny wygląd
        </Button>
      </SettingsGroup>

      <SettingsGroup id="wyglad-uklad" title="Układ">
        <FoldedSection id="wyglad-dzialy-tresc" title="Działy na pasku" state={`widoczne ${HIDEABLE_VIEWS.length - hiddenViews.length} z ${HIDEABLE_VIEWS.length}`} description="Ukryty dział znika z paska, z „Więcej” i z palety. Dane zostają, a adres działa dalej. Notatki, Dziś, Archiwum i Kosz są zawsze widoczne.">
          {HIDEABLE_VIEWS.map((v) => (
            <ToggleRow key={v} label={HIDEABLE_LABELS[v]} desc={hiddenViews.includes(v) ? "Ukryty" : "Widoczny"} checked={!hiddenViews.includes(v)} onCheck={(on) => setViewHidden(v, !on)} />
          ))}
          {/* D-2: Nauka to zakładka Pracy, nie dział — osobny przełącznik; chowa też licznik tematów i powtórki na Dziś. */}
          <ToggleRow label="Nauka (zakładka Pracy)" desc={!learnTrade ? "Materiał jest o hydraulice — włącz branżę Hydraulik w Ustawieniach → Praca" : learnShown ? "Widoczna" : "Ukryta — postęp i pytania zostają"} checked={learnShown} disabled={!learnTrade} onCheck={(on) => learnShownStore.set(on)} />
        </FoldedSection>

        <Section title="Otwieraj na" description="Dział po otwarciu aplikacji z ikony i po 4 h przerwy. „Ostatni” — w zainstalowanej aplikacji ten, który był otwarty ostatnio, a po 4 h Dziś. Linki i skróty prowadzą tam, dokąd wskazują.">
          <Segmented label="Dział po otwarciu aplikacji" options={START_VIEW_OPTIONS} value={startView} onChange={(v) => startViewStore.set(v)} />
        </Section>

        <Section title="Dolny pasek" description="Prawa pozycja obok „+”. Wybór zapisuje się na tym urządzeniu.">
          <Segmented label="Czwarta pozycja dolnego paska" className="max-sm:grid-cols-3!" options={BOTTOM_SLOT_OPTIONS} value={bottomSlot} onChange={(v) => setBottomSlot(v)} />
        </Section>

        <FoldedSection id="wyglad-dzis-tresc" title="Karty na Dziś" state={`włączone ${cardsOn} z ${todayCards.order.length + 1}`} description="Zapisuje się tylko na tym urządzeniu, więc telefon i komputer mogą mieć inne karty i inną kolejność. Karta bez treści i tak się nie pokazuje.">
          <TodayCardsSettings />
        </FoldedSection>

        <AdvancedBlock id="wyglad-widok-tresc" contents="widok notatek: układ, sortowanie, gęstość, kolumny, czas czytania, backlinki" open={noteView} onOpenChange={setNoteView}>
        <Section title="Domyślny układ siatki">
          <div className="grid grid-cols-3 gap-2">
            {(["masonry", "grid", "list", "board", "table", "gallery"] as Layout[]).map((l) => (
              <button
                key={l}
                onClick={() => changeView(() => setViewPref("layout", l))}
                aria-pressed={prefs.layout === l}
                className={cn(
                  "p-3 rounded-card border text-xs font-medium transition-colors capitalize",
                  prefs.layout === l ? "border-primary bg-primary/10 text-primary-ink" : "border-border/60 bg-muted/30 text-muted-foreground hover:bg-muted/60"
                )}
              >{l === "masonry" ? "Mozaika" : l === "grid" ? "Siatka" : l === "list" ? "Lista" : l === "board" ? "Tablica" : l === "table" ? "Tabela" : "Galeria"}</button>
            ))}
          </div>
        </Section>

        <Section title="Domyślne sortowanie i grupowanie">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <label className="flex flex-col gap-1 text-xs text-muted-foreground">
              Sortuj wg
              <Select
                value={prefs.sortKey}
                onChange={(e) => changeView(() => setViewPref("sortKey", e.target.value as typeof prefs.sortKey))}
                size="sm"
              >
                {BASE_SORTS.map((s) => <option key={s.v} value={s.v}>{s.label}</option>)}
              </Select>
            </label>
            <div className="flex flex-col gap-1 text-xs text-muted-foreground">
              <span aria-hidden>Grupuj wg</span>
              {/* U5.3: cztery wybory — przełącznik zamiast listy rozwijanej. */}
              <Segmented label="Grupuj wg" value={prefs.groupBy} onChange={(v) => changeView(() => setViewPref("groupBy", v))}
                options={[{ value: "none", label: "Brak" }, { value: "date", label: "Data" }, { value: "label", label: "Etykieta" }, { value: "folder", label: "Folder" }]} />
            </div>
          </div>
          <p className="ui-hint mt-1.5">Ustawienie startowe widoku. Własne pola notatek sortuje się w widoku.</p>
        </Section>

        <Section title="Gęstość">
          <div className="grid grid-cols-3 gap-2">
            {(["compact", "cozy", "comfy"] as Density[]).map((d) => (
              <button
                key={d}
                onClick={() => changeView(() => setViewPref("density", d))}
                aria-pressed={prefs.density === d}
                className={cn(
                  "p-3 rounded-card border text-xs font-medium transition-colors",
                  prefs.density === d ? "border-primary bg-primary/10 text-primary-ink" : "border-border/60 bg-muted/30 text-muted-foreground hover:bg-muted/60"
                )}
              >{d === "compact" ? "Kompakt" : d === "cozy" ? "Komfort" : "Luźno"}</button>
            ))}
          </div>
        </Section>

        <Section title={`Liczba kolumn ${prefs.autoColumns ? "(auto)" : `(${prefs.columns})`}`}>
          <div className="flex items-center gap-2">
            <button
              onClick={() => changeView(() => setViewPref("autoColumns", true))}
              aria-pressed={prefs.autoColumns}
              className={cn("flex-1 px-3 py-2 rounded-card border text-xs font-medium",
                prefs.autoColumns ? "border-primary bg-primary/10 text-primary-ink" : "border-border/60 bg-muted/30 text-muted-foreground hover:bg-muted/60")}
            >Auto (responsywne)</button>
            {[1, 2, 3, 4].map((c) => (
              <button
                key={c}
                onClick={() => changeView(() => { setViewPref("autoColumns", false); setViewPref("columns", c); })}
                aria-pressed={!prefs.autoColumns && prefs.columns === c}
                className={cn("size-10 coarse:size-11 rounded-card border text-sm font-bold",
                  !prefs.autoColumns && prefs.columns === c ? "border-primary bg-primary/10 text-primary-ink" : "border-border/60 bg-muted/30 text-muted-foreground hover:bg-muted/60")}
              >{c}</button>
            ))}
          </div>
        </Section>

        <ToggleRow
          label="Pokaż czas czytania"
          desc="Dodaje szacowany czas czytania do każdej notatki."
          checked={prefs.showReadingTime}
          onCheck={(v) => setViewPref("showReadingTime", v)}
        />
        <ToggleRow
          label="Pokaż backlinki"
          desc="W trybie prezentacji wyświetla notatki linkujące do bieżącej."
          checked={prefs.showBacklinks}
          onCheck={(v) => setViewPref("showBacklinks", v)}
        />
        </AdvancedBlock>

        <Button variant="ghost" size="sm" disabled={changedViewPrefs().length === 0} onClick={() => setResetOpen(true)}>
          Przywróć domyślne
        </Button>
      </SettingsGroup>

      <SettingsGroup id="wyglad-ruch" title="Ruch">
        <Section title="Ruch i animacje">
          <Segmented label="Ruch i animacje" options={motionOptions} value={motionMode} onChange={setMotionMode} />
          <p className="ui-hint mt-1.5">
            {motionMode === "system"
              ? `Zgodnie z ustawieniem systemu (teraz: ${motionReduced ? "ograniczony ruch" : "pełne animacje"}).`
              : motionMode === "reduced"
                ? "Animacje, przejścia i efekty ruchu są wyłączone."
                : "Wszystkie animacje włączone, łącznie z ruchomym tłem."}
          </p>
        </Section>

        <EffectsSettings />
      </SettingsGroup>

      <AlertDialog open={lookResetOpen} onOpenChange={setLookResetOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Przywrócić domyślny wygląd?</AlertDialogTitle>
            <AlertDialogDescription>
              Wrócą: styl Zeszyt, jasność, akcent, kształt, ramki, poświata, tło, krój i rozmiar tekstu, styl na noc,
              pora roku, tryb budowa i ruch. Notatki, układ widoku i efekty zostają. Zmianę cofniesz z komunikatu.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Anuluj</AlertDialogCancel>
            <AlertDialogAction onClick={resetLook}>Przywróć</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Reset kasuje ustawienia widoku, nie tylko wygląd — dlatego potwierdzenie mówi, co dokładnie wróci do domyślnych. */}
      <AlertDialog open={resetOpen} onOpenChange={setResetOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Przywrócić domyślne ustawienia widoku?</AlertDialogTitle>
            <AlertDialogDescription>
              Zmienią się: {changedViewPrefs().map((k) => VIEW_PREF_LABELS[k]).join(", ") || "nic — wszystko już jest domyślne"}.
              Nie zmienią się: styl, krój tekstu, tryb ruchu, styl sezonowy, efekty, potwierdzenia, sync, sejf i powiadomienia push.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Anuluj</AlertDialogCancel>
            <AlertDialogAction className={buttonVariants({ variant: "destructive" })} onClick={() => { resetViewPrefs(); toast.success("Przywrócono domyślne ustawienia widoku"); }}>
              Przywróć domyślne
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
