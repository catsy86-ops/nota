import { Archive, Bell, CalendarDays, CalendarRange, FolderOpen, Tag, Trash, type LucideIcon } from "lucide-react";
import { NotatnikWordmark } from "@/components/NotatnikWordmark";
import type { View, Elsewhere } from "@/hooks/useFilteredNotes";
import { Button } from "@/components/ui/button";
import { StatusPanel } from "@/components/StatusPanel";
import { EmptyIllustration } from "@/components/EmptyIllustration";
import { hasEmptyIllustration } from "@/lib/emptyGlyphs";
import { cn } from "@/lib/utils";
import { modShortcut, TAP } from "@/lib/platform";

export const HEADINGS: Record<View, string> = {
  notes: "Zacznij tworzyć",
  archive: "Archiwum jest puste",
  trash: "Kosz jest pusty",
  reminders: "Nie masz żadnych terminów",
  calendar: "Pusty miesiąc",
  shifts: "Pusty grafik",
  study: "",
  debts: "",
  cwiczenia: "",
  canvas: "",
  plans: "",
  today: "Brak notatek z dzisiaj",
  week: "Brak notatek z tego tygodnia",
  label: "Brak notatek z tą etykietą",
  folder: "Zacznij tworzyć",
  widget: "Zacznij tworzyć",
  inbox: "Skrzynka jest pusta",
};

export const DESCRIPTIONS: Record<View, string> = {
  // Poniżej 768 px pasek „Zapisz notatkę…” jest schowany — nową notatkę robi „+” w dolnej nawigacji.
  notes: typeof matchMedia !== "undefined" && matchMedia("(max-width: 767px)").matches
    ? "Stuknij „+” na dole ekranu — są tam też szablony"
    : `${TAP} „Zapisz notatkę…” powyżej (są tam też szablony) lub naciśnij ` + modShortcut("N"),
  archive: "Odłóż notatkę tutaj: wybierz „Archiwizuj” w jej menu, a na telefonie przesuń kafel w lewo.",
  trash: "Usunięte notatki czekają tu 30 dni, potem znikają na dobre. Przywrócisz je z menu notatki.",
  reminders: "Dodaj termin przyciskiem u góry albo wpisz go w notatce, np. „jutro 9:00”.",
  calendar: `${TAP} dzień, aby dodać przypomnienie`,
  shifts: `Wybierz zmianę i ${TAP.toLowerCase()} dni`,
  study: "",
  debts: "",
  cwiczenia: "",
  canvas: "",
  plans: "",
  today: "Notatka pojawi się tu, gdy ją dziś utworzysz albo zmienisz.",
  week: "Notatki z ostatnich 7 dni pojawią się tu, gdy je utworzysz albo zmienisz.",
  label: "Dodaj etykietę, wpisując #nazwę w treści notatki albo wybierając ją w menu notatki.",
  folder: "Przenieś notatkę do tego folderu z jej menu albo wpisz @nazwę folderu przy zapisie.",
  widget: "",
  inbox: "Pomysł zostanie tu, dopóki nie dostanie folderu albo etykiety.",
};

/**
 * Rysunek kreską „długopisem” (cienka linia w kolorze akcentu, lekko przekrzywiona)
 * w pustych widokach. Notatki mają zamiast niego odręczna litera „G”.
 */
const SKETCHES: Partial<Record<View, LucideIcon>> = {
  archive: Archive,
  trash: Trash,
  reminders: Bell,
  today: CalendarDays,
  week: CalendarRange,
  label: Tag,
  folder: FolderOpen,
};

const ELSEWHERE_LABELS: { key: keyof Elsewhere; view: View; name: string }[] = [
  { key: "notes", view: "notes", name: "Notatkach" },
  { key: "archive", view: "archive", name: "Archiwum" },
  { key: "trash", view: "trash", name: "Koszu" },
];

const HERE: Partial<Record<View, string>> = { notes: "Notatkach", archive: "Archiwum", trash: "Koszu" };

export function EmptyState({ view, search, elsewhere, onGo, onNew, onClearSearch }: { view: View; search: string; elsewhere?: Elsewhere; onGo?: (view: View) => void; onNew?: () => void; onClearSearch?: () => void }) {
  if (search) {
    const hits = ELSEWHERE_LABELS.filter((e) => (elsewhere?.[e.key] ?? 0) > 0);
    return (
      <StatusPanel
        tone="no-results"
        title={`Brak wyników${HERE[view] ? ` w ${HERE[view]}` : " w tym widoku"}`}
        description={`Nic nie znaleziono dla „${search}”. Sprawdź pisownię albo szukaj krótszym słowem. Filtr też można wpisać, np. etykieta:praca albo ma:przypomnienie.`}
        actions={hits.length > 0 && onGo ? (
          <>
            <span className="text-sm text-muted-foreground">Znaleziono gdzie indziej:</span>
            {hits.map((e) => (
              <button
                key={e.key}
                type="button"
                onClick={() => onGo(e.view)}
                className="tap-target text-sm font-medium rounded-full border border-border/60 bg-muted/40 px-3 py-1 text-foreground hover:bg-muted focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              >
                {elsewhere![e.key]} w {e.name}
              </button>
            ))}
          </>
        ) : onClearSearch ? (
          // QoL: wyjście z pustego wyniku jednym kliknięciem, bez szukania „×” w pasku.
          <Button type="button" variant="chip" size="chip-md" onClick={onClearSearch} data-testid="empty-clear-search">
            Wyczyść wyszukiwanie
          </Button>
        ) : undefined}
      />
    );
  }

  const Sketch = SKETCHES[view];
  return (
    <StatusPanel
      tone="empty"
      // Telefon (2.5): mniejszy szkic i odstępy, żeby przycisk stał nad dolnym paskiem także przy 390×664.
      // W Skrzynce i folderze nad pustym stanem stoi jeszcze pole zapisu albo akcje folderu — tam bez rysunku.
      // W Dziś wyżej są karty dnia: sam napis, bo „+” i „Notatka dnia” już widać.
      className={cn("py-2 sm:py-24", view === "inbox" || view === "folder" || view === "today" ? "max-sm:[&>:first-child]:hidden" : "max-sm:[&_.sketch]:h-20 max-sm:[&_.sketch]:w-28")}
      icon={Sketch ?? null}
      art={hasEmptyIllustration(view) ? (
        <EmptyIllustration view={view} />
      ) : Sketch ? undefined : (
        <div className="relative w-64 max-w-full mx-auto mb-6">
          <NotatnikWordmark className="relative" />
        </div>
      )}
      title={HEADINGS[view]}
      description={DESCRIPTIONS[view]}
    >
      {/* Terminy mają „Nowy termin” w główce działu (2.4) — drugi taki sam przycisk tutaj chował się pod paskiem. */}
      {/* W Koszu i Archiwum nowa notatka by nie powstała — tam sam opis. */}
      {onNew && view !== "reminders" && view !== "trash" && view !== "archive" && (
        // Pusty widok: jeden główny przycisk (N-3, plan Notatek 4.6), też w Notatkach — wiersz zapisu bywa schowany na telefonie.
        // Przycisk otwiera nową notatkę (1d planu).
        <div className={cn("mt-4 sm:mt-6 flex justify-center", view === "today" && "max-md:hidden")}>
          <Button type="button" onClick={onNew} className="coarse:h-11">
            {view === "notes" ? "Napisz pierwszą notatkę" : "Nowa notatka"}
          </Button>
        </div>
      )}
      {view === "inbox" && (
        // Skrzynka 4.5: jedno działanie — kursor w polu przechwytywania nad listą.
        <div className="mt-4 sm:mt-6 flex justify-center">
          <Button type="button" onClick={() => document.querySelector<HTMLTextAreaElement>("[data-inbox-capture]")?.focus()} className="coarse:h-11">
            Zapisz pomysł
          </Button>
        </div>
      )}
      {view === "notes" && (
        <div className="fade-quiet fade-quiet-delayed coarse:hidden mt-6 flex flex-wrap items-center justify-center gap-2 max-w-md mx-auto">
          {[
            { k: modShortcut("K"), l: "paleta poleceń" },
            { k: modShortcut("N"), l: "nowa notatka" },
          ].map((s) => (
            <span key={s.k} className="inline-flex items-center gap-1.5 text-xs text-muted-foreground bg-muted/60 border border-border/40 rounded-full px-2.5 py-1">
              <kbd className="font-mono font-semibold text-foreground/80">{s.k}</kbd>
              <span>— {s.l}</span>
            </span>
          ))}
        </div>
      )}
    </StatusPanel>
  );
}
