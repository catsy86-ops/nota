import { useEffect, useRef, useState } from "react";
import { Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useNotesContext } from "@/hooks/NotesProvider";
import type { Note } from "@/lib/types/note";
import { nearestForText, passagesOf, similarNotes } from "@/lib/ai/meaningIndex";
import { useEmbeddableById } from "@/hooks/useEmbeddableById";
import { voteFromNeighbours } from "@/lib/ai/suggestions";

/**
 * Faza 9: podpowiedź folderu i etykiety w Skrzynce — głosują najbliższe znaczeniowo opisane notatki (bez LLM).
 * Ładowany leniwie przy fladze `meaningSearch`; bez pewnej podpowiedzi nic nie pokazuje.
 */
export default function TriageSuggest({ note, onFolder, onLabel }: {
  note: Note;
  onFolder: (id: string) => void;
  onLabel: (label: string) => void;
}) {
  const { folders } = useNotesContext();
  // Czytane tylko przy liczeniu podpowiedzi (raz na notatkę) — ref, żeby akcje w Skrzynce nie liczyły jej od nowa.
  const byId = useEmbeddableById();
  const byIdRef = useRef(byId);
  useEffect(() => { byIdRef.current = byId; }, [byId]);
  // Rodzic montuje komponent z `key={note.id}`, więc stan zaczyna się pusty przy każdej notatce.
  const [vote, setVote] = useState<ReturnType<typeof voteFromNeighbours> | null>(null);

  useEffect(() => {
    let alive = true;
    if (note.locked) return;
    void (async () => {
      let near = await similarNotes(note.id, 10);
      // Świeża notatka, jeszcze bez osadzenia: liczymy z jej tekstu.
      if (!near.length) {
        const p = passagesOf(note);
        if (p) near = (await nearestForText(p.passages[0], 10)).filter((h) => h.id !== note.id);
      }
      if (alive) setVote(voteFromNeighbours(near, byIdRef.current));
    })().catch(() => undefined);
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- tylko przy zmianie notatki (rodzic i tak montuje z `key={note.id}`)
  }, [note.id]);

  const folder = vote?.folderId && vote.folderId !== note.folderId ? folders.find((f) => f.id === vote.folderId) : undefined;
  const labels = (vote?.labels ?? []).filter((l) => !note.labels.includes(l.value));
  if (!folder && !labels.length) return null;

  return (
    <div role="group" aria-label="Podpowiedź z podobnych notatek" className="flex flex-wrap items-center gap-1.5" data-triage-suggest="">
      <span className="flex items-center gap-1 text-xs text-muted-foreground">
        <Sparkles className="size-3.5" aria-hidden /> Podobne notatki są w:
      </span>
      {folder && (
        <Button type="button" variant="secondary" size="sm" className="coarse:h-11" onClick={() => onFolder(folder.id)}>
          {folder.name}
        </Button>
      )}
      {labels.map((l) => (
        <Button key={l.value} type="button" variant="secondary" size="sm" className="coarse:h-11" onClick={() => onLabel(l.value)}>
          #{l.value}
        </Button>
      ))}
    </div>
  );
}
