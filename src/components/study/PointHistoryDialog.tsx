import { useMemo } from "react";
import { NoteImage } from "@/components/NoteImage";
import { Dialog, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { ResponsiveDialogContent } from "@/components/ui/responsive-dialog";
import type { JournalEntry } from "@/lib/study/journalEntry";
import { pointHistory } from "@/lib/study/pointHistory";
import type { WaterPoint } from "@/lib/study/points";

const when = (at: number) => new Date(at).toLocaleString("pl-PL", { day: "numeric", month: "numeric", year: "numeric", hour: "2-digit", minute: "2-digit" });

/**
 * P4.2 „Wszystko o tym punkcie” / „Historia pomieszczenia”: kroki i wpisy z punktów od najstarszego, ze zdjęciami
 * i stanem problemów. `points` — jeden punkt albo wszystkie punkty pomieszczenia (wtedy przy wpisie nazwa punktu).
 */
export function PointHistoryDialog({ title, points, journal, onClose }: {
  title: string | null;
  points: readonly WaterPoint[];
  journal: readonly JournalEntry[];
  onClose: () => void;
}) {
  const events = useMemo(() => (title ? pointHistory(journal, points) : []), [title, journal, points]);
  const many = points.length > 1;
  return (
    <Dialog open={title !== null} onOpenChange={(o) => { if (!o) onClose(); }}>
      <ResponsiveDialogContent className="gap-0 p-0 sm:max-w-lg" data-testid="point-history">
        <div className="space-y-1 border-b border-border px-5 pb-4 pt-5 pr-12">
          <DialogTitle className="font-display text-lg">{title}</DialogTitle>
          <DialogDescription className="text-xs">Kroki, wpisy, zdjęcia i problemy {many ? "punktów tego pomieszczenia" : "tego punktu"} — od najstarszego.</DialogDescription>
        </div>
        <div className="max-h-[70dvh] overflow-y-auto px-5 py-4">
          {events.length === 0 ? (
            <p className="ui-hint">Jeszcze nic — zrób zdjęcie punktu albo odhacz krok.</p>
          ) : (
            <ol className="space-y-3" aria-label="Historia">
              {events.map((ev, i) => (
                <li key={i} className="border-l-2 border-border pl-3" data-history-kind={ev.kind}>
                  <p className="ui-meta">{when(ev.at)}{many ? ` · ${ev.point}` : ""}</p>
                  <p className="text-sm font-medium">{ev.title}</p>
                  {ev.text && <p className="whitespace-pre-wrap wrap-break-word text-sm">{ev.text}</p>}
                  {ev.problem && (
                    <p className={ev.problem.resolved !== undefined ? "text-xs text-success-ink" : "text-xs text-warning-ink"}>
                      {ev.problem.resolved !== undefined ? `Rozwiązany ${new Date(ev.problem.resolved).toLocaleDateString("pl-PL")}${ev.problem.solution ? `: ${ev.problem.solution}` : ""}` : "Problem otwarty"}
                    </p>
                  )}
                  {ev.images.length > 0 && (
                    <div className="mt-1 flex flex-wrap gap-1">
                      {ev.images.map((ref, k) => (
                        <NoteImage key={ref} thumb imageRef={ref} alt={`Zdjęcie ${k + 1}, ${when(ev.at)}`} className="size-16 rounded-field object-cover" placeholderClassName="size-16 rounded-field" />
                      ))}
                    </div>
                  )}
                </li>
              ))}
            </ol>
          )}
        </div>
      </ResponsiveDialogContent>
    </Dialog>
  );
}
