import { useState } from "react";
import { Gavel } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { ResponsiveDialogContent, ResponsiveDialogFooter } from "@/components/ui/responsive-dialog";
import { haptic } from "@/lib/haptics";
import { toastWithUndo } from "@/lib/undoToast";
import { addMarkedNote, removeJournalEntry } from "@/lib/study/journalActions";
import { DECIDED_BY_MAX } from "@/lib/study/journalEntry";
import type { SiteInfo } from "@/lib/study/sites";
import { sitePack } from "@/lib/study/trades/registry";

/**
 * P2.2 „Decyzja inwestora” w segmencie Dziś: co ustalono i kto zdecydował, zapisane w dzienniku jako wyróżniona notatka
 * (na osi i w PDF dziennika). Zdjęcie dodaje się potem w zwykłej edycji wpisu.
 */
export function SiteDecisionButton({ site }: { site: SiteInfo }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [who, setWho] = useState("");

  function start() {
    setText("");
    setWho(site.investor || "");
    setOpen(true);
  }

  function save() {
    const e = addMarkedNote({ site: site.name, text, decidedBy: who });
    if (!e) return;
    haptic("success");
    setOpen(false);
    toastWithUndo(`Zapisano decyzję: ${e.decidedBy}`, () => removeJournalEntry(e.id));
  }

  return (
    <>
      <Button type="button" variant="outline" onClick={start} className="w-full coarse:h-11" data-testid="site-decision-open">
        <Gavel className="size-4" aria-hidden />Decyzja inwestora
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <ResponsiveDialogContent className="gap-0 p-0 sm:max-w-md" data-testid="site-decision">
          <div className="space-y-1 border-b border-border px-5 pb-4 pt-5 pr-12">
            <DialogTitle>Decyzja inwestora</DialogTitle>
            <DialogDescription className="text-xs">Co ustalono na budowie „{site.name}”. Wpis będzie wyróżniony w dzienniku i w PDF.</DialogDescription>
          </div>
          <form className="space-y-3 px-5 py-4" onSubmit={(e) => { e.preventDefault(); save(); }}>
            <label className="block space-y-1 text-sm">
              <span className="font-medium">Co ustalono</span>
              <textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} maxLength={2000} autoFocus
                placeholder={`np. ${sitePack(site).examples.decision}`}
                className="w-full rounded-field border border-input bg-background px-3 py-2 text-base outline-hidden focus:ring-2 focus:ring-ring sm:text-sm" />
            </label>
            <label className="block space-y-1 text-sm">
              <span className="font-medium">Kto zdecydował</span>
              <input value={who} onChange={(e) => setWho(e.target.value)} maxLength={DECIDED_BY_MAX} placeholder="Inwestor" autoComplete="off"
                className="h-10 w-full rounded-field border border-input bg-background px-3 text-base outline-hidden focus:ring-2 focus:ring-ring coarse:h-11 sm:text-sm" />
            </label>
            <ResponsiveDialogFooter className="grid grid-cols-2 gap-2 pt-1 sm:grid sm:space-x-0">
              <Button type="button" variant="outline" onClick={() => setOpen(false)} className="coarse:h-11">Anuluj</Button>
              <Button type="submit" disabled={!text.trim()} className="coarse:h-11">Zapisz decyzję</Button>
            </ResponsiveDialogFooter>
          </form>
        </ResponsiveDialogContent>
      </Dialog>
    </>
  );
}
