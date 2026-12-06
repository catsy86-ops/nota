import type { ReactNode } from "react";
import { Dialog, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ResponsiveDialogContent } from "@/components/ui/responsive-dialog";
import { cardVariant } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { haptic } from "@/lib/haptics";

export type JournalToolGroup = "Dzień" | "Materiał" | "Pieniądze";

export interface JournalTool {
  /** `data-testid` kafla — ten sam, co dawnego przycisku w pasku (kontrakt testów). */
  testId: string;
  group: JournalToolGroup;
  label: string;
  icon: ReactNode;
  /** Licznik albo kwota przy kaflu („1”, „dokupić 2”, „450 zł”). */
  badge?: ReactNode;
  title?: string;
  onSelect: () => void;
}

const GROUPS: readonly JournalToolGroup[] = ["Dzień", "Materiał", "Pieniądze"];

const TILE = cn(cardVariant("interactive"), "h-auto min-h-20 flex-col items-start justify-between gap-1.5 px-3 py-2.5 text-left whitespace-normal text-foreground hover:bg-muted coarse:min-h-24 [&_svg]:size-5");

/**
 * W2.3 planu „Praca w pracy”: narzędzia Dziennika (zlecenia, auto, dzień, kilometrówka, księgowa, hurtownia) w jednym
 * arkuszu z kafelkami w grupach — zamiast poziomego paska, z którego na 390 px widać było 2–3 pozycje. Kafel zamyka
 * arkusz i otwiera swoje okno (bez okna w oknie).
 */
export function JournalToolsSheet({ open, onOpenChange, tools }: { open: boolean; onOpenChange: (open: boolean) => void; tools: readonly JournalTool[] }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <ResponsiveDialogContent className="sm:max-w-md" data-testid="journal-tools">
        <DialogHeader>
          <DialogTitle className="font-display">Narzędzia dziennika</DialogTitle>
          <DialogDescription>Dzień na budowie, materiał i rozliczenia.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          {GROUPS.map((g) => {
            const items = tools.filter((t) => t.group === g);
            if (items.length === 0) return null;
            return (
              <section key={g} aria-label={g} className="space-y-1.5">
                <h4 className="ui-meta">{g}</h4>
                <div className="grid grid-cols-2 gap-2">
                  {items.map((t) => (
                    <Button
                      key={t.testId}
                      type="button"
                      variant="ghost"
                      className={TILE}
                      data-testid={t.testId}
                      title={t.title}
                      onClick={() => { haptic("tap"); onOpenChange(false); t.onSelect(); }}
                    >
                      <span className="text-primary-ink" aria-hidden>{t.icon}</span>
                      <span className="flex flex-wrap items-baseline gap-x-1.5">{t.label}{t.badge !== undefined && <span className="text-xs font-normal text-muted-foreground">{t.badge}</span>}</span>
                    </Button>
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      </ResponsiveDialogContent>
    </Dialog>
  );
}
