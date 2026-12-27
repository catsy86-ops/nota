import { barFill } from "@/lib/barFill";
import { Button } from "@/components/ui/button";
import { Fragment, useState } from "react";
import { ListChecks, Plus, X } from "lucide-react";
import { StrikeText } from "@/components/ui/check-mark";
import { toast } from "sonner";
import { haptic } from "@/lib/haptics";
import { cn } from "@/lib/utils";
import { toastWithUndo } from "@/lib/undoToast";
import { setSiteStages } from "@/lib/study/store";
import type { SiteInfo } from "@/lib/study/sites";
import { addStage, missingStages, removeStage, siteStages, stageProgress, STAGE_NAME_MAX, STAGES_MAX, toggleStage, type SiteStage } from "@/lib/study/stages";
import { COVER_STAGE_ID, coverPhotoCount } from "@/lib/study/coverPhotos";
import type { JournalEntry } from "@/lib/study/journalEntry";
import { getSitePoints } from "@/lib/study/pointsStore";
import { roomsMissingWalls, roomsWithWalls, wallShots } from "@/lib/study/wallPhotos";
import { CoverPhotoButton } from "./CoverPhotoButton";
import { cardVariant } from "@/components/ui/card";
import { dateDm } from "@/lib/dateFormat";
import { tradeOf, tradePack } from "@/lib/study/trades/registry";
import { useTradePrefs } from "@/lib/study/tradePrefs";
import { pluralPl } from "@/lib/plural";

const shortDate = dateDm;

/**
 * Etapy budowy w karcie: odhaczenie zapisuje datę, pasek pokazuje postęp, a „Następny” — co
 * zostało. Własne etapy dopisuje się na końcu; usunięcie ma „Cofnij”. Lista trafia do raportu.
 */
export function SiteStagesPanel({ site, journal = [] }: { site: SiteInfo; journal?: readonly JournalEntry[] }) {
  const stages = siteStages(site);
  const { done, total, next } = stageProgress(stages);
  // Zdjęcia przed zakryciem (P2.2) widać, dopóki etap „Zakrycie” nie jest odhaczony.
  const coverPhotos = coverPhotoCount(journal, site.id);
  const [name, setName] = useState("");
  const trade = tradeOf(site);
  // Remont z dwiema branżami: etapy pozostałych włączonych branż dochodzą jednym stuknięciem.
  const extra = useTradePrefs().on.filter((t) => t !== trade).map((t) => ({ pack: tradePack(t), stages: missingStages(stages, t) })).filter((x) => x.stages.length > 0);
  const pct = total > 0 ? Math.round((done / total) * 100) : 0;

  function toggle(id: string) {
    // B3.2: ostrzeżenie przed zakryciem, gdy brak zdjęć w pomieszczeniach.
    const isDone = stages.find((s) => s.id === id)?.done !== undefined;
    if (id === COVER_STAGE_ID && !isDone) {
      const coverPhotos = coverPhotoCount(journal, site.id);
      const sitePoints = getSitePoints(site.id);
      const roomCount = sitePoints.rooms.length;
      if (roomCount > 0 && coverPhotos === 0) {
        toast.warning(`${roomCount} ${pluralPl(roomCount, ["pomieszczenie", "pomieszczenia", "pomieszczeń"])} bez zdjęcia`, {
          description: "Zrób zdjęcie każdego pomieszczenia w karcie lub jako wpis.",
        });
      }
      const shots = wallShots(journal);
      const gaps = roomsMissingWalls(roomsWithWalls(sitePoints.rooms, sitePoints.points, shots, trade), shots);
      if (gaps.length > 0) toast.warning("Brakuje zdjęć ścian", { description: gaps.map((r) => r.name).join(", ") });
    }
    // eslint-disable-next-line react-hooks/purity -- obsługa kliknięcia, nie render (fałszywy alarm reguły)
    const next = toggleStage(stages, id, Date.now());
    const nowDone = next.find((s) => s.id === id)?.done !== undefined;
    haptic(nowDone ? "success" : "tap");
    setSiteStages(site.id, next, stages);
    // Odznaczenie kasuje datę wykonania, więc da się je cofnąć (audyt B18).
    if (!nowDone) toastWithUndo(`Etap znów do zrobienia: ${stages.find((s) => s.id === id)?.name ?? "etap"}`, () => setSiteStages(site.id, stages, next));
  }

  function remove(id: string) {
    const before = stages;
    const after = removeStage(stages, id);
    const label = stages.find((s) => s.id === id)?.name ?? "etap";
    setSiteStages(site.id, after, before);
    toastWithUndo(`Usunięto etap „${label}”`, () => setSiteStages(site.id, before, after));
  }

  function add() {
    const after = addStage(stages, name);
    if (after.length === stages.length) return;
    setSiteStages(site.id, after, stages);
    setName("");
    haptic("tap");
  }

  function addFrom(more: readonly SiteStage[], label: string) {
    const after = [...stages, ...more].slice(0, STAGES_MAX);
    const added = after.length - stages.length;
    setSiteStages(site.id, after, stages);
    haptic("success");
    toastWithUndo(`Dodano ${added} ${pluralPl(added, ["etap", "etapy", "etapów"])}: ${label}`, () => setSiteStages(site.id, stages, after),
      added < more.length ? { description: `Lista ma już ${STAGES_MAX} etapów — reszta się nie zmieściła.` } : undefined);
  }

  return (
    <section aria-label="Etapy budowy" data-testid="site-stages" className={cn(cardVariant(), "space-y-2 p-3")}>
      <div className="flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 section-caps">
          <ListChecks className="size-3.5" aria-hidden />Etapy
        </h3>
        <span className="font-mono text-xs tabular-nums text-muted-foreground" data-testid="site-stages-progress">{done}/{total}</span>
      </div>
      <div
        className="h-1.5 overflow-hidden rounded-full bg-muted"
        role="progressbar"
        aria-label="Postęp budowy"
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={done}
      >
        <div className="h-full rounded-full bg-success transition-transform duration-base motion-reduce:transition-none" style={barFill(pct)} />
      </div>
      {next && <p className="ui-hint">Następny: <span className="text-foreground">{next.name}</span></p>}

      <ul className="space-y-0.5">
        {stages.map((s) => {
          const isDone = s.done !== undefined;
          return (
            <Fragment key={s.id}>
            <li className="flex items-center gap-1">
              <button
                type="button"
                role="checkbox"
                aria-checked={isDone}
                onClick={() => toggle(s.id)}
                className="pressable flex min-w-0 flex-1 items-center gap-2.5 rounded-field px-1.5 py-1.5 text-left text-sm hover:bg-muted coarse:min-h-11"
              >
                <span
                  aria-hidden
                  className={cn(
                    "grid size-5 shrink-0 place-items-center rounded-control border",
                    isDone ? "border-success bg-success text-success-foreground" : "border-muted-foreground bg-background",
                  )}
                >
                  {/* R1 (Faza 5 planu wyglądu): ptaszek rysowany piórem i przekreślenie od lewej, jak na listach zadań. */}
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" className="check-tick size-3.5" data-on={isDone}>
                    <path d="M4 12l5 5L20 6" pathLength={1} />
                  </svg>
                </span>
                <span className={cn("min-w-0 flex-1 break-words", isDone && "text-muted-foreground")}><StrikeText checked={isDone}>{s.name}</StrikeText></span>
                {isDone && <span className="shrink-0 font-mono text-2xs tabular-nums text-muted-foreground">{shortDate(s.done!)}</span>}
              </button>
              <Button
                type="button"
                onClick={() => remove(s.id)}
                aria-label={`Usuń etap: ${s.name}`}
                variant="ghost" size="icon-sm" className="shrink-0 text-muted-foreground"
              >
                <X className="size-3.5" aria-hidden />
              </Button>
            </li>
            {s.id === COVER_STAGE_ID && !isDone && (
              <li className="flex flex-wrap items-center justify-between gap-2 pb-1 pl-9" data-testid="cover-photos">
                <span className="text-xs text-muted-foreground">
                  Zdjęcia przed zakryciem: <span className="font-mono tabular-nums text-foreground">{coverPhotos}</span>
                </span>
                <CoverPhotoButton siteName={site.name} />
              </li>
            )}
            </Fragment>
          );
        })}
      </ul>

      {stages.length < STAGES_MAX && (
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); add(); }}>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={STAGE_NAME_MAX}
            placeholder={`np. ${tradePack(trade).examples.stage}`}
            aria-label="Nowy etap"
            autoComplete="off"
            className="h-9 min-w-0 flex-1 rounded-field border border-input bg-background px-2.5 text-base outline-hidden focus:ring-2 focus:ring-ring coarse:h-11 sm:text-sm"
          />
          <button
            type="submit"
            disabled={!name.trim()}
            className="pressable inline-flex shrink-0 items-center gap-1 rounded-field border border-border px-3 text-sm text-muted-foreground hover:bg-muted disabled:opacity-50 coarse:min-h-11"
          >
            <Plus className="size-4" aria-hidden />Dodaj
          </button>
        </form>
      )}
      {stages.length < STAGES_MAX && extra.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Etapy z innej branży">
          {extra.map(({ pack, stages: more }) => (
            <Button key={pack.id} type="button" onClick={() => addFrom(more, pack.label)} variant="chip-soft" size="chip" data-testid={`stages-from-${pack.id}`}>
              <Plus className="size-3.5" aria-hidden />Etapy: {pack.label}
            </Button>
          ))}
        </div>
      )}
    </section>
  );
}
