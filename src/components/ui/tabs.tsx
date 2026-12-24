import * as React from "react";
import * as TabsPrimitive from "@radix-ui/react-tabs";

import { cn } from "@/lib/utils";
import { useSlidingPill } from "./sliding-pill";
import { watchTabSlide } from "./tab-slide";

const Tabs = TabsPrimitive.Root;

// W-1: zakładki mają ten sam wzór co `ToggleGroup` (wariant `segment`) i `Segmented` — tor `bg-muted/60`, wybrana
// pozycja to uniesiona karta z tekstem `primary-ink` i cienkim obrysem w kolorze akcentu. Opis: `docs/komponenty.md`.
// Kartę rysuje `.pill-item` (`motion.css`), a przejazd do nowej zakładki `useSlidingPill` — wspólnie z `Segmented` (3.3).
// Treść wybranej zakładki wjeżdża od strony, w którą idzie wybór (`watchTabSlide`, 3.4) — w obu wariantach.
// `variant="plain"` (jak w `ToggleGroup`): same role, strzałki i pierścień fokusu — wygląd daje miejsce użycia.
type TabsVariant = { variant?: "segment" | "plain" };

const TabsList = React.forwardRef<
  React.ElementRef<typeof TabsPrimitive.List>,
  React.ComponentPropsWithoutRef<typeof TabsPrimitive.List> & TabsVariant
>(({ className, variant = "segment", ...props }, ref) => {
  const track = useSlidingPill(ref, variant === "segment");
  React.useLayoutEffect(() => (track.current ? watchTabSlide(track.current) : undefined), [track]);
  return (
  <TabsPrimitive.List
    ref={track}
    className={cn(
      variant === "segment" && "pill-track inline-flex h-10 items-center justify-center rounded-card bg-muted/60 p-1 text-muted-foreground",
      className,
    )}
    {...props}
  />
  );
});
TabsList.displayName = TabsPrimitive.List.displayName;

const TabsTrigger = React.forwardRef<
  React.ElementRef<typeof TabsPrimitive.Trigger>,
  React.ComponentPropsWithoutRef<typeof TabsPrimitive.Trigger> & TabsVariant
>(({ className, variant = "segment", ...props }, ref) => (
  <TabsPrimitive.Trigger
    ref={ref}
    className={cn(
      "focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:text-faint",
      variant === "segment" && "pill-item inline-flex items-center justify-center whitespace-nowrap rounded-field border border-transparent px-3 py-1.5 coarse:min-h-11 text-sm font-medium transition-colors duration-fast ease-std hover:text-foreground data-[state=active]:font-semibold data-[state=active]:text-primary-ink",
      className,
    )}
    {...props}
  />
));
TabsTrigger.displayName = TabsPrimitive.Trigger.displayName;

const TabsContent = React.forwardRef<
  React.ElementRef<typeof TabsPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof TabsPrimitive.Content>
>(({ className, ...props }, ref) => (
  <TabsPrimitive.Content
    ref={ref}
    className={cn(
      "mt-2 ring-offset-background focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
      className,
    )}
    {...props}
  />
));
TabsContent.displayName = TabsPrimitive.Content.displayName;

export { Tabs, TabsList, TabsTrigger, TabsContent };
