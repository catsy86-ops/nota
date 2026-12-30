import { Suspense, useState } from "react";
import { lazyPart } from "@/lib/lazyOptional";
import { BookOpen, CalendarRange, Plus, Pencil, ShoppingCart, ChevronDown } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { LIST_TEMPLATES, listTemplateChecklist } from "@/lib/listTemplates";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { NoteColor, ChecklistItem } from "@/hooks/useNotes";
import type { PeriodKind } from "@/lib/periodNote";
// Okno własnego szablonu ładowane przy pierwszym otwarciu.
const CustomTemplateDialog = lazyPart(() => import("@/components/CustomTemplateDialog").then((m) => ({ default: m.CustomTemplateDialog })));
import { useCustomTemplates, type CustomTemplate } from "@/lib/customTemplates";
import { renderTemplate } from "@/lib/templateVars";
import { TEMPLATES } from "@/components/templateChoices";

interface Props {
  onPick: (
    title: string,
    content: string,
    color: NoteColor,
    labels: string[],
    reminder: number | null,
    images: string[],
    checklist: ChecklistItem[],
  ) => void;
  onCreateLabel: (label: string) => void;
  /** Notatka dnia nie jest szablonem: otwiera (albo tworzy) jedną notatkę na dzień. */
  onDailyNote: () => void;
  /** Tydzień i miesiąc działają jak notatka dnia: jedna notatka na okres. */
  onPeriodNote: (kind: PeriodKind) => void;
}

const chipClass = "group shrink-0 flex items-center gap-1.5 pl-2.5 pr-3 py-1.5 rounded-field text-xs font-medium border border-border/60 bg-card hover:border-primary/40 hover:bg-primary/5 hover:text-primary-ink transition-colors coarse:min-h-11";

export function QuickTemplates({ onPick, onCreateLabel, onDailyNote, onPeriodNote }: Props) {
  const custom = useCustomTemplates();
  // `undefined` = dialog zamknięty, `null` = nowy szablon, obiekt = edycja.
  const [editing, setEditing] = useState<CustomTemplate | null | undefined>(undefined);
  return (
    <>
    <div
      // Telefon: wygaszona krawędź (`scroll-fade-x`) mówi, że pasek przewija się w bok. Od `sm` bez maski, jak dotąd:
      // widoczny cienki pasek przewijania wystarcza, a maska wygaszałaby jego końce.
      className="flex items-center gap-2 overflow-x-auto scrollbar-thin scroll-fade-x sm:animate-none pb-1 -mx-1 px-1"
    >
      <span className="section-caps shrink-0 mr-1">
        Szablony
      </span>
      <button
        type="button"
        onClick={onDailyNote}
        title="Jedna notatka na dzień — kolejne kliknięcie dopisuje do dzisiejszej"
        className={chipClass}
      >
        <BookOpen className="size-3.5" />
        <span>Notatka dnia</span>
      </button>
      <button
        type="button"
        onClick={() => onPeriodNote("week")}
        title="Jedna notatka na tydzień — kolejne kliknięcie otwiera tę samą"
        className={chipClass}
      >
        <CalendarRange className="size-3.5" />
        <span>Notatka tygodnia</span>
      </button>
      <button
        type="button"
        onClick={() => onPeriodNote("month")}
        title="Jedna notatka na miesiąc — kolejne kliknięcie otwiera tę samą"
        className={chipClass}
      >
        <CalendarRange className="size-3.5" />
        <span>Notatka miesiąca</span>
      </button>
      {TEMPLATES.map((t) => {
        const Icon = t.icon;
        return (
          <button
            key={t.id}
            type="button"
            onClick={() => {
              const data = t.build();
              data.labels.forEach(onCreateLabel);
              onPick(data.title, data.content, t.color, data.labels, null, [], data.checklist);
            }}
            className={chipClass}
          >
            <Icon className="size-3.5" />
            <span>{t.label}</span>
          </button>
        );
      })}
      {/* Listy codzienne (NN-2) w jednym menu — sześć chipów więcej nie zmieściłoby się w pasku. */}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button type="button" variant="ghost" className={cn(chipClass, "h-auto")} title="Zakupy, pakowanie, sprzątanie i inne listy">
            <ShoppingCart className="size-3.5" />
            <span>Listy</span>
            <ChevronDown className="size-3.5" aria-hidden />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-56">
          {LIST_TEMPLATES.map((t) => (
            <DropdownMenuItem
              key={t.id}
              className="coarse:min-h-11"
              onSelect={() => {
                t.labels.forEach(onCreateLabel);
                onPick(t.label, "", t.color, [...t.labels], null, [], listTemplateChecklist(t));
              }}
            >
              <span aria-hidden className="mr-1.5">{t.emoji}</span>{t.label}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      {custom.map((t) => (
        <span key={t.id} className="group/tpl shrink-0 flex items-center">
          <button
            type="button"
            onClick={() => {
              const now = new Date();
              t.labels.forEach(onCreateLabel);
              onPick(renderTemplate(t.title, now), renderTemplate(t.content, now), "default", t.labels, null, [], []);
            }}
            title="Własny szablon — zmienne ({{data}} itd.) podstawią się przy tworzeniu"
            className={`${chipClass} rounded-r-none`}
          >
            <span aria-hidden>{t.emoji || "📄"}</span>
            <span>{t.name}</span>
          </button>
          <button
            type="button"
            onClick={() => setEditing(t)}
            aria-label={`Edytuj szablon: ${t.name}`}
            className="self-stretch px-1.5 rounded-r-lg border border-l-0 border-border/60 bg-card text-muted-foreground hover:text-primary-ink hover:bg-primary/5 transition-colors"
          >
            <Pencil className="size-3.5" />
          </button>
        </span>
      ))}
      <button type="button" onClick={() => setEditing(null)} className={chipClass} title="Zapisz własny szablon ze zmiennymi, np. {{data}}">
        <Plus className="size-3.5" />
        <span>Własny</span>
      </button>
    </div>
    {editing !== undefined && (
      <Suspense fallback={null}><CustomTemplateDialog key={editing?.id ?? "new"} template={editing} onOpenChange={(o) => { if (!o) setEditing(undefined); }} /></Suspense>
    )}
    </>
  );
}
