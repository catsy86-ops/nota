import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { fold } from "@/lib/fold";
import type { DxfLayer } from "@/lib/plans/dxf/parse";
import { rgbCss } from "@/lib/plans/dxf/aci";
import { planHeading, planSection } from "./planUi";

/** Od tylu warstw pokazujemy pole szukania. */
const SEARCH_FROM = 8;

/**
 * Panel „Warstwy” (plan końcowy P6): szukanie, wszystkie/żadna, kolor i liczba linii warstwy. Ukryte warstwy zapisują
 * się w analizie (`l␁pid`, synchronizują się); bez zapisu — domyślne z pliku (wyłączone i zamrożone ukryte).
 */
export function LayersSection({ layers, hidden, onHidden }: {
  layers: readonly DxfLayer[];
  hidden: readonly string[] | null;
  onHidden: (names: string[]) => void;
}) {
  const [query, setQuery] = useState("");
  const off = useMemo(() => new Set(hidden ?? layers.filter((l) => l.off).map((l) => l.name)), [hidden, layers]);
  const q = fold(query.trim());
  const shown = q ? layers.filter((l) => fold(l.name).includes(q)) : layers;
  const visible = layers.length - layers.filter((l) => off.has(l.name)).length;
  const toggle = (name: string, on: boolean) => {
    const next = new Set(off);
    if (on) next.delete(name); else next.add(name);
    onHidden([...next]);
  };
  return (
    <section className={planSection} aria-label="Warstwy rysunku" data-testid="plan-layers">
      <h3 className={planHeading}>Warstwy <span className="font-mono text-sm font-normal tabular-nums text-muted-foreground">{visible} z {layers.length}</span></h3>
      {layers.length >= SEARCH_FROM && (
        <Input type="search" enterKeyHint="search" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Szukaj warstwy" placeholder="np. ZW, KAN, ARCH" className="coarse:h-11" />
      )}
      <div className="grid grid-cols-2 gap-2">
        <Button type="button" variant="outline" onClick={() => onHidden([])} className="pressable coarse:h-11">Wszystkie</Button>
        <Button type="button" variant="outline" onClick={() => onHidden(layers.map((l) => l.name))} className="pressable coarse:h-11">Żadna</Button>
      </div>
      <ul className="max-h-64 space-y-0.5 overflow-y-auto">
        {shown.map((l) => (
          <li key={l.name}>
            <label className="flex min-h-10 items-center gap-2 rounded-field px-1 text-sm hover:bg-muted/50 coarse:min-h-11">
              <Checkbox checked={!off.has(l.name)} onCheckedChange={(v) => toggle(l.name, v === true)} aria-label={`Warstwa ${l.name}`} />
              <span aria-hidden className="size-3 shrink-0 rounded-full border border-border/60" style={{ background: rgbCss(l.color) }} />
              <span className="min-w-0 flex-1 truncate">{l.name}</span>
              <span className="shrink-0 font-mono text-xs tabular-nums text-muted-foreground">{l.count}</span>
            </label>
          </li>
        ))}
      </ul>
    </section>
  );
}
