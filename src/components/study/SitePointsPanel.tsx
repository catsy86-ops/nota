import { Select } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Camera, Check, ChevronDown, Ellipsis, History, Pencil, Plus, Trash2 } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { PointHistoryDialog } from "./PointHistoryDialog";
import { NoteImage } from "@/components/NoteImage";
import { prepareImage } from "@/lib/imagePrepare";
import { guardPhoto, resumePhotoQueue } from "@/lib/study/photoQueue";
import { photoSaveFailed } from "./useJournalPhotoEdits";
import { imageStore } from "@/lib/imageStore";
import { addJournalEntry, setSite } from "@/lib/study/store";
import type { JournalEntry } from "@/lib/study/journalEntry";
import { haptic } from "@/lib/haptics";
import { cn } from "@/lib/utils";
import { toastWithUndo } from "@/lib/undoToast";
import { HEIGHT_MAX, latestPointPhotos, pointCaption, pointPhotoPairs, pointsProgress, pointStage, pointType, POINT_STEPS, ROOM_NAME_MAX, sidesLabel, sidesName, stepLabel, type WaterPoint } from "@/lib/study/points";
import { addPoint, addRoom, removePoint, removeRoom, renameRoom, restorePointSteps, restoreRoom, savePoint, togglePointStep, useSitePoints } from "@/lib/study/pointsStore";
import { setPointCircuit } from "@/lib/study/boardStore";
import { useSiteMeasure } from "@/lib/study/measureStore";
import type { SiteInfo } from "@/lib/study/sites";
import { COVER_STAGE_ID } from "@/lib/study/coverPhotos";
import { siteStages } from "@/lib/study/stages";
import { roomsMissingWalls, roomsWithWalls, wallShots } from "@/lib/study/wallPhotos";
import { PointsEstimate } from "./PointsEstimate";
import { RoomWallPhotos } from "./RoomWallPhotos";
import { RoutesPdfMenu } from "./RoutesPdfMenu";
import { TradeIcon } from "./TradeIcon";
import { otherAuthor, useAuthor } from "@/lib/study/companyPrefs";
import { cardVariant } from "@/components/ui/card";
import { OTHER_POINT, pointTypeTrade, tradeOf, tradePack } from "@/lib/study/trades/registry";
import type { PointType, TradeId } from "@/lib/study/trades/types";
import { useTradePrefs } from "@/lib/study/tradePrefs";

/** Opis kroku do zrobienia przy punkcie: „→ próba” albo „gotowe”. */
const nextLabel = (p: WaterPoint, trade: TradeId) => {
  const stage = pointStage(p);
  return stage >= POINT_STEPS.length ? "gotowe" : `→ ${stepLabel(POINT_STEPS[stage], p.type, trade)}`;
};

/** „gniazdo podwójne ×3, włącznik” — zawartość gotowego pomieszczenia bez powtarzania nazw. */
function roomContents(types: readonly string[]): string {
  const counts = new Map<string, number>();
  for (const t of types) counts.set(t, (counts.get(t) ?? 0) + 1);
  return [...counts].map(([t, n]) => `${pointType(t).label.toLowerCase()}${n > 1 ? ` ×${n}` : ""}`).join(", ");
}

const typeOption = (t: PointType) => <option key={t.id} value={t.id}>{t.label}</option>;

/**
 * Punkty w pomieszczeniach (H2.1): pomieszczenia zwijane, przy punkcie typ, strony (Z C K), wysokość
 * i trzy kratki stanu — podejście, próba, biały montaż. Stuknięcie kratki zaznacza ją z wcześniejszymi
 * albo cofa ją z późniejszymi („Cofnij” w dymku). Wysokość startowo z tabeli G-HEAT, do poprawienia.
 */
export function SitePointsPanel({ site, journal }: { site: SiteInfo; journal: readonly JournalEntry[] }) {
  const { rooms, points } = useSitePoints(site.id);
  const { circuits } = useSiteMeasure(site.id);
  const me = useAuthor();
  const trade = tradeOf(site);
  const pack = tradePack(trade);
  // Remont potrafi mieć punkty dwóch branż: rodzaje z pozostałych włączonych stoją pod swoim nagłówkiem.
  const enabled = useTradePrefs().on;
  const otherTrades = enabled.filter((t) => t !== trade).map(tradePack);
  const photos = useMemo(() => latestPointPhotos(journal), [journal]);
  // P2.5: przy punkcie po białym montażu — zdjęcie sprzed zakrycia obok zdjęcia po montażu.
  const pairs = useMemo(() => pointPhotoPairs(journal, points, tradeOf(site)), [journal, points, site]);
  // E7: zdjęcia ścian przed zakryciem.
  const walls = useMemo(() => wallShots(journal), [journal]);
  const gaps = roomsMissingWalls(roomsWithWalls(rooms, points, walls, trade), walls);
  const covered = siteStages(site).some((s) => s.id === COVER_STAGE_ID && s.done !== undefined);
  // P4.2: „Wszystko o tym punkcie” albo historia pomieszczenia.
  const [history, setHistory] = useState<{ title: string; points: WaterPoint[] } | null>(null);
  // H2.3: jedno ukryte pole aparatu na cały panel; `photoFor` mówi, którego punktu dotyczy zdjęcie.
  const photoInput = useRef<HTMLInputElement>(null);
  const photoFor = useRef<{ point: WaterPoint; room: string } | null>(null);
  const [photoBusy, setPhotoBusy] = useState<string | null>(null);
  /** Pomieszczenie, któremu zmieniasz nazwę (H2.2): wiersz staje się polem; Enter albo wyjście z pola zapisuje, Esc anuluje. */
  const [renaming, setRenaming] = useState<string | null>(null);
  const renameCancelled = useRef(false);
  /** Zmiana nazwy wybrana w menu: pole pojawia się dopiero po jego zamknięciu, bo otwarte menu zabrałoby mu fokus. */
  const renameNext = useRef<string | null>(null);

  function takePhoto(point: WaterPoint, room: string) {
    photoFor.current = { point, room };
    photoInput.current?.click();
  }

  async function savePhoto(file: File) {
    const target = photoFor.current;
    if (!target) return;
    setPhotoBusy(target.point.id);
    const caption = pointCaption(target.room, target.point);
    const release = await guardPhoto(file, { site: site.name, target: { point: target.point.id }, caption, ok: `Zdjęcie punktu: ${caption}` });
    try {
      const prepared = await prepareImage(file);
      if (!prepared) { await release("too-big"); toast.error("Nie udało się zmniejszyć zdjęcia do 2 MB"); return; }
      const ref = await imageStore.putBlob(prepared);
      setSite(site.name);
      if (!addJournalEntry({ kind: "ok", topic: null, text: `Punkt: ${caption}`, images: [ref], captions: { [ref]: caption }, point: target.point.id })) {
        await release("failed");
        toast.error("Nie zapisano zdjęcia");
        return;
      }
      await release("saved");
      haptic("success");
      toast.success(`Zdjęcie punktu: ${caption}`);
    } catch (err) {
      const kept = await release("failed");
      photoSaveFailed(err, kept ? { queued: true, run: () => { void resumePhotoQueue({ now: true }); } } : undefined);
    } finally {
      setPhotoBusy(null);
    }
  }
  /** Rozwinięcie wybrane przez użytkownika; bez wyboru — jedno albo dwa pomieszczenia rozwinięte, więcej zwinięte. */
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [name, setName] = useState("");
  const progress = pointsProgress(points);
  const isOpen = (id: string) => open[id] ?? rooms.length <= 2;
  const flip = (id: string) => setOpen((s) => ({ ...s, [id]: !(s[id] ?? rooms.length <= 2) }));
  const expand = (id: string) => setOpen((s) => ({ ...s, [id]: true }));

  function tapStep(p: WaterPoint, index: number) {
    const before = togglePointStep(site.id, p, index);
    const label = pointType(p.type).label;
    const stage = pointStage(p);
    const filled = stage <= index;
    haptic(filled ? "success" : "tap");
    const step = stepLabel(POINT_STEPS[index], p.type, trade);
    // Kratka zaznacza też wcześniejsze kroki, a one idą z datą do protokołu klienta — dymek mówi, co doszło.
    const also = filled ? POINT_STEPS.slice(stage, index).map((s) => stepLabel(s, p.type, trade)) : [];
    toastWithUndo(filled ? `${label}: ${step}` : `${label}: cofnięto ${step}`,
      () => restorePointSteps(site.id, before), { id: `point-${p.id}`, description: also.length > 0 ? `Dopisano też: ${also.join(", ")}` : undefined });
  }

  function addFromTemplate(templateId: string) {
    const room = addRoom(site.id, "", templateId);
    if (room) { haptic("success"); expand(room.id); }
  }

  function addNamed() {
    const room = addRoom(site.id, name);
    if (!room) return;
    setName("");
    haptic("success");
    expand(room.id);
  }

  function finishRename(roomId: string, raw: string) {
    setRenaming(null);
    if (renameCancelled.current) { renameCancelled.current = false; return; }
    const name = raw.trim();
    if (name && name !== rooms.find((r) => r.id === roomId)?.name) renameRoom(site.id, roomId, name);
  }

  function dropRoom(roomId: string) {
    const removed = removeRoom(site.id, roomId);
    if (removed) toastWithUndo(`Usunięto „${removed.room.name}” (${removed.points.length} pkt)`, () => restoreRoom(site.id, removed));
  }

  function dropPoint(p: WaterPoint) {
    const removed = removePoint(site.id, p.id);
    if (removed) toastWithUndo(`Usunięto punkt: ${pointType(p.type).label}`, () => savePoint(site.id, removed));
  }

  function saveHeight(p: WaterPoint, raw: string) {
    const t = raw.trim();
    const n = Number(t.replace(",", "."));
    if (t === "") { const { height: _h, ...rest } = p; savePoint(site.id, rest); return; }
    if (Number.isFinite(n) && n > 0 && n <= HEIGHT_MAX) savePoint(site.id, { ...p, height: Math.round(n) });
  }

  return (
    <section aria-label="Punkty w pomieszczeniach" data-testid="site-points" className="space-y-2">
      <input ref={photoInput} type="file" accept="image/*" capture="environment" hidden data-testid="point-photo-input"
        onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void savePhoto(f); }} />
      <h3 className="flex items-center gap-2 section-caps">
        <TradeIcon trade={trade} />Punkty
        {progress.total > 0 && <span className="font-mono tabular-nums normal-case" data-testid="site-points-progress">{progress.done}/{progress.total} gotowe</span>}
      </h3>

      {rooms.map((room) => {
        const list = points.filter((p) => p.room === room.id);
        const rp = pointsProgress(list);
        const expanded = isOpen(room.id);
        return (
          <div key={room.id} className={cardVariant()} data-testid="site-room">
            <div className="flex items-center gap-1 pr-1">
              {renaming === room.id ? (
                <input
                  autoFocus
                  data-own-escape
                  defaultValue={room.name}
                  maxLength={ROOM_NAME_MAX}
                  aria-label={`Nowa nazwa: ${room.name}`}
                  onFocus={(e) => e.currentTarget.select()}
                  onBlur={(e) => finishRename(room.id, e.currentTarget.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") { e.preventDefault(); e.currentTarget.blur(); }
                    // Esc: bez zapisu (blur po nim nic nie zmieni); nie zamyka okna karty budowy.
                    if (e.key === "Escape") { e.preventDefault(); renameCancelled.current = true; e.currentTarget.blur(); }
                  }}
                  className="m-1 h-9 min-w-0 flex-1 rounded-field border border-input bg-background px-2.5 text-base font-medium text-foreground outline-hidden focus:ring-2 focus:ring-ring coarse:h-11 sm:text-sm"
                />
              ) : (
                <>
                  <button type="button" onClick={() => flip(room.id)} aria-expanded={expanded} aria-controls={`room-${room.id}`}
                    className="pressable flex min-w-0 flex-1 items-center gap-2 px-3 py-2 text-left coarse:min-h-11">
                    <ChevronDown className={cn("size-4 shrink-0 text-muted-foreground transition-transform motion-reduce:transition-none", !expanded && "-rotate-90")} aria-hidden />
                    <span className="min-w-0 flex-1 break-words text-sm font-medium">{room.name}</span>
                    <span className="font-mono text-xs tabular-nums text-muted-foreground" aria-label={`${rp.done} z ${rp.total} gotowe`}>{rp.done}/{rp.total}</span>
                  </button>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button type="button" aria-label={`Opcje pomieszczenia: ${room.name}`} variant="ghost" size="icon" className="shrink-0 text-muted-foreground">
                        <Ellipsis className="size-4" aria-hidden />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="min-w-48" onCloseAutoFocus={(e) => {
                      if (renameNext.current !== room.id) return;
                      e.preventDefault();
                      renameNext.current = null;
                      setRenaming(room.id);
                    }}>
                      <DropdownMenuItem onSelect={() => setHistory({ title: `Historia: ${room.name}`, points: points.filter((x) => x.room === room.id) })} className="gap-2 coarse:min-h-11">
                        <History className="size-4" aria-hidden />Historia pomieszczenia
                      </DropdownMenuItem>
                      <DropdownMenuItem onSelect={() => { renameNext.current = room.id; }} className="gap-2 coarse:min-h-11">
                        <Pencil className="size-4" aria-hidden />Zmień nazwę
                      </DropdownMenuItem>
                      <DropdownMenuItem onSelect={() => dropRoom(room.id)} className="gap-2 text-destructive-ink coarse:min-h-11">
                        <Trash2 className="size-4" aria-hidden />Usuń pomieszczenie
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </>
              )}
            </div>
            {expanded && (
              <div id={`room-${room.id}`} className="space-y-2 border-t border-dashed border-border px-3 py-2">
                {list.length === 0 && <p className="ui-hint">Brak punktów — dodaj pierwszy poniżej.</p>}
                <ul className="space-y-2">
                  {list.map((p) => {
                    const t = pointType(p.type);
                    const stage = pointStage(p);
                    return (
                      <li key={p.id} className="space-y-1" data-testid="site-point">
                        {/* Telefon: nazwa punktu w pierwszym wierszu, wysokość i przyciski pod nią. */}
                        <div className="flex flex-wrap items-center justify-end gap-x-2 sm:flex-nowrap">
                          {pairs.get(p.id) ? (
                            <span className="flex shrink-0 items-center gap-0.5" data-testid="point-photo-pair" title="Przed zakryciem i po montażu">
                              <NoteImage thumb imageRef={pairs.get(p.id)!.before.ref} alt={`Przed zakryciem: ${t.label}`} className="size-9 rounded-field object-cover" placeholderClassName="size-9 rounded-field" />
                              <span className="text-2xs text-muted-foreground" aria-hidden>→</span>
                              <NoteImage thumb imageRef={pairs.get(p.id)!.after.ref} alt={`Po montażu: ${t.label}`} className="size-9 rounded-field object-cover" placeholderClassName="size-9 rounded-field" />
                            </span>
                          ) : photos.get(p.id) && (
                            <NoteImage thumb imageRef={photos.get(p.id)!} alt={`Ostatnie zdjęcie: ${t.label}`} className="size-9 shrink-0 rounded-field object-cover" placeholderClassName="size-9 shrink-0 rounded-field" />
                          )}
                          <Button type="button" variant="link" onClick={() => setHistory({ title: `${room.name} — ${t.label}`, points: [p] })}
                            aria-label={`Wszystko o punkcie: ${t.label}`} title="Wszystko o tym punkcie"
                            className={cn("h-auto min-w-0 flex-1 justify-start whitespace-normal p-0 text-left font-normal text-foreground coarse:min-h-11", photos.get(p.id) ? "phone:basis-[calc(100%-6rem)]" : "phone:basis-full")}>
                            {t.label}
                          </Button>
                          {p.sides.length > 0 && <span className="font-mono text-2xs text-muted-foreground" aria-label={`Podłączenia: ${sidesName(p.sides)}`} title={sidesName(p.sides)}>{sidesLabel(p.sides)}</span>}
                          <label className="flex items-center gap-1 text-xs text-muted-foreground">
                            <input
                              key={`${p.id}-${p.height ?? ""}`}
                              defaultValue={p.height !== undefined ? String(p.height) : ""}
                              onBlur={(e) => saveHeight(p, e.target.value)}
                              inputMode="numeric"
                              placeholder="—"
                              aria-label={`${t.label}: wysokość w cm`}
                              className="h-8 w-12 rounded-field border border-input bg-background px-1.5 text-right font-mono text-sm tabular-nums text-foreground outline-hidden focus:ring-2 focus:ring-ring coarse:h-11"
                            />
                            cm
                          </label>
                          <Button type="button" onClick={() => takePhoto(p, room.name)} disabled={photoBusy === p.id} aria-label={`Zdjęcie punktu: ${t.label}`}
                            title="Zdjęcie z podpisem: pomieszczenie, punkt, wysokość"
                            variant="ghost" size="icon-sm" className="shrink-0 text-muted-foreground">
                            <Camera className="size-4" aria-hidden />
                          </Button>
                          <Button type="button" onClick={() => dropPoint(p)} aria-label={`Usuń punkt ${t.label}`}
                            variant="ghost" size="icon-sm" className="shrink-0 text-muted-foreground">
                            <Trash2 className="size-3.5" aria-hidden />
                          </Button>
                        </div>
                        <div className="flex items-center gap-1.5" role="group" aria-label={`${t.label}: stan`}>
                          {POINT_STEPS.map((s, i) => (
                            <button
                              key={s}
                              type="button"
                              role="checkbox"
                              aria-checked={stage > i}
                              aria-label={`${t.label}: ${stepLabel(s, p.type, trade)}`}
                              title={stepLabel(s, p.type, trade)}
                              onClick={() => tapStep(p, i)}
                              className={cn(
                                "pressable grid size-9 place-items-center rounded-field border-2 coarse:size-11",
                                stage > i ? "border-success-ink bg-success-ink text-background" : stage === i ? "border-foreground/60" : "border-border",
                              )}
                            >
                              {stage > i && <Check className="size-4" aria-hidden />}
                            </button>
                          ))}
                          <span className={cn("pl-1 text-xs", stage >= POINT_STEPS.length ? "text-success-ink" : "text-muted-foreground")}>{nextLabel(p, trade)}{otherAuthor(p.by, me) && <span data-testid="point-by"> · {p.by}</span>}</span>
                          {/* Obwód ma sens tylko w instalacji elektrycznej i dopiero, gdy rozdzielnica ma obwody. */}
                          {circuits.length > 0 && (pointTypeTrade(p.type) ?? trade) === "elektryk" && (
                            <Select size="sm" aria-label={`${t.label}: obwód`} value={circuits.some((c) => c.id === p.circuit) ? p.circuit : ""} onChange={(e) => setPointCircuit(site.id, p.id, e.target.value || undefined)}
                              className="ml-auto w-0 min-w-24 flex-1 text-xs">
                              <option value="">Bez obwodu</option>
                              {circuits.map((c, i) => <option key={c.id} value={c.id}>{i + 1}. {c.name}</option>)}
                            </Select>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
                {roomsWithWalls([room], list, walls, trade).length > 0 && <RoomWallPhotos site={site} room={room} shots={walls} covered={covered} />}
                <label className="flex items-center gap-2 text-xs text-muted-foreground">
                  <Plus className="size-3.5" aria-hidden />
                  <Select
                    value=""
                    onChange={(e) => { if (e.target.value && addPoint(site.id, room.id, e.target.value)) haptic("success"); }}
                    aria-label={`Dodaj punkt: ${room.name}`}
                    size="sm" className="flex-1"
                  >
                    <option value="">Dodaj punkt…</option>
                    {pack.points.types.map(typeOption)}
                    {otherTrades.map((o) => (
                      <optgroup key={o.id} label={o.label}>{o.points.types.filter((t) => t.id !== OTHER_POINT).map(typeOption)}</optgroup>
                    ))}
                  </Select>
                </label>
              </div>
            )}
          </div>
        );
      })}

      {rooms.some((r) => walls.has(r.id)) && (
        <div className="space-y-1.5" data-testid="site-routes">
          {!covered && gaps.length > 0 && <p className="ui-hint">Brakuje zdjęć ścian: {gaps.map((r) => r.name).join(", ")}</p>}
          <RoutesPdfMenu site={site} rooms={rooms} shots={walls} />
        </div>
      )}
      <PointsEstimate site={site} points={points} />

      {rooms.length === 0 && <p className="ui-hint" data-testid="site-points-empty">{`${pack.points.about} Stuknij gotowy zestaw niżej albo wpisz własną nazwę.`}</p>}

      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); addNamed(); }}>
        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={ROOM_NAME_MAX} placeholder="np. Łazienka piętro"
          aria-label="Nazwa pomieszczenia"
          className="h-10 min-w-0 flex-1 rounded-field border border-input bg-background px-2.5 text-base text-foreground outline-hidden focus:ring-2 focus:ring-ring coarse:h-11 sm:text-sm" />
        <button type="submit" disabled={!name.trim()} className="pressable shrink-0 rounded-field border border-border px-3 text-sm disabled:opacity-50 coarse:min-h-11">Dodaj</button>
      </form>
      <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Pomieszczenie z szablonu">
        {pack.points.rooms.map((t) => (
          <Button key={t.id} type="button" onClick={() => addFromTemplate(t.id)}
            variant="chip-soft" size="chip">
            + {t.name} ({roomContents(t.types)})
          </Button>
        ))}
      </div>
      {rooms.length > 0 && (
        <p className="ui-hint">{`Kratki: ${POINT_STEPS.map((s) => pack.points.stepLabel[s]).join(" · ")}. ${pack.points.heightsNote}`}</p>
      )}
      <PointHistoryDialog trade={trade} title={history?.title ?? null} points={history?.points ?? []} journal={journal} onClose={() => setHistory(null)} />
    </section>
  );
}
