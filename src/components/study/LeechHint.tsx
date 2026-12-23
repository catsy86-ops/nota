import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { pluralPl } from "@/lib/plural";
import { topicById, topicNoteId, topicToNote } from "@/lib/study/toNote";
import { notePath } from "@/lib/viewRoute";
import { yjsStore } from "@/lib/yjsStore";

/**
 * NA2: pytanie mylone po raz czwarty i kolejny. Same powtórki nie pomagają, więc podpowiedź odsyła do notatki tematu
 * (zakłada ją, gdy jej nie ma). Notatkę otwiera dopiero przycisk w dymku, żeby nie przerywać rundy. Własny temat nie ma
 * gotowej treści, więc zostaje sama informacja.
 */
export function LeechHint({ lapses, topicId }: { lapses: number; topicId: string }) {
  const navigate = useNavigate();
  const topic = topicById(topicId);
  function toNote() {
    if (!topic) return;
    const id = topicNoteId(topic.id);
    const had = yjsStore.notesMap.has(id);
    if (!had) yjsStore.upsertNote(topicToNote(topic));
    toast.success(had ? `Masz już notatkę „Nauka: ${topic.title}”` : `Dodano notatkę „Nauka: ${topic.title}”`, {
      action: { label: "Otwórz", onClick: () => navigate(notePath(id)) },
    });
  }
  return (
    <Card className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-3 text-sm" data-testid="leech-hint">
      <p className="min-w-0 flex-1 basis-56">
        Często mylone: {lapses} {pluralPl(lapses, ["pomyłka", "pomyłki", "pomyłek"])}. Przeczytaj temat, zanim wrócisz do pytania.
      </p>
      {topic && <Button type="button" variant="outline" size="sm" onClick={toNote} className="coarse:h-11">Notatka tematu</Button>}
    </Card>
  );
}
