import { useEffect, useState, useSyncExternalStore } from "react";
import { Combine } from "lucide-react";
import { Button } from "@/components/ui/button";
import { MergePairDialog } from "@/components/MergePairDialog";
import { useEmbeddableById } from "@/hooks/useEmbeddableById";
import { meaningStatus, similarNotes, subscribeMeaning } from "@/lib/ai/meaningIndex";
import { DUPLICATE_SCORE } from "@/lib/ai/suggestions";
import type { Note } from "@/lib/types/note";

/** Najwięcej par na liście — reszta wyjdzie po scaleniu pierwszych. */
const PAIRS_MAX = 8;

/**
 * „Możliwe duplikaty” w porządkowaniu Skrzynki (A-1 planu końcowego): pary notatek ze Skrzynki i ich prawie identyczne
 * odpowiedniki (lokalny model, Faza 9). „Scal…” otwiera podgląd scalenia z „Cofnij”. Prywatne notatki pomijane.
 * Ładowany leniwie przy fladze `meaningSearch`.
 */
export default function InboxDuplicates({ notes }: { notes: readonly Note[] }) {
  const status = useSyncExternalStore(subscribeMeaning, meaningStatus, meaningStatus);
  const byId = useEmbeddableById();
  const [pairs, setPairs] = useState<[string, string][]>([]);
  const [merging, setMerging] = useState<readonly [Note, Note] | null>(null);
  const ids = notes.filter((n) => !n.locked).map((n) => n.id).join(",");
  const ready = status.phase === "ready";

  useEffect(() => {
    if (!ready || !ids) return;
    let live = true;
    void (async () => {
      const seen = new Set<string>();
      const out: [string, string][] = [];
      for (const id of ids.split(",")) {
        if (out.length >= PAIRS_MAX) break;
        for (const h of await similarNotes(id, 3).catch(() => [])) {
          const key = [id, h.id].sort().join("|");
          if (h.score >= DUPLICATE_SCORE && !seen.has(key)) { seen.add(key); out.push([id, h.id]); }
        }
      }
      if (live) setPairs(out);
    })();
    return () => { live = false; };
  }, [ready, ids]);

  const rows = pairs.map(([a, b]) => [byId.get(a), byId.get(b)] as const).filter((p): p is readonly [Note, Note] => !!p[0] && !!p[1] && !p[0].locked && !p[1].locked);
  if (!rows.length) return null;
  const title = (n: Note) => n.title.trim() || "Bez tytułu";
  return (
    <section aria-label="Możliwe duplikaty" className="space-y-1.5 rounded-field border border-warning/40 bg-warning/5 p-3" data-testid="inbox-duplicates">
      <h3 className="title-card">Możliwe duplikaty</h3>
      <ul className="space-y-1">
        {rows.map((p) => (
          <li key={`${p[0].id}|${p[1].id}`} className="flex items-center gap-2 text-sm">
            <span className="min-w-0 flex-1 truncate">{title(p[0])} <span className="text-muted-foreground">≈</span> {title(p[1])}</span>
            <Button type="button" size="sm" variant="ghost" onClick={() => setMerging(p)} className="pressable h-8 shrink-0 gap-1 px-2 coarse:h-11">
              <Combine className="size-3.5" aria-hidden />Scal…
            </Button>
          </li>
        ))}
      </ul>
      <MergePairDialog pair={merging} onOpenChange={(o) => { if (!o) setMerging(null); }}
        onMerged={() => setPairs((list) => list.filter(([a, b]) => merging && a !== merging[0].id && a !== merging[1].id && b !== merging[0].id && b !== merging[1].id))} />
    </section>
  );
}
