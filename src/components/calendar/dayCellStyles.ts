import { cn } from "@/lib/utils";

/**
 * Wspólny wygląd siatki miesiąca — Kalendarz przypomnień i Grafik mają
 * te same komórki, nagłówki dni, znacznik „dziś”, weekendy i święta.
 */

/** Nagłówek dnia tygodnia („Pon”, zdaniem — nowy plan 2.6); sobota i niedziela (indeks 5 i 6) w kolorze marki. */
export const weekdayHeadClass = (i: number) =>
  cn("text-xs font-medium capitalize text-center py-1.5", i >= 5 ? "text-primary-ink" : "text-muted-foreground");

/**
 * Komórka dnia bez rozmiaru — wysokość zależy od tego, co komórka pokazuje. Pełne tło: kratka tła nie prześwituje.
 */
export const dayCellClass = (inMonth: boolean, today = false) => cn(
  "relative rounded-card border text-left transition-colors outline-hidden",
  // Obramowanie „dziś” oddycha — bardzo subtelnie (CSS `today-breath`, wyłączone przy reduced motion).
  today && inMonth && "today-breath",
  "focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-1 focus-visible:ring-offset-background",
  // Dzień spoza miesiąca: szary tekst, nie przezroczystość — przy opacity czerwone święto znikało w ciemnym motywie.
  inMonth ? "border-border/50 bg-card hover:border-primary/40 hover:shadow-elevation-1 dark:border-transparent dark:hover:border-primary/40" : "border-transparent text-muted-foreground",
  // Dzisiejszy dzień ma delikatne tło marki, nie tylko kółko przy numerze.
  today && inMonth && "bg-[color-mix(in_srgb,var(--primary)_5%,var(--card))]",
);

/**
 * Cienka krawędź dnia bieżącego miesiąca w Kalendarzu (2.10). Z koloru tekstu, nie z `--border`: ta przy domyślnym
 * `--frame-mix` 30% jest na karcie niewidoczna, a pusty miesiąc wyglądał wtedy jak luźne cyfry.
 */
export const calendarDayEdgeClass = "border-foreground/12 dark:border-foreground/12";

/** Numer dnia: „dziś” w kółku marki, święto pogrubione (czerwone w bieżącym miesiącu). */
export const dayNumberClass = ({ today, holiday, inMonth }: { today: boolean; holiday: boolean; inMonth: boolean }) => cn(
  "text-xs font-medium tabular-nums size-5 flex items-center justify-center rounded-full shrink-0",
  today ? "bg-primary text-primary-foreground" : holiday && cn("font-bold", inMonth && "text-destructive-ink"),
);

/** Nazwa święta pod numerem (od `sm`); na telefonie zostaje kropka `holidayDotClass`. */
export const holidayNameClass = (inMonth: boolean, container = false) => cn(container ? "hidden @[6rem]:block" : "hidden sm:block", "text-2xs leading-tight truncate", inMonth && "text-destructive-ink");

export const holidayDotClass = (inMonth: boolean, container = false) => cn(container ? "@[6rem]:hidden" : "sm:hidden", "size-1.5 rounded-full", inMonth ? "bg-destructive" : "bg-muted-foreground");
