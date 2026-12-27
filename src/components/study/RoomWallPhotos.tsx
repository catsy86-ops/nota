import { useRef, useState } from "react";
import { Camera, ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { NoteImage } from "@/components/NoteImage";
import { dateDm } from "@/lib/dateFormat";
import { haptic } from "@/lib/haptics";
import { pluralPl } from "@/lib/plural";
import { cn } from "@/lib/utils";
import { COVER_STAGE_ID } from "@/lib/study/coverPhotos";
import { enqueuePhoto } from "@/lib/study/photoQueue";
import type { Room } from "@/lib/study/points";
import { setWallNoRoutes } from "@/lib/study/pointsStore";
import type { SiteInfo } from "@/lib/study/sites";
import { missingWalls, roomWalls, WALL_ORDER_HINT, wallCaption, wallsPhrase, type WallId, type WallShots } from "@/lib/study/wallPhotos";

/**
 * Zdjęcia ścian pomieszczenia przed zakryciem (E7). Zwinięte pokazuje licznik i braki, rozwinięte — ściana po ścianie: aparat
 * albo „Bez przewodów”. Po odhaczeniu zakrycia (`covered`) braków już nie da się uzupełnić, więc zostają same zdjęcia.
 */
export function RoomWallPhotos({ site, room, shots, covered }: { site: SiteInfo; room: Room; shots: WallShots; covered: boolean }) {
  const [open, setOpen] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const target = useRef<WallId | null>(null);
  const walls = roomWalls(room, shots);
  const missing = missingWalls(walls);
  const required = walls.filter((w) => !w.optional);
  const photos = walls.reduce((n, w) => n + w.shots.length, 0);
  if (covered && photos === 0) return null;
  const shown = covered ? walls.filter((w) => w.shots.length > 0) : walls;
  const bodyId = `walls-${room.id}`;

  function pick(wall: WallId) {
    target.current = wall;
    input.current?.click();
  }

  function save(file: File) {
    const wall = target.current;
    if (!wall) return;
    haptic("tap");
    const caption = wallCaption(room.name, wall);
    void enqueuePhoto(file, site.name, { siteId: site.id, stage: COVER_STAGE_ID, caption, target: { room: room.id, wall }, ok: `Zdjęcie: ${caption}` });
  }

  return (
    <div className="rounded-field border border-border" data-testid="room-walls">
      <input ref={input} type="file" accept="image/*" capture="environment" hidden data-testid="wall-photo-input"
        onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) save(f); }} />
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} aria-controls={bodyId}
        className="pressable flex w-full items-center gap-2 px-2.5 py-2 text-left coarse:min-h-11">
        <ChevronDown className={cn("size-4 shrink-0 text-muted-foreground transition-transform motion-reduce:transition-none", !open && "-rotate-90")} aria-hidden />
        <span className="min-w-0 flex-1">
          <span className="block text-sm">Zdjęcia ścian</span>
          {!covered && <span className="ui-meta block" data-testid="room-walls-missing">{missing.length > 0 ? `Brakuje: ${wallsPhrase(missing)}` : "Komplet"}</span>}
        </span>
        <span className="shrink-0 font-mono text-xs tabular-nums text-muted-foreground" aria-label={covered ? `${photos} ${pluralPl(photos, ["zdjęcie", "zdjęcia", "zdjęć"])}` : `${required.length - missing.length} z ${required.length} ścian`}>
          {covered ? photos : `${required.length - missing.length}/${required.length}`}
        </span>
      </button>
      {open && (
        <div id={bodyId} className="space-y-1 border-t border-dashed border-border px-2.5 py-2">
          <ul>
            {shown.map((w) => {
              const last = w.shots.at(-1);
              const label = `Zrób zdjęcie: ${wallCaption(room.name, w.id)}`;
              return (
                <li key={w.id} className="flex min-h-12 flex-wrap items-center gap-2 py-0.5" data-testid="room-wall">
                  {last
                    ? <NoteImage thumb imageRef={last.ref} alt={`Przed zakryciem: ${wallCaption(room.name, w.id)}`} className="size-11 shrink-0 rounded-field object-cover" placeholderClassName="size-11 shrink-0 rounded-field" />
                    // Puste miejsce na zdjęcie jest od razu aparatem.
                    : <Button type="button" variant="ghost" size="icon" onClick={() => pick(w.id)} aria-label={label}
                        className={cn("size-11 shrink-0 rounded-field border text-muted-foreground", w.noRoutes || w.optional ? "border-border" : "border-dashed border-muted-foreground text-foreground")}><Camera className="size-4" aria-hidden /></Button>}
                  <span className="min-w-0 flex-1 whitespace-nowrap">
                    <span className="block text-sm">{w.label}</span>
                    {last && <span className="ui-meta block">{w.shots.length} {pluralPl(w.shots.length, ["zdjęcie", "zdjęcia", "zdjęć"])}, {dateDm(last.at)}</span>}
                    {!last && w.optional && <span className="ui-meta block">Dodatkowo</span>}
                  </span>
                  {!covered && !w.optional && !last && (
                    <Button type="button" variant="chip" size="chip" aria-pressed={w.noRoutes} aria-label={`${w.label}: bez przewodów`}
                      onClick={() => { haptic("tap"); setWallNoRoutes(site.id, room.id, w.id, !w.noRoutes); }} className="shrink-0 coarse:min-h-11">
                      Bez przewodów
                    </Button>
                  )}
                  {!covered && last && (
                    <Button type="button" variant="ghost" size="icon" onClick={() => pick(w.id)} aria-label={label} className="size-11 shrink-0 text-muted-foreground">
                      <Camera className="size-4" aria-hidden />
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
          <p className="ui-meta">{WALL_ORDER_HINT} Złe zdjęcie usuniesz w Dzienniku.</p>
        </div>
      )}
    </div>
  );
}
