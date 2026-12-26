import { countRender } from "@/lib/renderProbe";
import { VaultStatusButton } from "@/components/vault/VaultStatusButton";
import { isAppView, VIEW_LABEL } from "@/lib/viewMeta";
import { OfflineBadge } from "@/components/OfflineBadge";
import { SyncStatusDot } from "@/components/sync/SyncStatusDot";
import { memo, useEffect, useRef } from "react";
import { m as motion } from "framer-motion";
import { PanelLeftClose, PanelLeftOpen, Moon, Sun, FileDown, FolderOpen, Tag, Search } from "lucide-react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { SearchBar } from "@/components/SearchBar";
import { viewHasSearch } from "@/lib/viewSearch";
import { ViewControls } from "@/components/ViewControls";
import { cn } from "@/lib/utils";
import { IconButton } from "@/components/ui/icon-button";
import { tween } from "@/lib/motion";
import { useNotesContext } from "@/hooks/NotesProvider";
import { ImportExportMenu } from "@/components/ImportExportMenu";
import { NotkiLogo } from "@/components/NotkiLogo";
import { NMonogramLogo } from "@/components/NMonogramLogo";
import type { View } from "@/hooks/useFilteredNotes";
import { useHideOnScroll } from "@/hooks/useHideOnScroll";
import { useLongPress } from "@/hooks/useLongPress";
import { openQuickPresets } from "@/lib/quickPresets";

interface AppHeaderProps {
  selectionMode: boolean;
  sidebarOpen: boolean;
  onToggleSidebar: () => void;
  dark: boolean;
  onToggleTheme: () => void;
  view: View;
  activeFolder: string | null;
  activeLabel: string | null;
  search: string;
  onSearchChange: (v: string) => void;
  onImport: () => void;
  /** Otwiera Ustawienia na karcie Synchronizacja (kropka stanu, 2.4). */
  onOpenSync?: () => void;
  /** Lupa na telefonie w widokach bez pola szukania — otwiera paletę poleceń. */
  onOpenPalette?: () => void;
}

function AppHeaderImpl({
  selectionMode, sidebarOpen, onToggleSidebar, dark, onToggleTheme,
  view, activeFolder, activeLabel, search, onSearchChange, onImport, onOpenSync, onOpenPalette,
}: AppHeaderProps) {
  countRender("AppHeader");
  // Przytrzymanie przełącznika jasności → szybkie zestawy wyglądu (plan motywów 1.3).
  const themePress = useLongPress(openQuickPresets);
  // Stan tutaj, nie w Index: schowanie nagłówka przerysowuje tylko nagłówek, a nie całą stronę z kartami.
  const hideHeader = useHideOnScroll(96);
  const { folders, allLabels } = useNotesContext();
  const hidden = hideHeader && !selectionMode;
  const headerRef = useRef<HTMLElement>(null);
  // Widoki, w których pole szukania nie działa (Grafik, Kalendarz, Praca, Długi, Ćwiczenia).
  const viewSearches = viewHasSearch(view);

  // Dla elementów przyklejonych pod nagłówkiem (pasek kolumn tablicy): wysokość nagłówka
  // w `--app-header-h` i klasa `header-hidden` na <html>, gdy nagłówek jest schowany.
  useEffect(() => {
    const el = headerRef.current;
    if (!el) return;
    const root = document.documentElement;
    const ro = new ResizeObserver(() => root.style.setProperty("--app-header-h", `${el.offsetHeight}px`));
    ro.observe(el);
    return () => { ro.disconnect(); root.style.removeProperty("--app-header-h"); };
  }, []);
  useEffect(() => {
    document.documentElement.classList.toggle("header-hidden", hidden);
    return () => document.documentElement.classList.remove("header-hidden");
  }, [hidden]);

  return (
    <header
      ref={headerRef}
      className={cn(
        "app-header sticky top-0 z-dropdown glass header-glow border-b border-border/50 transition-transform duration-base ease-out motion-reduce:transition-none",
        // APK (Android 15+, edge-to-edge): pasek stanu leży na stronie — margines u góry i schowanie tylko do jego wysokości,
        // żeby treść nie przewijała się pod ikonami. W PWA i przeglądarce `env(safe-area-inset-top)` = 0, więc bez zmian.
        "pt-[env(safe-area-inset-top,0px)]",
        hidden ? "translate-y-[calc(env(safe-area-inset-top,0px)-100%)]" : "translate-y-0"
      )}
    >
      {/* Stała wysokość: bez kontrolek widoku (kalendarz, grafik) nagłówek nie skacze przy przejściu. */}
      <div className="max-w-[calc(var(--page-wide)+3rem)] mx-auto px-4 sm:px-6 py-3 min-h-16.5 sm:min-h-17.5 flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          <Tooltip>
            <TooltipTrigger asChild>
              <IconButton
                onClick={onToggleSidebar}
                aria-label={sidebarOpen ? "Schowaj panel" : "Pokaż panel"}
                aria-pressed={sidebarOpen}
              >
                {sidebarOpen ? <PanelLeftClose className="size-5" /> : <PanelLeftOpen className="size-5" />}
              </IconButton>
            </TooltipTrigger>
            <TooltipContent side="bottom" className="text-xs">
              {sidebarOpen ? "Schowaj panel" : "Pokaż panel"}
            </TooltipContent>
          </Tooltip>
          {/* Na telefonie: animowany monogram „h” zawsze (w każdym widoku); pełny napis „NOTKI” tylko tam,
              gdzie jest miejsce — w Notatkach. Na komputerze całość jak dotąd. */}
          {!sidebarOpen && (
            <motion.div
              initial={{ opacity: 0, scale: 0.5 }}
              animate={{ opacity: 1, scale: 1 }}
              className={view === "notes" ? undefined : "flex sm:block max-[359px]:hidden"}
            >
              <span className="logo-intro flex items-center gap-1">
                <NMonogramLogo className="size-6" />
                {view === "notes" ? <NotkiLogo size="sm" /> : <span className="max-sm:hidden"><NotkiLogo size="sm" /></span>}
              </span>
            </motion.div>
          )}
          {!sidebarOpen && <span aria-hidden className="hidden sm:block h-5 w-px bg-border" />}
          <div className={!sidebarOpen && view === "notes" ? "hidden sm:block" : "min-w-0"}>
            {/* Tytuł działu jest w główce kartki (h1 na stronie). Tu tylko mała kopia, gdy główka zniknie
                pod paskiem (`data-head-out` z `ViewTitle`) — ukryta dla czytnika, żeby h1 był jeden. */}
            <p aria-hidden className="app-title truncate text-lg font-display font-semibold leading-tight tracking-tight text-foreground opacity-0 transition-opacity duration-base in-data-head-out:opacity-100 motion-reduce:transition-none">
              {view === "folder" && (
                <span className="flex items-center gap-1.5">
                  <FolderOpen className="size-4 text-primary-ink" />
                  {folders.find((f) => f.id === activeFolder)?.name || "Folder"}
                </span>
              )}
              {view === "label" && (
                <span className="flex items-center gap-1.5">
                  <Tag className="size-4 text-primary-ink" />
                  {activeLabel}
                </span>
              )}
              {view !== "folder" && view !== "label" && VIEW_LABEL[view]}
            </p>
          </div>
        </div>

        {/* Grafik i Kalendarz nie przeszukują notatek — pole tylko by udawało, że działa. */}
        {viewSearches && <SearchBar value={search} onChange={onSearchChange} className="hidden sm:block" />}
        {/* Nowy plan 1.3: w działach bez szukania notatek w tym samym miejscu stoi przycisk w kształcie pola.
            Otwiera paletę, więc pasek nie jest pusty, a szukanie jest pod ręką w każdym widoku. */}
        {!viewSearches && onOpenPalette && (
          <button type="button" onClick={onOpenPalette} aria-keyshortcuts="Control+K"
            className="hidden sm:flex w-full max-w-md items-center gap-2 rounded-card border border-border bg-muted/60 py-2.5 pl-3 pr-2 text-sm text-muted-foreground transition-colors duration-fast hover:bg-muted hover:text-foreground outline-hidden focus-visible:ring-2 focus-visible:ring-ring">
            <Search className="size-4" aria-hidden />
            <span className="flex-1 truncate text-left">Szukaj i polecenia…</span>
            <kbd className="rounded-field border border-border bg-background px-1.5 py-0.5 font-mono text-2xs">Ctrl+K</kbd>
          </button>
        )}

        <div className="flex shrink-0 items-center gap-1">
          {/* Szukanie na telefonie w grupie ikon po prawej, nie samotnie na środku paska. */}
          {!viewSearches && onOpenPalette && (
            <IconButton asChild className="sm:hidden">
              <motion.button onClick={onOpenPalette} aria-label="Szukaj i polecenia">
                <Search className="size-5" />
              </motion.button>
            </IconButton>
          )}
          {!sidebarOpen && (
            <IconButton asChild className="hidden sm:inline-flex">
              <motion.button
                initial={{ opacity: 0, scale: 0.5 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={tween.enter}
                {...themePress.handlers}
                onClick={() => { if (!themePress.shouldSkipClick()) onToggleTheme(); }}
                title="Przytrzymaj albo prawy przycisk: zestawy wyglądu"
                aria-label="Tryb ciemny"
                aria-pressed={dark}
              >
                {/* Słońce i księżyc zamieniają się obrotem — ikona mówi, co się stanie po kliknięciu.
                    M3.1: nowa ikona (nowy `key`) wkręca się z `@starting-style`; stara znika od razu. */}
                <span
                  key={dark ? "sun" : "moon"}
                  className="inline-flex transition-[opacity,scale,rotate] duration-base ease-out-soft starting:opacity-0 starting:scale-40 starting:-rotate-90"
                >
                  {dark ? <Sun className="size-5" /> : <Moon className="size-5" />}
                </span>
              </motion.button>
            </IconButton>
          )}

          {/* Na telefonie Import/Eksport jest w „Więcej” — nagłówek miał tam pięć ikon. */}
          {/* 1.8: „Zapisano” ma stałe miejsce (`OfflineStatus` rysuje tu przez portal); szerokość zarezerwowana, więc pasek nie skacze. */}
          <span id="save-slot" aria-hidden className="flex w-4 shrink-0 justify-end lg:w-24" />
          <OfflineBadge />
          {onOpenSync && <SyncStatusDot onOpenSync={onOpenSync} />}
          <VaultStatusButton />
          <ImportExportMenu onImport={onImport}>
            <IconButton aria-label="Import / Eksport" title="Import / Eksport" className="hidden sm:inline-flex">
              <FileDown className="size-5" />
            </IconButton>
          </ImportExportMenu>

          {/* W kalendarzu układ, sortowanie i filtry notatek nie robią nic —
              kalendarz rysuje własną projekcję terminów. Poza tym, że kontrolki
              tam kłamią, na 320 px rozpychały nagłówek w poziomie. */}
          {!isAppView(view) && <ViewControls allLabels={allLabels} sortable={view !== "reminders"} inbox={view === "inbox"} />}
        </div>
      </div>
    </header>
  );
}

export const AppHeader = memo(AppHeaderImpl);
