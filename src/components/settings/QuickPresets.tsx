import { useEffect, useState } from "react";
import { BookmarkPlus, Check, RotateCcw, Star } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { applyAppearanceValues, resetAppearance } from "@/lib/appearanceCode";
import { applyValues, firstFreeSlot, isPresetActive, PRESETS, readSlot, restoreSlot, saveSlot, SLOT_COUNT, slotSummary } from "@/lib/appearancePresets";
import { PRESET_ICON } from "./presetIcons";
import { toastWithUndo } from "@/lib/undoToast";
import { QUICK_PRESETS_EVENT } from "@/lib/quickPresets";
import { cardVariant } from "@/components/ui/card";
import { cn } from "@/lib/utils";


const readSlots = () => Array.from({ length: SLOT_COUNT }, (_, i) => readSlot(i + 1));

/**
 * Szybkie zestawy wyglądu (plan motywów 1.3, druga część): przytrzymanie przełącznika jasności w nagłówku
 * albo kafelka „Tryb ciemny” w „Więcej” otwiera to okienko. Budowa, Noc, Czytanie, Oszczędny, własne Mój 1–3
 * (z opisem, co zapisano) i domyślny wygląd, każdy z „Cofnij”. Włączony zestaw ma ptaszek.
 * „Zapisz bieżący wygląd” (decyzja 2026-11-30) zapisuje do pierwszego wolnego miejsca; gdy wszystkie są zajęte,
 * pyta, które zastąpić. Zapis też ma „Cofnij”.
 * Montuje go `QuickPresetsHost` przy pierwszym otwarciu, więc zaczyna otwarty; kolejne otwarcia łapie sam.
 */
export function QuickPresets() {
  const [open, setOpen] = useState(true);
  const [slots, setSlots] = useState(readSlots);
  const [replacing, setReplacing] = useState(false);
  const refresh = () => setSlots(readSlots());

  useEffect(() => {
    const on = () => { refresh(); setReplacing(false); setOpen(true); };
    window.addEventListener(QUICK_PRESETS_EVENT, on);
    return () => window.removeEventListener(QUICK_PRESETS_EVENT, on);
  }, []);

  function pick(name: string, before: Record<string, string>) {
    setOpen(false);
    toastWithUndo(`Zestaw: ${name}`, () => applyAppearanceValues(before, { replace: true }));
  }

  function save(n: number) {
    const before = saveSlot(n);
    setReplacing(false);
    refresh();
    toastWithUndo(`Zapisano wygląd jako Mój ${n}`, () => { restoreSlot(n, before); refresh(); });
  }

  function saveCurrent() {
    const n = firstFreeSlot();
    if (n === null) setReplacing(true);
    else save(n);
  }

  const row = cn(cardVariant("inset"), "pressable flex w-full items-center gap-3 px-3 py-2.5 text-left hover:bg-muted/60 coarse:min-h-11");
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="max-w-sm rounded-card" data-testid="quick-presets">
        <DialogHeader>
          <DialogTitle>Zestaw wyglądu</DialogTitle>
          <DialogDescription>Jednym stuknięciem. Każdą zmianę cofniesz z komunikatu.</DialogDescription>
        </DialogHeader>
        <div className="space-y-1.5">
          {PRESETS.map((p) => {
            const Icon = PRESET_ICON[p.id];
            const on = open && isPresetActive(p.values);
            return (
              <button key={p.id} type="button" className={row} aria-pressed={on} onClick={() => pick(p.label, applyValues(p.values, { full: false }))}>
                <Icon className="size-5 shrink-0 text-primary-ink" aria-hidden />
                <span className="min-w-0 flex-1"><span className="block text-sm font-semibold">{p.label}</span><span className="block text-2xs text-muted-foreground">{p.desc}</span></span>
                {on && <Check className="size-4 shrink-0 text-primary-ink" aria-label="Włączony" />}
              </button>
            );
          })}
          {slots.map((saved, i) => saved && (
            <button key={i} type="button" className={row} onClick={() => pick(`Mój ${i + 1}`, applyValues(saved, { full: true }))}>
              <Star className="size-5 shrink-0 text-primary-ink" aria-hidden />
              <span className="min-w-0"><span className="block text-sm font-semibold">Mój {i + 1}</span><span className="block truncate text-2xs text-muted-foreground">{slotSummary(saved)}</span></span>
            </button>
          ))}
          <button type="button" className={row} onClick={() => pick("domyślny", resetAppearance())}>
            <RotateCcw className="size-5 shrink-0 text-muted-foreground" aria-hidden />
            <span className="text-sm font-semibold">Domyślny wygląd</span>
          </button>
        </div>
        {replacing ? (
          <div role="group" aria-labelledby="quick-presets-replace" className="space-y-2 border-t border-border pt-3">
            <p id="quick-presets-replace" className="text-sm">Trzy miejsca są zajęte. Który zestaw zastąpić bieżącym wyglądem?</p>
            <div className="flex flex-wrap gap-2">
              {slots.map((_, i) => <Button key={i} type="button" size="sm" variant="outline" onClick={() => save(i + 1)}>Mój {i + 1}</Button>)}
              <Button type="button" size="sm" variant="ghost" onClick={() => setReplacing(false)}>Anuluj</Button>
            </div>
          </div>
        ) : (
          <Button type="button" variant="outline" className="w-full" onClick={saveCurrent}>
            <BookmarkPlus className="size-4" aria-hidden />Zapisz bieżący wygląd
          </Button>
        )}
      </DialogContent>
    </Dialog>
  );
}
