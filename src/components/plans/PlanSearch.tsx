import { ScanText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PLAN_HITS_MAX, type PlanHit } from "@/lib/plans/search";
import { cn } from "@/lib/utils";
import { planHeading, planSection } from "./planUi";

/**
 * „Szukaj na planie” (P3 planu końcowego): pole, liczba trafień i lista — stuknięcie pokazuje napis na środku planu.
 * Bez tekstu do przeszukania (rysunek bez warstwy tekstu, np. pismo SHX z linii, albo zrzut bez OCR) — zachęta do OCR.
 */
export function SearchSection({ query, onQuery, hits, hitId, onHit, searchable, loading, ocrBusy, onOcr }: {
  query: string;
  onQuery: (q: string) => void;
  hits: readonly PlanHit[];
  hitId: string | null;
  onHit: (hit: PlanHit) => void;
  /** Czy jest co przeszukać: tekst PDF albo opisy z OCR. */
  searchable: boolean;
  /** Tekst PDF jeszcze się czyta. */
  loading: boolean;
  ocrBusy: boolean;
  onOcr: () => void;
}) {
  const q = query.trim();
  return (
    <section className={planSection} aria-label="Szukaj na planie" data-testid="plan-search">
      <h3 className={planHeading}>Szukaj na planie</h3>
      <form role="search" onSubmit={(e) => { e.preventDefault(); if (hits[0]) onHit(hits[0]); }}>
        <Input type="search" value={query} onChange={(e) => onQuery(e.target.value)} aria-label="Szukaj na planie" enterKeyHint="search"
          placeholder="np. Ø20, WC, pion" className="coarse:h-11" />
      </form>
      {loading && <p className="ui-hint" aria-live="polite">Czytam tekst rysunku…</p>}
      {!loading && !searchable && (
        <div className="space-y-2">
          <p className="text-sm text-muted-foreground">Rysunek nie ma warstwy tekstu — rozpoznaj tekst (OCR), żeby go przeszukać.</p>
          <Button type="button" variant="outline" onClick={onOcr} disabled={ocrBusy} className="pressable w-full gap-1.5 coarse:h-11">
            <ScanText className="size-4" aria-hidden />Rozpoznaj tekst (OCR)
          </Button>
        </div>
      )}
      {q && searchable && (
        <>
          <p className="ui-hint" aria-live="polite" data-testid="plan-search-count">
            {hits.length === 0 ? `Brak „${q}” na planie` : hits.length >= PLAN_HITS_MAX ? `Pierwsze ${PLAN_HITS_MAX} trafień — zawęź szukanie` : `Trafienia: ${hits.length}`}
          </p>
          {hits.length > 0 && (
            <ul className="max-h-48 space-y-0.5 overflow-y-auto">
              {hits.map((h) => (
                <li key={h.id}>
                  <button type="button" onClick={() => onHit(h)} aria-current={h.id === hitId || undefined}
                    className={cn("flex min-h-10 w-full items-center gap-2 rounded-field px-2 text-left text-sm hover:bg-muted/60 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring coarse:min-h-11",
                      h.id === hitId && "bg-primary/10 text-primary-ink")}>
                    <span className="min-w-0 flex-1 truncate">{h.text}</span>
                    <span className="shrink-0 font-mono text-[11px] text-muted-foreground">{h.from === "pdf" ? "PDF" : "OCR"}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}
