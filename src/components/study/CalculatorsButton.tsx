import { lazy, Suspense, useState } from "react";
import { Calculator } from "lucide-react";
import { Dialog, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { ResponsiveDialogContent } from "@/components/ui/responsive-dialog";
import { cn } from "@/lib/utils";
import { useTrackUse } from "@/lib/study/usage";
import { useWakeLock } from "@/hooks/useWakeLock";

const CalculatorsBody = lazy(() => import("./CalculatorsSheet").then((m) => ({ default: m.CalculatorsBody })));

/**
 * Kalkulatory na budowę: przycisk obok ściągi wysokości w nagłówku działu i okno. Same kalkulatory
 * (`CalculatorsSheet.tsx`) dociągają się przy pierwszym otwarciu — nie ważą w paczce Pracy (P1.2).
 */
export function CalculatorsButton({ variant = "pill", className }: { variant?: "pill" | "icon"; className?: string }) {
  const [open, setOpen] = useState(false);
  useTrackUse("kalkulatory", open);
  // Q3.1: przy liczeniu na budowie ręce są zajęte — ekran nie gaśnie, dopóki okno jest otwarte.
  useWakeLock(open);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={variant === "icon" ? "Kalkulatory" : undefined}
        title="Spadek, próba wodna, pojemność, wydłużenie, ciśnienie, gwinty"
        className={cn(
          "pressable inline-flex items-center gap-2 text-muted-foreground hover:text-foreground",
          variant === "pill" && "rounded-full border border-border px-3 py-1.5 text-sm hover:bg-muted coarse:min-h-11",
          variant === "icon" && "size-9 justify-center rounded-full border border-border hover:bg-muted coarse:size-11",
          className,
        )}
      >
        <Calculator className="size-4" aria-hidden />
        {variant !== "icon" && "Kalkulatory"}
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <ResponsiveDialogContent className="max-h-sheet overflow-y-auto sm:max-w-lg" data-testid="calculators">
          <div className="pr-8">
            <DialogTitle className="font-display text-lg">Kalkulatory</DialogTitle>
            <DialogDescription className="text-xs">Liczby z materiału G-HEAT, norm i kart producentów — źródło pod każdym kalkulatorem. W razie wątpliwości — projekt albo Grzegorz.</DialogDescription>
          </div>
          {open && (
            <Suspense fallback={<p className="ui-hint" aria-live="polite">Ładowanie kalkulatorów…</p>}>
              <CalculatorsBody />
            </Suspense>
          )}
        </ResponsiveDialogContent>
      </Dialog>
    </>
  );
}
