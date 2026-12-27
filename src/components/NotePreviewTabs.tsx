import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";

export type PreviewTab = "edit" | "preview";

const TABS = [["edit", "Edycja"], ["preview", "Podgląd"]] as const;

/**
 * Zakładki „Edycja” / „Podgląd” edytora na telefonie (od `sm` ukryte, oba pola stoją obok siebie). Osobny plik ładowany
 * leniwie, bo `ui/tabs` nie jedzie w paczce startowej. Panele rysuje `NoteEditor` (`<id>-edit`, `<id>-preview`), więc
 * dołożenie zakładek nie montuje pola treści od nowa.
 */
export function NotePreviewTabs({ id, value, onChange }: { id: string; value: PreviewTab; onChange: (tab: PreviewTab) => void }) {
  return (
    <Tabs value={value} onValueChange={(v) => onChange(v as PreviewTab)}>
      <TabsList
        variant="plain"
        aria-label="Edycja i podgląd"
        className="mb-2 flex gap-1 sm:hidden"
        // W kaflu te same klawisze przenoszą fokus po siatce notatek (`gridKeyboardNav`, nasłuch na `window`).
        onKeyDown={(e) => { if (/^(Arrow|Home$|End$)/.test(e.key)) e.stopPropagation(); }}
      >
        {TABS.map(([tab, label]) => (
          <TabsTrigger key={tab} variant="plain" value={tab} id={`${id}-${tab}-tab`} aria-controls={`${id}-${tab}`} asChild>
            <Button
              variant="outline"
              size="sm"
              className={cn("h-8 flex-1 text-xs font-normal coarse:h-11", value === tab ? "border-primary/60 bg-primary/10 text-primary-ink" : "text-muted-foreground")}
            >
              {label}
            </Button>
          </TabsTrigger>
        ))}
      </TabsList>
    </Tabs>
  );
}
