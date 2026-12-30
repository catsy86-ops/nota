import { Repeat } from "lucide-react";
import { format } from "date-fns";
import { pl } from "date-fns/locale";
import { REPEAT_KIND_LABELS } from "@/lib/reminderRepeat";
import { isOverdueOccurrence } from "@/lib/dueTerms";
import type { Occurrence } from "@/lib/reminderOccurrences";
import { clockRange } from "@/lib/reminderDuration";
import { cn } from "@/lib/utils";

/**
 * Pojedynczy termin w kalendarzu.
 *
 * Wystąpienie serii, które **nie** jest najbliższe, rysuje się przerywanym
 * obramowaniem i bez wypełnienia: to prognoza, a nie zapisany termin. Model
 * trzyma jeden timestamp na notatkę, więc tylko `isNext` da się edytować,
 * przeciągnąć i usunąć — reszta jest rysunkiem i UI nie może obiecywać inaczej.
 */

function occurrenceLabel(occ: Occurrence, title: string, overdue: boolean): string {
  // Całodniowy: bez godziny (K4.1), bo ona nic nie mówi.
  const when = `${format(new Date(occ.at), "d MMMM", { locale: pl })}, ${occ.allDay ? "cały dzień" : clockRange(occ.at, occ.duration)}`;
  const name = title.trim() || "Bez tytułu";
  const repeat = occ.isSeries ? `, powtarza się ${REPEAT_KIND_LABELS[occ.repeat.kind].toLowerCase()}` : "";
  const forecast = occ.isSeries && !occ.isNext ? " (prognoza serii)" : "";
  // Zaległy ≠ załatwiony (K1.1): słowo w nazwie, nie tylko kolor.
  const late = overdue ? ", zaległe" : "";
  return `Przypomnienie: ${name}, ${when}${repeat}${forecast}${late}`;
}

interface ReminderChipProps {
  occurrence: Occurrence;
  title: string;
  /** `true` w panelu dnia — więcej miejsca, więc pełny tytuł i data. */
  detailed?: boolean;
  /** Blok na osi godzin, wyższy niż jeden wiersz: godziny nad tytułem, tytuł się zawija. */
  stacked?: boolean;
  className?: string;
  /** Np. `--i` dla wejścia ze stagger (`chip-slide`). */
  style?: React.CSSProperties;
  /** Natywny `title` z opisem terminu; wyłączamy, gdy chip ma własny podgląd (K3.5). */
  nativeTitle?: boolean;
}

export function ReminderChip({ occurrence, title, detailed = false, stacked = false, className, style, nativeTitle = true }: ReminderChipProps) {
  const isForecast = occurrence.isSeries && !occurrence.isNext;
  const overdue = isOverdueOccurrence(occurrence);

  return (
    <span
      title={nativeTitle ? occurrenceLabel(occurrence, title, overdue) : undefined}
      style={style}
      className={cn(
        "flex items-center gap-1 border px-1 py-px text-left leading-tight",
        // Całodniowy to pasek (ostre rogi, grubsza dolna krawędź), nie pigułka z godziną (K4.1).
        // Cień, nie `border-b-*`: kolejna klasa `border-transparent` skasowałaby kolor krawędzi (twMerge).
        occurrence.allDay ? "rounded-none shadow-[inset_0_-2px_0_var(--chip-ink)]" : "rounded-control",
        detailed ? "text-xs px-2 py-1 gap-1.5" : "text-2xs",
        isForecast
          ? "border-dashed border-[var(--chip-edge)] text-[color-mix(in_srgb,var(--chip-ink)_70%,transparent)]"
          : overdue
            // Czerwony ton i lewa krawędź: zaległy nie wygląda jak załatwiony szary (K1.1).
            ? "border-transparent border-l-2 border-l-destructive bg-destructive/10 text-destructive-ink"
            : "border-transparent bg-[var(--chip-bg)] text-[var(--chip-ink)]",
        stacked && "flex-col items-start gap-0 overflow-hidden",
        className,
      )}
    >
      <span className="font-medium tabular-nums shrink-0">
        {occurrence.allDay ? "cały dzień" : clockRange(occurrence.at, detailed || stacked ? occurrence.duration : undefined)}
      </span>
      {/* Spacja dla czytnika i sterowania głosem: bez niej nazwa brzmi „20:27Odbiór”; w układzie flex jej nie widać. */}
      {" "}
      <span className={stacked ? "w-full wrap-anywhere" : "truncate"}>{title.trim() || "Bez tytułu"}</span>
      {occurrence.isSeries && <Repeat className={cn("shrink-0", detailed ? "size-3.5" : "size-2.5")} />}
    </span>
  );
}
