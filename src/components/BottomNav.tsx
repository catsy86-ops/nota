import { useNewApk } from "@/lib/native/apkNews";
import { useLongPress } from "@/hooks/useLongPress";
import { openQuickPresets } from "@/lib/quickPresets";
import { forwardRef, useEffect, useRef, useState } from "react";
import { m as motion, LayoutGroup } from "framer-motion";
import { Ruler, StickyNote, CalendarDays, Plus, Ellipsis, Archive, Trash, FolderOpen, Tag, Settings as SettingsIcon, Info, Bell, CircleQuestionMark, RotateCcwClock, CalendarRange, BriefcaseBusiness, HardHat, HandCoins, Dumbbell, Inbox, Moon, Sun, FileDown, Bookmark, ListChecks, Mic, ImagePlus, PenTool, Search, Shapes } from "lucide-react";
import { useFeatureFlags } from "@/lib/featureFlags";
import { toast } from "sonner";
import { haptic } from "@/lib/haptics";
import { openJournalSheet, requestVoiceOnOpen } from "@/lib/study/entrySheet";
import type { ComposerAction } from "@/components/AddNoteBar";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { InstallAppButton } from "@/components/InstallAppButton";
import { ApkDownloadButton } from "@/components/ApkDownloadButton";
import { ImportExportMenu } from "@/components/ImportExportMenu";
import { cn } from "@/lib/utils";
import { sectionIconClass } from "@/lib/sections";
import { FittingIcon } from "@/components/skins/FittingIcon";
import { spring } from "@/lib/motion";
import { useMotionPref } from "@/hooks/useMotionPref";
import { useBump } from "@/hooks/useBump";
import { useSavedFilters, sameQuery } from "@/lib/savedFilters";
import { preloadView } from "@/lib/viewPreload";
import { orderByRecent, readLastQuick, writeLastQuick, type QuickKind } from "@/lib/fabRecent";

import type { View } from "@/hooks/useFilteredNotes";
import { isViewShown, useHiddenViews } from "@/lib/hiddenViews";
import { BOTTOM_SLOT_VIEWS, useBottomSlot, type BottomSlotView } from "@/lib/bottomSlot";

interface BottomNavProps {
  view: View;
  onGo: (v: View) => void;
  /** Bez argumentu: zwykła notatka. Z argumentem: edytor od razu robi to, co wybrano. */
  onNew: (action?: ComposerAction) => void;
  onOpenSettings: () => void;
  onOpenActions?: () => void;
  trashCount?: number;
  /** Liczba notatek do posortowania (licznik przy Skrzynce w menu „Więcej”). */
  inboxCount?: number;
  dark?: boolean;
  onToggleTheme?: () => void;
  /** Import z JSON — eksport i import są na telefonie tutaj, nie w nagłówku. */
  onImport?: () => void;
  /** Zapisane filtry w arkuszu „Więcej”: kafel ustawia widok Notatki z tym zapytaniem. */
  onGoFilter?: (query: string) => void;
  search?: string;
}

import { POWLOKA, SIGNALS } from "@/lib/storage/names";

const slots = [
  { key: "notes" as View, label: "Notatki", Icon: StickyNote },
  { key: "today" as View, label: "Dziś", Icon: CalendarDays },
] as const;

const SLOT_META: Record<BottomSlotView, { label: string; Icon: typeof Bell }> = {
  reminders: { label: "Terminy", Icon: Bell },
  shifts: { label: "Grafik", Icon: BriefcaseBusiness },
  study: { label: "Praca", Icon: HardHat },
  calendar: { label: "Kalendarz", Icon: CalendarRange },
  inbox: { label: "Skrzynka", Icon: Inbox },
};

// Prawa pozycja (2.3): wybór z Ustawień, domyślnie Terminy.

/** Działy z arkusza „Więcej”: piąty przycisk pokazuje bieżący z nich (plan wyglądu, Faza 6, D-W2). */
const MORE_META: Partial<Record<View, { label: string; Icon: typeof Bell }>> = {
  inbox: { label: "Skrzynka", Icon: Inbox },
  archive: { label: "Archiwum", Icon: Archive },
  trash: { label: "Kosz", Icon: Trash },
  reminders: { label: "Terminy", Icon: Bell },
  calendar: { label: "Kalendarz", Icon: CalendarRange },
  shifts: { label: "Grafik", Icon: BriefcaseBusiness },
  study: { label: "Praca", Icon: HardHat },
  plans: { label: "Plany", Icon: Ruler },
  debts: { label: "Długi", Icon: HandCoins },
  cwiczenia: { label: "Ćwiczenia", Icon: Dumbbell },
  canvas: { label: "Kanwa", Icon: Shapes },
  folder: { label: "Folder", Icon: FolderOpen },
  label: { label: "Etykieta", Icon: Tag },
};

export function BottomNav({ view, onGo, onNew, onOpenSettings, onOpenActions, trashCount = 0, inboxCount = 0, dark = false, onToggleTheme, onImport, onGoFilter, search = "" }: BottomNavProps) {
  const { filters } = useSavedFilters();
  const canvasOn = useFeatureFlags().canvasBoard;
  const [moreOpen, setMoreOpen] = useState(false);
  const newApk = useNewApk();
  // Przytrzymanie „Tryb ciemny” → szybkie zestawy wyglądu (plan motywów 1.3).
  // Okienko dopiero po zamknięciu arkusza: arkusz oddaje fokus „Więcej”, a fokus poza okienkiem by je zamknął.
  const themePress = useLongPress(() => { setMoreOpen(false); window.setTimeout(openQuickPresets, 320); });
  const hiddenViews = useHiddenViews();
  const chosenSlot = useBottomSlot();
  // Ukryty dział nie stoi na pasku: jego miejsce bierze pierwszy widoczny z listy (`undefined`, gdy ukryto wszystkie).
  const bottomSlot: BottomSlotView | undefined = isViewShown(hiddenViews, chosenSlot) ? chosenSlot : BOTTOM_SLOT_VIEWS.find((v) => isViewShown(hiddenViews, v));
  // Długie przytrzymanie „+” otwiera arkusz „Nowa”: lista, dyktowanie, zdjęcie, rysunek.
  const [quickOpen, setQuickOpen] = useState(false);
  // F1.3: ostatnio wybrany rodzaj z arkusza „Nowa” (wraca na górę i dostaje odznakę).
  const [lastQuick, setLastQuick] = useState<QuickKind | null>(readLastQuick);
  // F1.4: na liście notatek „+” chowa się przy przewijaniu w dół i wraca przy przewijaniu w górę.
  // Poza Notatkami „+” zawsze widoczny — wartość wyliczana w renderze, nie zerowana w efekcie.
  const [fabScrolledAway, setFabHidden] = useState(false);
  const fabHidden = view === "notes" && fabScrolledAway;
  useEffect(() => {
    if (view !== "notes") return;
    let last = window.scrollY;
    let run = 0; // przesunięcie w bieżącym kierunku; zmiana kierunku je zeruje
    const onScroll = () => {
      const y = window.scrollY;
      const d = y - last;
      last = y;
      if (y < 80) { run = 0; setFabHidden(false); return; }
      if (Math.sign(d) !== Math.sign(run)) run = 0;
      run += d;
      if (run > 24) setFabHidden(true);
      else if (run < -12) setFabHidden(false);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => { window.removeEventListener("scroll", onScroll); setFabHidden(false); };
  }, [view]);
  const pressTimer = useRef<number | undefined>(undefined);
  // F1.1: pierścień postępu wokół „+” w trakcie przytrzymania (animacja CSS `fab-ring`, 420 ms).
  const [pressing, setPressing] = useState(false);
  const longPressed = useRef(false);
  const canDictate = typeof window !== "undefined" && ("SpeechRecognition" in window || "webkitSpeechRecognition" in window);
  const startPress = () => {
    longPressed.current = false;
    window.clearTimeout(pressTimer.current);
    setPressing(true);
    pressTimer.current = window.setTimeout(() => {
      longPressed.current = true;
      setPressing(false);
      haptic("tap");
      // D-3: w Pracy przytrzymanie to wpis głosem (druga codzienna czynność); arkusz „Nowa” zostaje poza Pracą.
      if (view === "study") { requestVoiceOnOpen(); openJournalSheet(); return; }
      setQuickOpen(true);
    }, 420);
  };
  const cancelPress = () => {
    window.clearTimeout(pressTimer.current);
    setPressing(false);
  };
  // Podpowiedź o przytrzymaniu „+” — raz, po pierwszym stuknięciu, ale dopiero gdy edytor się zamknie:
  // nad otwartym edytorem zasłaniała podpowiedzi pod treścią (tag, przypomnienie).
  const hintOnce = () => {
    try {
      if (localStorage.getItem(POWLOKA.fabHint)) return;
      localStorage.setItem(POWLOKA.fabHint, "1");
    } catch { return; /* brak localStorage — bez podpowiedzi */ }
    const editorOpen = () => !!document.querySelector("[role='dialog'][aria-label='Nowa notatka']");
    const start = Date.now();
    let seen = false;
    const timer = window.setInterval(() => {
      const age = Date.now() - start;
      if (editorOpen()) { seen = true; if (age < 10 * 60_000) return; }
      else if (!seen && age < 3000) return; // edytor jeszcze się otwiera
      window.clearInterval(timer);
      if (age < 10 * 60_000) toast("Przytrzymaj „+”, by od razu dodać listę, zdjęcie, rysunek albo dyktować", { duration: 6000 });
    }, 500);
  };
  // Każde dotknięcie „+” obraca ikonę o ćwierć obrotu — cichy znak, że edytor się otwiera.
  const [quarterTurns, setQuarterTurns] = useState(0);
  const { reduced } = useMotionPref();
  // Wyszukiwarka jest u góry, poza zasięgiem kciuka: ponowne stuknięcie „Notatki” przewija na górę
  // i ustawia w niej kursor (synchronicznie w geście — iOS otworzy wtedy klawiaturę).
  const focusSearch = () => {
    window.scrollTo({ top: 0, behavior: reduced ? "auto" : "smooth" });
    const input = Array.from(document.querySelectorAll<HTMLInputElement>('input[type="search"]')).find((el) => el.offsetParent !== null);
    input?.focus({ preventScroll: true });
  };
  // Powłoka 1.5: „Szukaj” z arkusza „Więcej” — fokus po zamknięciu arkusza (`onCloseAutoFocus`), a nie po
  // zgadywanym czasie; inaczej Radix oddawał fokus przyciskowi „Więcej” i zabierał go z pola.
  const searchAfterClose = useRef(false);
  // Dział z „Więcej”, którego nie ma na pasku (np. Kalendarz ustawiony jako prawa pozycja już tam jest).
  const moreCurrent = view !== bottomSlot ? MORE_META[view] : undefined;

  return (
    <>
      <motion.nav
        data-print="hide"
        data-shell-nav
        initial={{ y: 80, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={spring.soft}
        className="fixed bottom-0 inset-x-0 z-overlay desk:hidden glass-strong border-t border-border/60 pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] shadow-elevation-up transition-[translate,visibility] duration-base ease-out motion-reduce:transition-none in-data-typing:translate-y-full in-data-typing:invisible max-sm:in-data-plan-full:hidden"
      >
        <LayoutGroup id="bottom-nav">
          {/* Zawsze pięć pozycji, „+” w środku (2.1): szukanie w działach bez pola ma lupa w nagłówku. */}
          <ul className="relative grid grid-cols-5 items-end h-16 max-w-md mx-auto px-2">
            {slots.map(({ key, label, Icon }) => (
              <NavItem key={key} active={view === key} label={label} onClick={() => (key === "notes" && view === "notes" ? focusSearch() : onGo(key))}>
                <Icon className={cn("nav-lucide size-5", sectionIconClass(key))} />
                <FittingIcon variant={key === "notes" ? "elbow" : key === "today" ? "tee" : "valve"} className={cn("hydro-fitting size-5", sectionIconClass(key))} />
              </NavItem>
            ))}

            {/* Center FAB */}
            <motion.li
              className="flex justify-center -mt-6"
              data-fab-hidden={fabHidden}
              animate={{ y: fabHidden ? 88 : 0, opacity: fabHidden ? 0 : 1 }}
              transition={reduced ? { duration: 0 } : spring.soft}
              style={{ pointerEvents: fabHidden ? "none" : undefined }}
            >
              <motion.button
                whileTap={reduced ? undefined : { scale: 0.92 }}
                transition={spring.snap}
                onPointerDown={startPress}
                onPointerUp={cancelPress}
                onPointerLeave={cancelPress}
                onPointerCancel={cancelPress}
                onContextMenu={(e) => e.preventDefault()}
                onClick={() => {
                  if (longPressed.current) { longPressed.current = false; return; }
                  setQuarterTurns((n) => n + 1);
                  // W Pracy „+” to wpis z budowy, przytrzymanie — wpis głosem (D-3); notatka: poza Pracą albo Ctrl+N.
                  if (view === "study") { haptic("tap"); openJournalSheet(); return; }
                  hintOnce();
                  onNew();
                }}
                aria-label={view === "study" ? "Nowy wpis z budowy" : "Nowa notatka"}
                title={view === "study" ? "Nowy wpis z budowy (przytrzymaj: wpis głosem)" : "Nowa notatka (przytrzymaj po więcej)"}
                className="fab-brand relative size-14 rounded-full flex items-center justify-center ring-4 ring-background outline-hidden focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
              >
                {/* Pierścień postępu (F1.1): rośnie przez 420 ms przytrzymania, zanika przy zwolnieniu. */}
                <svg aria-hidden viewBox="0 0 68 68" className="pointer-events-none absolute -inset-1.5 size-[calc(100%+12px)] -rotate-90">
                  <circle
                    className="fab-ring text-primary-foreground/80"
                    data-pressing={pressing}
                    data-testid="fab-ring"
                    cx="34" cy="34" r="31" pathLength={100}
                    fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"
                  />
                </svg>
                <motion.span
                  aria-hidden
                  className="relative z-raised flex"
                  animate={{ rotate: reduced ? 0 : quarterTurns * 90 }}
                  transition={spring.snap}
                >
                  <Plus className="size-6" />
                </motion.span>
              </motion.button>
            </motion.li>

            {/* Bez działu na tę pozycję zostaje puste miejsce, żeby „+” dalej stał w środku. */}
            {!bottomSlot && <li aria-hidden />}
            {bottomSlot && [{ key: bottomSlot as View, ...SLOT_META[bottomSlot] }].map(({ key, label, Icon }) => (
              <NavItem key={key} active={view === key} label={label} onClick={() => onGo(key)}>
                <Icon className="nav-lucide size-5" />
                <FittingIcon variant="valve" className="hydro-fitting size-5" />
              </NavItem>
            ))}

            {/* W dziale z „Więcej” przycisk mówi, gdzie jesteś („Plany”), a stuknięcie dalej otwiera arkusz. */}
            <NavItem active={!!moreCurrent || moreOpen} current={false} label={moreCurrent?.label ?? "Więcej"} onClick={() => setMoreOpen(true)}
              buttonProps={{ "aria-haspopup": "dialog", "aria-expanded": moreOpen, "aria-label": moreCurrent || newApk ? `Więcej${moreCurrent ? `: ${moreCurrent.label}` : ""}${newApk ? ", jest nowa wersja aplikacji" : ""}` : undefined }}>
              {moreCurrent ? <moreCurrent.Icon className="size-5" /> : <Ellipsis className="size-5" />}
              {newApk && <span aria-hidden className="absolute -right-1.5 -top-0.5 size-2 rounded-full bg-primary" />}
            </NavItem>
          </ul>
        </LayoutGroup>
      </motion.nav>

      <Sheet open={quickOpen} onOpenChange={setQuickOpen}>
        <SheetContent side="bottom" snap className="rounded-t-3xl pb-[calc(env(safe-area-inset-bottom)+16px)] border-t border-border/60">
          <SheetHeader className="text-left">
            <SheetTitle className="sheet-title-serif text-3xl">Nowa</SheetTitle>
            <SheetDescription>Co zapisać? Stuknij „+”, by od razu napisać notatkę.</SheetDescription>
          </SheetHeader>
          <div className="mt-4 flex flex-col gap-2" role="group" aria-label="Rodzaj nowej notatki">
            {orderByRecent(QUICK_TILES.filter((t) => t.kind !== "dictate" || canDictate), lastQuick).map((t, index) => (
              <QuickTile
                key={t.kind}
                index={index}
                Icon={t.Icon}
                title={t.title}
                hint={t.hint}
                tone={t.tone}
                recent={t.kind === lastQuick}
                onClick={() => { writeLastQuick(t.kind); setLastQuick(t.kind); setQuickOpen(false); onNew(t.kind); }}
              />
            ))}
          </div>
        </SheetContent>
      </Sheet>

      <Sheet open={moreOpen} onOpenChange={setMoreOpen}>
        <SheetContent
          side="bottom"
          snap
          className="rounded-t-3xl pb-[calc(env(safe-area-inset-bottom)+16px)] border-t border-border/60"
          onCloseAutoFocus={(e) => {
            if (!searchAfterClose.current) return;
            searchAfterClose.current = false;
            e.preventDefault();
            focusSearch();
          }}
        >
          <SheetHeader className="text-left">
            <SheetTitle>Więcej</SheetTitle>
          </SheetHeader>
          <SheetGroup title="Szybko">
            <SheetTile Icon={Plus} label="Dodaj notatkę" onClick={() => { setMoreOpen(false); setQuickOpen(true); }} />
            {/* Po zamknięciu arkusza fokus wraca na „Więcej” — kursor w wyszukiwarce dopiero po tym. */}
            <SheetTile Icon={Search} label="Szukaj" onClick={() => { searchAfterClose.current = true; setMoreOpen(false); onGo("notes"); }} />
          </SheetGroup>
          <SheetGroup title="Przejdź do">
            {isViewShown(hiddenViews, "inbox") && <SheetTile Icon={Inbox} label="Skrzynka" active={view === "inbox"} badge={inboxCount || undefined} onClick={() => { onGo("inbox"); setMoreOpen(false); }} />}
            <SheetTile Icon={Archive} label="Archiwum" active={view === "archive"} onClick={() => { onGo("archive"); setMoreOpen(false); }} />
            <SheetTile Icon={Trash} label="Kosz" active={view === "trash"} badge={trashCount || undefined} onClick={() => { onGo("trash"); setMoreOpen(false); }} />
            {bottomSlot !== "reminders" && isViewShown(hiddenViews, "reminders") && <SheetTile Icon={Bell} label="Terminy" active={view === "reminders"} onPointerDown={() => preloadView("reminders")} onFocus={() => preloadView("reminders")} onClick={() => { onGo("reminders"); setMoreOpen(false); }} />}
            {isViewShown(hiddenViews, "calendar") && <SheetTile Icon={CalendarRange} label="Kalendarz" active={view === "calendar"} onPointerDown={() => preloadView("calendar")} onFocus={() => preloadView("calendar")} onClick={() => { onGo("calendar"); setMoreOpen(false); }} />}
            {isViewShown(hiddenViews, "shifts") && <SheetTile Icon={BriefcaseBusiness} label="Grafik" active={view === "shifts"} onPointerDown={() => preloadView("shifts")} onFocus={() => preloadView("shifts")} onClick={() => { onGo("shifts"); setMoreOpen(false); }} />}
            {isViewShown(hiddenViews, "study") && <SheetTile Icon={HardHat} label="Praca" active={view === "study"} onPointerDown={() => preloadView("study")} onFocus={() => preloadView("study")} onClick={() => { onGo("study"); setMoreOpen(false); }} />}
            {isViewShown(hiddenViews, "debts") && <SheetTile Icon={HandCoins} label="Długi" active={view === "debts"} onClick={() => { onGo("debts"); setMoreOpen(false); }} />}
            {isViewShown(hiddenViews, "cwiczenia") && <SheetTile Icon={Dumbbell} label="Ćwiczenia" active={view === "cwiczenia"} onClick={() => { onGo("cwiczenia"); setMoreOpen(false); }} />}
            {canvasOn && isViewShown(hiddenViews, "canvas") && <SheetTile Icon={Shapes} label="Kanwa" active={view === "canvas"} onClick={() => { onGo("canvas"); setMoreOpen(false); }} />}
          </SheetGroup>
          {onGoFilter && filters.length > 0 && (
            <SheetGroup title="Filtry">
              {filters.map((f) => (
                <SheetTile
                  key={f.id}
                  Icon={Bookmark}
                  label={f.name}
                  active={view === "notes" && sameQuery(search, f.query)}
                  onClick={() => { onGoFilter(f.query); setMoreOpen(false); }}
                />
              ))}
            </SheetGroup>
          )}
          <SheetGroup title="Narzędzia">
            {onOpenActions && <SheetTile Icon={RotateCcwClock} label="Ostatnie akcje" onClick={() => { onOpenActions(); setMoreOpen(false); }} />}
            <SheetTile Icon={CircleQuestionMark} label="Samouczek" onClick={() => { window.dispatchEvent(new CustomEvent(SIGNALS.tour)); setMoreOpen(false); }} />
            {onToggleTheme && <SheetTile Icon={dark ? Sun : Moon} label={dark ? "Tryb jasny" : "Tryb ciemny"} title="Przytrzymaj: zestawy wyglądu" {...themePress.handlers} onClick={() => { if (themePress.shouldSkipClick()) return; onToggleTheme(); setMoreOpen(false); }} />}
            {onImport && (
              <ImportExportMenu onImport={onImport} onDone={() => setMoreOpen(false)} align="start">
                <SheetTile Icon={FileDown} label="Import / Eksport" />
              </ImportExportMenu>
            )}
            <SheetTile Icon={SettingsIcon} label={newApk ? "Ustawienia: nowa wersja" : "Ustawienia"} onClick={() => { onOpenSettings(); setMoreOpen(false); }} />
            <SheetTile Icon={Info} label="O aplikacji" onClick={() => { window.dispatchEvent(new CustomEvent(SIGNALS.about)); setMoreOpen(false); }} />
            <InstallAppButton variant="tile" onDone={() => setMoreOpen(false)} />
            <ApkDownloadButton variant="tile" />
          </SheetGroup>
        </SheetContent>
      </Sheet>
    </>
  );
}

function NavItem({ active, current = active, label, onClick, children, badge, buttonProps }: {
  active: boolean; current?: boolean; label: string; onClick: () => void; children: React.ReactNode; badge?: number;
  buttonProps?: React.ButtonHTMLAttributes<HTMLButtonElement>;
}) {
  const bump = useBump(badge);
  return (
    <li className="relative">
      <button
        type="button"
        onClick={onClick}
        aria-current={current ? "page" : undefined}
        {...buttonProps}
        className={cn(
          "pressable relative w-full flex flex-col items-center justify-center gap-1 py-2 rounded-card text-[length:min(0.75rem,3.75vw)] font-display outline-hidden focus-visible:ring-2 focus-visible:ring-ring",
          // Aktywna: kolor marki, pogrubiony podpis i grubsza kreska ikony — rozpoznawalna też bez koloru.
          active ? "text-primary-ink font-bold [&_svg]:stroke-[2.5]" : "text-muted-foreground font-medium hover:text-foreground"
        )}
      >
        {active && (
          <>
            {/* Pasek akcentu na górnej krawędzi paska nawigacji — widać go kątem oka, także w słońcu. */}
            <motion.span
              layoutId="bottom-nav-bar"
              aria-hidden
              className="nav-active-bar absolute inset-x-5 -top-3 h-[3px] rounded-b-full bg-primary"
              transition={spring.snap}
            />
            <motion.span
              layoutId="bottom-nav-active"
              aria-hidden
              className="nav-active-tile absolute inset-x-3 top-1 h-8 rounded-card bg-primary/20"
              transition={spring.snap}
            />
          </>
        )}
        <span className="relative z-raised">{children}</span>
        {/* Podpis rośnie z „Rozmiarem tekstu” (13,5 px przy domyślnych 112,5 % na telefonie), ale nie ponad 3,75 % szerokości
            ekranu: przy 320 px to 12 px i pięć kolumn się mieści (plan wyglądu, Faza 2 — 12 px tylko obok ikony). */}
        <span className="relative z-raised whitespace-nowrap leading-none tracking-tight">{label}</span>
        {!!badge && (
          <span key={bump} className={cn("absolute top-0.5 right-1/4 min-w-4 h-4 px-1 rounded-full bg-primary text-primary-foreground text-2xs font-semibold flex items-center justify-center z-raised", bump > 0 && "count-bump")}>
            {badge}
          </span>
        )}
      </button>
    </li>
  );
}

function SheetGroup({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="pt-4">
      <h3 className="section-caps px-1 pb-2">{title}</h3>
      <div className="grid grid-cols-3 gap-3">{children}</div>
    </section>
  );
}

type QuickTone = "primary" | "success" | "warning";
/** Pasek przy kaflu w barwie jego rodzaju (kolor z tokenów motywu). */
const QUICK_STRIPE: Record<QuickTone, string> = {
  primary: "bg-primary",
  success: "bg-success",
  warning: "bg-warning",
};

const QUICK_TONE: Record<QuickTone, string> = {
  primary: "bg-primary/15 text-primary-ink",
  success: "bg-success/15 text-success-ink",
  warning: "bg-warning/15 text-warning-ink",
};

/** Kafel w arkuszu „Nowa”: ikona w kolorze rodzaju, tytuł i jedno zdanie, co się stanie. */
/** Kafle arkusza „Nowa” w kolejności z planu FAB (D3); kolejność może się zmienić przez ostatnio użyty rodzaj (F1.3). */
const QUICK_TILES: { kind: QuickKind; Icon: React.ComponentType<{ className?: string }>; title: string; hint: string; tone: QuickTone }[] = [
  { kind: "note", Icon: Plus, title: "Notatka", hint: "Pusta kartka do pisania", tone: "primary" },
  { kind: "reminder", Icon: Bell, title: "Z przypomnieniem", hint: "Notatka z terminem od razu", tone: "warning" },
  { kind: "list", Icon: ListChecks, title: "Lista zadań", hint: "Punkty do odhaczenia", tone: "success" },
  { kind: "image", Icon: ImagePlus, title: "Zdjęcie", hint: "Z aparatu albo galerii", tone: "primary" },
  { kind: "draw", Icon: PenTool, title: "Rysunek", hint: "Szkic palcem lub rysikiem", tone: "success" },
  { kind: "dictate", Icon: Mic, title: "Dyktuj", hint: "Mów, a zamienię na tekst", tone: "warning" },
];

function QuickTile({ Icon, title, hint, tone, recent = false, index = 0, onClick }: { Icon: React.ComponentType<{ className?: string }>; title: string; hint: string; tone: QuickTone; recent?: boolean; index?: number; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      style={{ "--i": index } as React.CSSProperties}
      className={cn("tile-enter pressable group relative flex items-center gap-3 overflow-hidden rounded-card border bg-card py-2.5 pl-4 pr-3 coarse:min-h-14 text-left transition-colors hover:border-primary/40 hover:bg-muted/40 outline-hidden focus-visible:ring-2 focus-visible:ring-ring", recent ? "border-primary/50 bg-primary/5" : "border-border/60")}
    >
      <span aria-hidden className={cn("absolute inset-y-0 left-0 w-1", QUICK_STRIPE[tone])} />
      <span className={cn("grid size-11 shrink-0 place-items-center rounded-card transition-transform duration-base group-hover:-rotate-6 motion-reduce:transition-none", QUICK_TONE[tone])} aria-hidden>
        <Icon className="size-5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2">
          <span className="font-display text-sm font-semibold text-foreground">{title}</span>
          {recent && <span className="rounded-full bg-primary/15 px-2 py-px text-2xs font-semibold text-primary-ink">Ostatnio</span>}
        </span>
        <span className="block truncate text-xs text-muted-foreground">{hint}</span>
      </span>
    </button>
  );
}

type SheetTileProps = { Icon: React.ComponentType<{ className?: string }>; label: string; badge?: number; active?: boolean } & React.ButtonHTMLAttributes<HTMLButtonElement>;

// forwardRef: kafel bywa wyzwalaczem menu (Import i eksport), a Radix podaje mu ref i własne propsy.
const SheetTile = forwardRef<HTMLButtonElement, SheetTileProps>(function SheetTile({ Icon, label, badge, active = false, ...rest }, ref) {
  return (
    <button
      ref={ref}
      type="button"
      {...rest}
      aria-current={active ? "page" : undefined}
      className={cn(
        "pressable relative flex flex-col items-center gap-1.5 p-3 rounded-card border outline-hidden focus-visible:ring-2 focus-visible:ring-ring",
        active ? "bg-primary/10 border-primary/40" : "bg-muted/50 hover:bg-muted border-border/50",
      )}
    >
      <span className="size-10 rounded-card bg-background flex items-center justify-center text-primary-ink">
        <Icon className="size-5" />
      </span>
      <span className="text-xs font-medium font-display leading-tight text-center text-foreground">{label}</span>
      {badge !== undefined && (
        <span className="absolute top-1.5 right-1.5 min-size-icon-nav px-1 rounded-full bg-primary text-primary-foreground text-2xs font-semibold flex items-center justify-center">
          {badge}
        </span>
      )}
    </button>
  );
});
