import { countRender } from "@/lib/renderProbe";
import { Button } from "@/components/ui/button";
import { memo, useEffect, useMemo, useRef, useState } from "react";
import { folderProgress } from "@/lib/folderProgress";
import { rootFolders } from "@/lib/folderTree";
import { m as motion, AnimatePresence } from "framer-motion";
import { useDroppable } from "@dnd-kit/core";
import {
  Settings as SettingsIcon, Info, CircleQuestionMark, Moon, Sun, Command, RotateCcwClock, Trophy, Brain, BrainCircuit, ExternalLink, ChevronDown, Star,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { sectionIconClass } from "@/lib/sections";
import { shortcutFor } from "@/lib/shortcuts";
import { useNotesContext } from "@/hooks/NotesProvider";
import { buildLabelRows, isUnderLabel, planLabelRename, visibleLabelRows } from "@/lib/labelTree";
import { pluralPl } from "@/lib/plural";
import { SidebarLabelItem } from "@/components/sidebar/SidebarLabelItem";
import { SidebarFolderItem } from "@/components/sidebar/SidebarFolderItem";
import { SidebarFilterItem } from "@/components/sidebar/SidebarFilterItem";
import { SidebarAddFolderButton } from "@/components/sidebar/SidebarAddFolderButton";
import { SidebarRow, SidebarCount } from "@/components/sidebar/SidebarRow";
import { useLongPress } from "@/hooks/useLongPress";
import { openQuickPresets } from "@/lib/quickPresets";
import { InstallAppButton } from "@/components/InstallAppButton";
import { ApkDownloadButton } from "@/components/ApkDownloadButton";
import { DesktopDownloadButton } from "@/components/DesktopDownloadButton";
import { NMonogramLogo } from "@/components/NMonogramLogo";
import { AnimatedTagline } from "@/components/AnimatedTagline";
import { NotkiLogo } from "@/components/NotkiLogo";
import type { View } from "@/hooks/useFilteredNotes";
import { modShortcut } from "@/lib/platform";
import { useIsMobile } from "@/hooks/use-mobile";
import { dur, ease, tween } from "@/lib/motion";
import { useSavedFilters, sameQuery } from "@/lib/savedFilters";
import { searchNotes, useSearchVersion } from "@/lib/searchNotes";
import { preloadView } from "@/lib/viewPreload";
import { groupSidebarItems, type SidebarItem } from "@/components/sidebar/sidebarItems";
import { NEUROKLIK_URL } from "@/lib/neuroklik";
import { APP_VERSION } from "@/content/changelog";
import { recentOpenedIds, useLastOpened } from "@/lib/lastOpened";
import { removeView, renameView, sameSource, saveView, useSavedViews, viewFromCurrent, viewSummary, type SavedView, type ViewSource } from "@/lib/savedViews";
import { getViewPrefs, useViewPrefs } from "@/lib/viewPrefs";
import { toast } from "sonner";
import { toastWithUndo } from "@/lib/undoToast";
import { APP_NAME } from "@/lib/appName";
import { POWLOKA, SIGNALS } from "@/lib/storage/names";

const MAX_FAVORITES = 10;
/** 5.1: ostatnio otwierane notatki w pasku (grupa domyślnie zwinięta, żeby pasek nie rósł). */
const MAX_RECENT = 10;

/** Zwinięte grupy paska (PW-4): zapamiętane per przeglądarka. Bez zapisu „Osobiste” są zwinięte (plan wyglądu,
 *  Faza 7) — pasek ma się mieścić na 900 px; błąd dostępu do pamięci daje ten sam stan domyślny. */
const SIDEBAR_GROUPS_KEY = POWLOKA.sidebarGroups;
const DEFAULT_COLLAPSED_GROUPS: Partial<Record<string, boolean>> = { osobiste: true };
function readCollapsedGroups(): Partial<Record<string, boolean>> {
  try {
    const raw = localStorage.getItem(SIDEBAR_GROUPS_KEY);
    if (raw === null) return DEFAULT_COLLAPSED_GROUPS;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : DEFAULT_COLLAPSED_GROUPS;
  } catch {
    return DEFAULT_COLLAPSED_GROUPS;
  }
}

// „Notatki” przyjmują upuszczoną notatkę (wyjęcie z folderu); pozostałe pozycje nie.
function NavRow({ item, active, onClick }: { item: SidebarItem; active: boolean; onClick: () => void }) {
  const droppableId = item.view === "notes" && !item.query ? "notes-drop-root" : undefined;
  // Działy z własnym odcieniem (plan 3.7): pigułka aktywnego wiersza w tym kolorze.
  const section = sectionIconClass(item.view);
  const { setNodeRef, isOver } = useDroppable({ id: droppableId || `nav-${item.query ?? item.view}`, disabled: !droppableId });
  return (
    <div data-folder-drop-root={droppableId ? "" : undefined}>
      <SidebarRow
        ref={droppableId ? setNodeRef : undefined}
        icon={<item.icon className={cn("size-icon-nav", sectionIconClass(item.view))} />}
        label={item.label}
        active={active}
        dropActive={isOver}
        hue={section ? `var(--${section})` : undefined}
        onClick={onClick}
        // Paczka widoku (Kalendarz, Grafik, Nauka) zaczyna się pobierać przy najechaniu / dotknięciu, przed kliknięciem.
        buttonProps={{ onPointerEnter: () => preloadView(item.view), onPointerDown: () => preloadView(item.view), onFocus: () => preloadView(item.view) }}
        trailing={item.count !== undefined && item.count > 0 ? <SidebarCount value={item.count} active={active} alert={item.alert} /> : undefined}
      />
    </div>
  );
}

/** Klasy etykiety nagłówka grupy — wspólne dla zwijanego i stałego (U12). */
const HEADING_LABEL = "section-caps flex min-w-0 items-center gap-1.5 rounded-control px-3 py-1";

/**
 * Nagłówek sekcji paska (plan 3.7; U12 w Fazie 6 planu wyglądu 2026-12-13): jeden przepis dla wszystkich grup —
 * „Codziennie/Praca/Osobiste”, „Widoki/Etykiety/Foldery”, „Ostatnie” i „Narzędzia”: tekst zdaniem, bez ikony,
 * zwijany szewronem po prawej. Grupy bez zwijania (Ulubione, Filtry) mają ten sam wygląd bez szewronu (`SidebarCaption`).
 */
function SidebarHeading({ label, collapsed, onToggle, action }: {
  label: string; collapsed: boolean; onToggle: () => void; action?: React.ReactNode;
}) {
  return (
    <div className="mb-1 flex min-h-7 items-center justify-between gap-1 pr-1">
      <button
        type="button"
        aria-expanded={!collapsed}
        onClick={onToggle}
        className={cn(HEADING_LABEL, "flex-1 justify-between hover:text-foreground outline-hidden focus-visible:ring-2 focus-visible:ring-ring")}
      >
        <span className="min-w-0 truncate">{label}</span>
        <ChevronDown className={cn("size-3.5 shrink-0 transition-transform motion-reduce:transition-none", collapsed && "-rotate-90")} aria-hidden />
      </button>
      {action}
    </div>
  );
}

/** Nagłówek grupy bez zwijania — wygląd `SidebarHeading` bez szewronu (U12). */
function SidebarCaption({ label }: { label: string }) {
  return <p className={cn(HEADING_LABEL, "mb-1 min-h-7")}>{label}</p>;
}

/** Ikona w stopce paska (plan 3.7): nazwa w `aria-label`, podpowiedź skrótu w `title`. */
function FooterIcon({ label, title, icon, onClick, extra }: {
  label: string; title: string; icon: React.ReactNode; onClick: () => void; extra?: React.ButtonHTMLAttributes<HTMLButtonElement>;
}) {
  return (
    <Button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={title}
      {...extra}
      variant="ghost" size="icon" className="size-10 text-muted-foreground coarse:size-11"
    >
      {icon}
    </Button>
  );
}

interface AppSidebarProps {
  open: boolean;
  onClose: () => void;
  view: View;
  activeLabel: string | null;
  activeFolder: string | null;
  onGoView: (view: View) => void;
  onGoLabel: (label: string) => void;
  onGoFolder: (folderId: string) => void;
  /** Zapisany filtr: widok Notatki z tym zapytaniem. */
  onGoFilter: (query: string) => void;
  /** Zapisany widok (6.1): przejście do źródła z zapytaniem i ustawieniami widoku. */
  onOpenView: (v: SavedView) => void;
  /** Ulubiona notatka z paska bocznego: otwiera ją w edytorze. */
  onOpenNote: (id: string) => void;
  /** Bieżące zapytanie wyszukiwarki — wyznacza aktywny filtr. */
  search: string;
  sidebarItems: SidebarItem[];
  onLogoClick: () => void;
  dark: boolean;
  onToggleTheme: () => void;
  onOpenPalette: () => void;
  onOpenActions: () => void;
  onOpenStats: () => void;
  onOpenFocusMode: () => void;
  onSettingsOpenChange: (open: boolean) => void;
}

function AppSidebarImpl({
  open, onClose, view, activeLabel, activeFolder, onGoView, onGoLabel, onGoFolder, onGoFilter, onOpenView, onOpenNote, search,
  sidebarItems, onLogoClick, dark, onToggleTheme, onOpenPalette, onOpenActions,
  onOpenStats, onOpenFocusMode, onSettingsOpenChange,
}: AppSidebarProps) {
  countRender("AppSidebar");
  // Przytrzymanie „Tryb ciemny” → szybkie zestawy wyglądu (plan motywów 1.3).
  const themePress = useLongPress(openQuickPresets);
  const [moreOpen, setMoreOpen] = useState(false);
  const [collapsedGroups, setCollapsedGroups] = useState(readCollapsedGroups);
  const setGroupCollapsed = (key: string, collapsed: boolean) => {
    setCollapsedGroups((prev) => {
      const next = { ...prev, [key]: collapsed };
      try { localStorage.setItem(SIDEBAR_GROUPS_KEY, JSON.stringify(next)); } catch { /* bez zapisu — zwinięcie działa do odświeżenia */ }
      return next;
    });
  };
  const isMobile = useIsMobile();
  // „O aplikacji” (components/about): na telefonie pasek jest oknem z własną pułapką fokusu, więc zamykamy go przed otwarciem.
  const openAbout = () => { if (isMobile) onClose(); window.dispatchEvent(new CustomEvent(SIGNALS.about)); };
  const asideRef = useRef<HTMLElement>(null);
  // Telefon: pasek to okno modalne — fokus wchodzi do środka, Tab zapętla się w nim, Esc zamyka,
  // a po zamknięciu fokus wraca na przycisk, który go otworzył.
  useEffect(() => {
    const aside = asideRef.current;
    if (!open || !isMobile || !aside) return;
    const opener = document.activeElement as HTMLElement | null;
    const focusables = () => Array.from(aside.querySelectorAll<HTMLElement>("button:not([disabled]), a[href], input:not([disabled])"));
    focusables()[0]?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.preventDefault(); onClose(); return; }
      if (e.key !== "Tab") return;
      const f = focusables();
      if (f.length === 0) return;
      const first = f[0];
      const last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      opener?.focus?.();
    };
  }, [open, isMobile, onClose]);
  const { notes, archivedNotes, trashedNotes, allLabels, folders, renameLabel, removeLabel, addLabel, updateNote, addFolder, updateFolder, deleteFolder } = useNotesContext();
  /**
   * Plan Notatek 3.4: zmiana nazwy etykiety (też scalenie z istniejącą) mówi, ile notatek zmieniła, i ma „Cofnij”,
   * które przywraca dokładne etykiety każdej notatki — przy scaleniu samo przemianowanie z powrotem zabrałoby też
   * notatki, które miały docelową etykietę wcześniej.
   */
  const renameLabelWithUndo = (from: string, to: string) => {
    const plan = planLabelRename([...notes, ...archivedNotes, ...trashedNotes], allLabels, from, to);
    const target = plan.target;
    if (!target) return;
    const branchBefore = allLabels.filter((l) => isUnderLabel(l, from));
    renameLabel(from, target);
    const n = plan.affected.length;
    const count = `${n} ${pluralPl(n, ["notatka", "notatki", "notatek"])}`;
    toastWithUndo(plan.merge ? `Scalono #${from} z #${target} · ${count}` : `Zmieniono #${from} na #${target} · ${count}`, () => {
      for (const a of plan.affected) updateNote(a.id, { labels: a.labels });
      branchBefore.forEach((l) => addLabel(l));
      // Nowa etykieta bez notatek po cofnięciu — znika z listy; przy scaleniu istniała wcześniej, więc zostaje.
      if (!plan.merge) removeLabel(target);
    }, { id: "label-rename" });
  };
  const progressByFolder = useMemo(() => folderProgress(notes, folders), [notes, folders]);
  const { filters, rename: renameFilter, remove: removeFilter } = useSavedFilters();
  // Liczniki od startu — po wczytaniu silnika (wyszukiwanie rozmyte) liczone jeszcze raz.
  const searchVersion = useSearchVersion();
  const counts = useMemo(
    () => {
      if (filters.length === 0) return [];
      const linkNotes = [...notes, ...archivedNotes];
      return filters.map((f) => searchNotes(notes, f.query, { folders, linkNotes }).length);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `searchVersion`: przeliczenie po odpowiedzi Workera wyszukiwania
    [filters, notes, archivedNotes, folders, searchVersion],
  );
  const favoriteTotal = useMemo(() => notes.filter((n) => n.favorite).length, [notes]);
  const favorites = useMemo(() => notes.filter((n) => n.favorite).slice(0, MAX_FAVORITES), [notes]);
  const lastOpened = useLastOpened();
  const recentCollapsed = collapsedGroups.ostatnie ?? true;
  const recentNotes = useMemo(() => {
    if (recentCollapsed) return [];
    const byId = new Map(notes.filter((n) => !n.locked && !n.trashed).map((n) => [n.id, n]));
    return recentOpenedIds(lastOpened, MAX_RECENT * 3).map((id) => byId.get(id)).filter((n) => n !== undefined).slice(0, MAX_RECENT);
  }, [recentCollapsed, lastOpened, notes]);
  const hasRecent = useMemo(() => Object.keys(lastOpened).length > 0, [lastOpened]);
  const savedViews = useSavedViews();
  const viewsCollapsed = !!collapsedGroups.widoki;
  // Widok da się zapisać tylko z list notatek (wszystkie, folder, etykieta).
  const viewSource: ViewSource | null = view === "notes" ? { kind: "all" } : view === "folder" && activeFolder ? { kind: "folder", id: activeFolder } : view === "label" && activeLabel ? { kind: "label", label: activeLabel } : null;
  const prefsNow = useViewPrefs();
  const activeViewId = viewSource ? savedViews.find((v) => sameSource(v.source, viewSource) && sameQuery(v.query, search) && v.layout === prefsNow.layout && v.sortKey === prefsNow.sortKey && v.groupBy === prefsNow.groupBy)?.id ?? null : null;
  // Jedna pigułka aktywna naraz: gdy zapytanie jest zapisanym filtrem, „Notatki” gasną.
  const activeFilterId = view === "notes" ? filters.find((f) => sameQuery(search, f.query))?.id ?? null : null;
  // SK4: „Prywatne” to Notatki z zapytaniem, więc przy nim „Notatki” gasną tak samo jak przy zapisanym filtrze.
  const activeQueryItem = view === "notes" && !activeFilterId ? sidebarItems.find((i) => i.query && sameQuery(search, i.query)) : undefined;
  const isItemActive = (item: SidebarItem) =>
    item.query ? item === activeQueryItem : view === item.view && !(item.view === "notes" && (activeFilterId || activeQueryItem));
  // Jak w grupach: otwarty wpis zawsze widać, zwinięcie go nie chowa.
  const labelsCollapsed = !!collapsedGroups.etykiety && view !== "label";
  const foldersCollapsed = !!collapsedGroups.foldery && view !== "folder";

  return (
    <>
      {/* M3.1: tło zostaje w drzewie, `presence-fade` chowa je przez `display: none`. */}
      <div
        data-shown={String(open)}
        className="presence-fade fixed inset-0 z-overlay bg-foreground/30 desk:hidden"
        onClick={onClose}
      />
      {/* initial={false}: przy starcie aplikacji pasek jest od razu rozwinięty — bez wjazdu od zera,
          który przesuwał całą treść (CLS) przy każdym wczytaniu strony. */}
      <AnimatePresence initial={false}>
        {open && (
          <motion.aside
            ref={asideRef}
            role={isMobile ? "dialog" : undefined}
            aria-modal={isMobile ? true : undefined}
            aria-label={isMobile ? "Menu działów" : undefined}
            // Telefon: arkusz wjeżdża z krawędzi nad treścią. Desktop: pasek jest w układzie,
            // więc animujemy szerokość — treść odsuwa się razem z nim, zamiast skakać na końcu.
            initial={isMobile ? { x: "-100%" } : { width: 0 }}
            animate={isMobile ? { x: 0, transition: tween.enter } : { width: "17.5rem", transition: { duration: dur.slow, ease: ease.out } }}
            exit={isMobile ? { x: "-100%", transition: tween.exit } : { width: 0, transition: { duration: dur.base, ease: ease.in } }}
            className="shrink-0 max-w-[85vw] border-r sidebar-gradient overflow-hidden fixed left-0 top-0 bottom-0 z-modal shadow-elevation-3 pl-[env(safe-area-inset-left)] desk:relative desk:shadow-none desk:pl-0"
          >
            <div className="p-5 space-y-1 w-70 max-w-[85vw] h-full flex flex-col scrollbar-thin overflow-y-auto">
              <div className="flex items-center gap-3 px-3 pb-6">
                <button
                  type="button"
                  onClick={onLogoClick}
                  className="pressable relative shrink-0 grid place-items-center size-12 rounded-card bg-primary/10 ring-1 ring-border/60"
                  aria-label={APP_NAME}
                >
                  <div className="absolute inset-0 rounded-card bg-primary/20 blur-lg opacity-70 -z-raised" />
                  <NMonogramLogo />
                </button>
                <div>
                  <h1 className="leading-none"><NotkiLogo /></h1>
                  <AnimatedTagline text="Notuj, zanim zapomnisz" className="text-2xs text-muted-foreground font-medium mt-1.5" />
                </div>
              </div>

              {/* Kafle statystyk usunięte — liczniki są już przy pozycjach nawigacji. */}
              <div className="space-y-2">
                {groupSidebarItems(sidebarItems).map((g) => {
                  // Grupa z otwartym działem zawsze widoczna — zwinięcie nie chowa miejsca, w którym jesteś.
                  const collapsed = !!collapsedGroups[g.key] && !g.items.some(isItemActive);
                  const rows = (
                    <div className="space-y-0.5" hidden={collapsed}>
                      {g.items.map((item) => (
                        <NavRow
                          key={item.query ?? item.view}
                          item={item}
                          active={isItemActive(item)}
                          // „Notatki” przy filtrze z paska zdejmują go — widok jest ten sam, więc samo przejście nic by nie zmieniło.
                          onClick={() => (item.query ? onGoFilter(item.query) : item.view === "notes" && (activeFilterId || activeQueryItem) ? onGoFilter("") : onGoView(item.view))}
                        />
                      ))}
                    </div>
                  );
                  if (!g.label) return <div key={g.key}>{rows}</div>;
                  return (
                    <div key={g.key} data-sidebar-group={g.key}>
                      <SidebarHeading label={g.label} collapsed={collapsed} onToggle={() => setGroupCollapsed(g.key, !collapsed)} />
                      {rows}
                    </div>
                  );
                })}
              </div>

              {favorites.length > 0 && (
                <div className="pt-5">
                  <SidebarCaption label="Ulubione" />
                  <div className="space-y-0.5" data-favorites>
                    {favorites.map((n) => (
                      <SidebarRow
                        key={n.id}
                        icon={n.icon ? <span className="text-sm leading-none">{n.icon}</span> : <Star className="size-icon-nav" />}
                        label={n.locked ? "Notatka prywatna" : n.title.trim() || "Notatka bez tytułu"}
                        onClick={() => onOpenNote(n.id)}
                      />
                    ))}
                    {/* Lista pokazuje tylko MAX_FAVORITES — reszta nie znika po cichu (QoL). */}
                    {favoriteTotal > MAX_FAVORITES && (
                      <p className="px-3 pt-1 text-2xs text-muted-foreground" data-favorites-more>i {favoriteTotal - MAX_FAVORITES} więcej w Notatkach</p>
                    )}
                  </div>
                </div>
              )}

              {hasRecent && (
                <div className="pt-5" data-sidebar-recent>
                  <SidebarHeading label="Ostatnie" collapsed={recentCollapsed}
                    onToggle={() => setGroupCollapsed("ostatnie", !recentCollapsed)} />
                  {!recentCollapsed && (
                    <div className="space-y-0.5">
                      {recentNotes.map((n) => (
                        <SidebarRow
                          key={n.id}
                          icon={n.icon ? <span className="text-sm leading-none">{n.icon}</span> : <RotateCcwClock className="size-icon-nav" />}
                          label={n.title.trim() || "Notatka bez tytułu"}
                          onClick={() => onOpenNote(n.id)}
                        />
                      ))}
                      {recentNotes.length === 0 && <p className="px-3 pt-1 text-2xs text-muted-foreground">Otwarte notatki są w koszu albo zostały usunięte</p>}
                    </div>
                  )}
                </div>
              )}

              {filters.length > 0 && (
                <div className="pt-5">
                  <SidebarCaption label="Filtry" />
                  <div className="space-y-0.5" data-saved-filters>
                    {filters.map((f, i) => (
                      <SidebarFilterItem
                        key={f.id}
                        name={f.name}
                        query={f.query}
                        count={counts[i]}
                        isActive={activeFilterId === f.id}
                        onSelect={() => onGoFilter(f.query)}
                        onRename={(n) => renameFilter(f.id, n)}
                        onDelete={() => removeFilter(f.id)}
                      />
                    ))}
                  </div>
                </div>
              )}

              {/* Zapisane widoki (nowy plan 6.1): źródło, zapytanie, układ, sortowanie i filtry pod nazwą; w Yjs. */}
              <div className="pt-5" data-saved-views>
                <SidebarHeading label="Widoki" collapsed={viewsCollapsed}
                  onToggle={() => setGroupCollapsed("widoki", !viewsCollapsed)}
                  action={<SidebarAddFolderButton kind="view" disabled={!viewSource} onAdd={(name) => {
                    if (!viewSource) return;
                    const v = viewFromCurrent(crypto.randomUUID(), name, viewSource, search, getViewPrefs(), Date.now());
                    if (!v || !saveView(v)) { toast.error("Nie udało się zapisać widoku — jest już najwięcej widoków"); return; }
                    if (viewsCollapsed) setGroupCollapsed("widoki", false);
                    toast.success(`Zapisano widok „${v.name}”`);
                  }} />} />
                {!viewsCollapsed && (
                  <div className="space-y-0.5">
                    {savedViews.map((v) => (
                      <SidebarFilterItem
                        key={v.id}
                        kind="view"
                        name={v.name}
                        query={viewSummary(v, (id) => folders.find((f) => f.id === id)?.name)}
                        isActive={activeViewId === v.id}
                        onSelect={() => onOpenView(v)}
                        onRename={(n) => renameView(v.id, n)}
                        onDelete={() => {
                          const removed = removeView(v.id);
                          if (removed) toastWithUndo(`Usunięto widok „${removed.name}”`, () => saveView(removed));
                        }}
                      />
                    ))}
                  </div>
                )}
              </div>

              {allLabels.length > 0 && (
                <div className="pt-5">
                  <SidebarHeading label="Etykiety" collapsed={labelsCollapsed}
                    onToggle={() => setGroupCollapsed("etykiety", !labelsCollapsed)} />
                  <div className="space-y-0.5" hidden={labelsCollapsed}>
                    {visibleLabelRows(buildLabelRows(allLabels), (l) => !!collapsedGroups[`etykieta:${l}`], view === "label" ? activeLabel : null).map(({ row, open, aligned }) => (
                      <SidebarLabelItem
                        key={row.label}
                        label={row.label}
                        displayName={row.name}
                        depth={row.depth}
                        expanded={open}
                        onToggle={row.hasChildren ? () => setGroupCollapsed(`etykieta:${row.label}`, open) : undefined}
                        alignToggle={aligned}
                        isActive={view === "label" && activeLabel === row.label}
                        onSelect={() => onGoLabel(row.label)}
                        onRename={(newName) => renameLabelWithUndo(row.label, newName)}
                        onDelete={() => removeLabel(row.label)}
                      />
                    ))}
                  </div>
                </div>
              )}

              <div className="pt-5">
                <SidebarHeading label="Foldery" collapsed={foldersCollapsed}
                  onToggle={() => setGroupCollapsed("foldery", !foldersCollapsed)}
                  action={<SidebarAddFolderButton onAdd={(name) => addFolder(name)} />} />
                <div className="space-y-0.5" hidden={foldersCollapsed}>
                  {rootFolders(folders).map((folder) => (
                    <SidebarFolderItem
                      key={folder.id}
                      folder={folder}
                      folders={folders}
                      isActive={view === "folder" && activeFolder === folder.id}
                      activeFolderId={activeFolder}
                      view={view}
                      progress={progressByFolder}
                      onSelect={onGoFolder}
                      onRename={(id, name) => updateFolder(id, { name })}
                      onDelete={(id) => deleteFolder(id)}
                      onSetColor={(id, color) => updateFolder(id, { color })}
                      onSetEmoji={(id, emoji) => updateFolder(id, { emoji })}
                      onAddSubfolder={(parentId, name) => addFolder(name, parentId)}
                    />
                  ))}
                </div>
              </div>

              <div className="flex-1" />

              <div className="pb-2 pt-4 border-t border-border/50 space-y-1">
                {/* Na widoku, nie w „Narzędziach” (prośba właściciela); poza przeglądarką na Windows nie ma go wcale. */}
                <DesktopDownloadButton />
                {/* Stopka (plan 3.7): jeden rząd ikon zamiast trzech wierszy; slogan jest już pod logo. */}
                <div className="flex items-center justify-between gap-1" role="group" aria-label="Szybkie akcje">
                  <FooterIcon label="Paleta poleceń" title={`Paleta poleceń (${modShortcut("K")})`} onClick={onOpenPalette}
                    icon={<Command className="size-icon-nav" />} />
                  <FooterIcon label="Tryb ciemny" title="Przytrzymaj albo prawy przycisk: zestawy wyglądu" onClick={() => { if (!themePress.shouldSkipClick()) onToggleTheme(); }}
                    extra={{ "aria-pressed": dark, ...themePress.handlers }}
                    icon={dark ? <Sun className="size-icon-nav" /> : <Moon className="size-icon-nav" />} />
                  <FooterIcon label="Ustawienia" title={`Ustawienia (${shortcutFor("Ustawienia")})`} onClick={() => onSettingsOpenChange(true)}
                    icon={<SettingsIcon className="size-icon-nav" />} />
                  <FooterIcon label="O aplikacji" title="O aplikacji: autor i wszystkie funkcje" onClick={openAbout}
                    icon={<Info className="size-icon-nav" />} />
                </div>

                {/* Akcje drugorzędne zwinięte — sidebar ma się mieścić na 900 px. */}
                {/* Akcje drugorzędne zwinięte pod nagłówkiem grupy — ten sam przepis co reszta paska (U12). */}
                <SidebarHeading label="Narzędzia" collapsed={!moreOpen} onToggle={() => setMoreOpen((v) => !v)} />
                {moreOpen && (
                  <div className="space-y-0.5 pl-2">
                    <SidebarRow icon={<RotateCcwClock className="size-icon-nav" />} label="Ostatnie akcje" onClick={onOpenActions} />
                    <SidebarRow icon={<Trophy className="size-icon-nav" />} label="Statystyki" tipKeys={shortcutFor("Statystyki")} onClick={onOpenStats} />
                    <SidebarRow icon={<Brain className="size-icon-nav" />} label="Tryb skupienia" onClick={onOpenFocusMode} />
                    <SidebarRow icon={<CircleQuestionMark className="size-icon-nav" />} label="Samouczek" onClick={() => window.dispatchEvent(new CustomEvent(SIGNALS.tour))} />
                    <SidebarRow
                      icon={<BrainCircuit className="size-icon-nav" />}
                      label="Trening mózgu"
                      onClick={() => window.open(NEUROKLIK_URL, "_blank", "noopener,noreferrer")}
                      trailing={<ExternalLink className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />}
                      buttonProps={{ "aria-label": "Trening mózgu (otwiera się w nowej karcie)" }}
                    />
                    <InstallAppButton />
                    <ApkDownloadButton />
                  </div>
                )}
                {/* 5.7: wersja, build i stan pracy offline są na dole okna „O aplikacji”; tu tylko wejście. */}
                <button type="button" onClick={openAbout}
                  className="mx-3 mt-1 rounded-control text-left text-2xs text-muted-foreground hover:text-foreground outline-hidden focus-visible:ring-2 focus-visible:ring-ring coarse:min-h-11">
                  O aplikacji · wersja {APP_VERSION}
                </button>
              </div>
            </div>
          </motion.aside>
        )}
      </AnimatePresence>
    </>
  );
}

export const AppSidebar = memo(AppSidebarImpl);
