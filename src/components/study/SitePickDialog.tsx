import { useMemo, useState } from "react";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { ResponsiveDialogContent } from "@/components/ui/responsive-dialog";
import { fold } from "@/lib/fold";
import type { SiteInfo } from "@/lib/study/sites";
import { tradeOf, tradePack } from "@/lib/study/trades/registry";
import { cn } from "@/lib/utils";

/** Od tylu budów rząd pigułek na Budowie ustępuje kilku ostatnim i liście z szukaniem (audyt E23). */
export const PICK_FROM = 7;
export const PICK_RECENT = 4;

/** Wybór budowy z pełnej listy: szukanie po nazwie i adresie, nazwy w całości (podobne początki da się odróżnić). */
export function SitePickDialog({ sites, currentId, onPick, onOpenChange }: { sites: readonly SiteInfo[]; currentId: string; onPick: (s: SiteInfo) => void; onOpenChange: (open: boolean) => void }) {
  const [query, setQuery] = useState("");
  const mixed = new Set(sites.map(tradeOf)).size > 1;
  const meta = (s: SiteInfo) => [mixed && tradePack(tradeOf(s)).label, s.address].filter(Boolean).join(" · ");
  const shown = useMemo(() => {
    const words = fold(query).split(/\s+/).filter(Boolean);
    return sites.filter((s) => { const text = fold(`${s.name} ${s.address ?? ""}`); return words.every((w) => text.includes(w)); });
  }, [sites, query]);
  return (
    <Dialog open onOpenChange={onOpenChange}>
      <ResponsiveDialogContent className="sm:max-w-md" data-testid="site-pick">
        <DialogHeader>
          <DialogTitle>Zmień budowę</DialogTitle>
          <DialogDescription>Od ostatnio używanej.</DialogDescription>
        </DialogHeader>
        <Input type="search" enterKeyHint="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Nazwa albo adres" aria-label="Szukaj budowy" className="coarse:h-11" />
        {shown.length === 0 && <p role="status" className="text-sm text-muted-foreground">Żadna budowa nie pasuje do „{query.trim()}”.</p>}
        <ul className="-mx-1 max-h-96 space-y-1 overflow-y-auto px-1" aria-label="Budowy">
          {shown.map((s) => (
            <li key={s.id}>
              <Button type="button" variant="outline" aria-current={s.id === currentId || undefined} onClick={() => { onPick(s); onOpenChange(false); }}
                className={cn("h-auto w-full justify-between gap-2 whitespace-normal py-2 text-left coarse:min-h-11", s.id === currentId && "border-primary bg-primary/10")}>
                <span className="min-w-0">
                  <span className="block break-words">{s.name}</span>
                  {meta(s) && <span className="block break-words text-xs font-normal text-muted-foreground">{meta(s)}</span>}
                </span>
                {s.id === currentId && <Check className="size-4 shrink-0 text-primary-ink" aria-hidden />}
              </Button>
            </li>
          ))}
        </ul>
      </ResponsiveDialogContent>
    </Dialog>
  );
}
