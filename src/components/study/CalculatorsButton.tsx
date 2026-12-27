import { lazy, Suspense, useState } from "react";
import { Calculator } from "lucide-react";
import { Dialog, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { ResponsiveDialogContent } from "@/components/ui/responsive-dialog";
import { cn } from "@/lib/utils";
import { useTrackUse } from "@/lib/study/usage";
import { useWakeLock } from "@/hooks/useWakeLock";
import { tradePack } from "@/lib/study/trades/registry";
import type { CalculatorId } from "@/lib/study/trades/types";
import { useTradePrefs } from "@/lib/study/tradePrefs";
import { useTrade } from "./tradeContext";

const CalculatorsBody = lazy(() => import("./CalculatorsSheet").then((m) => ({ default: m.CalculatorsBody })));

/** Krótkie nazwy do podpowiedzi przycisku (tu, bo `CalculatorsSheet` dociąga się dopiero po otwarciu). */
const SHORT_NAME: Record<CalculatorId, string> = {
  slope: "spadek", "water-test": "próba wodna", volume: "pojemność", expansion: "wydłużenie", pressure: "ciśnienie", threads: "gwinty",
  "voltage-drop": "spadek napięcia", "cable-size": "przekrój i zabezpieczenie", "cable-length": "długość kabla",
  "max-loop": "pętla zwarcia", "home-power": "moc mieszkania", "board-modules": "wielkość rozdzielnicy",
};

/**
 * Kalkulatory na budowę: przycisk obok ściągi wysokości w nagłówku działu i okno. Same kalkulatory
 * (`CalculatorsSheet.tsx`) dociągają się przy pierwszym otwarciu — nie ważą w paczce Pracy (P1.2).
 */
export function CalculatorsButton({ variant = "pill", className }: { variant?: "pill" | "icon"; className?: string }) {
  const [open, setOpen] = useState(false);
  useTrackUse("kalkulatory", open);
  // Q3.1: przy liczeniu na budowie ręce są zajęte — ekran nie gaśnie, dopóki okno jest otwarte.
  useWakeLock(open);
  // Najpierw branża tego miejsca (budowy albo domyślna), potem pozostałe włączone.
  const trade = useTrade();
  const { on } = useTradePrefs();
  const trades = [trade, ...on.filter((t) => t !== trade)];
  const names = trades.flatMap((t) => tradePack(t).calculators).map((id) => SHORT_NAME[id]).join(", ");
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={variant === "icon" ? "Kalkulatory" : undefined}
        title={names.charAt(0).toUpperCase() + names.slice(1)}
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
            <DialogTitle>Kalkulatory</DialogTitle>
            <DialogDescription>{tradePack(trade).calculatorsAbout}</DialogDescription>
          </div>
          {open && (
            <Suspense fallback={<p className="ui-hint" aria-live="polite">Ładowanie kalkulatorów…</p>}>
              <CalculatorsBody trades={trades} />
            </Suspense>
          )}
        </ResponsiveDialogContent>
      </Dialog>
    </>
  );
}
