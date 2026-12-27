import { dateDmy } from "@/lib/dateFormat";
import type { PointShot, Room, WaterPoint } from "./points";
import { pointTypeTrade } from "./trades/registry";
import type { TradeId } from "./trades/types";

/**
 * Zdjęcia tras przed zakryciem, ściana po ścianie (E7 planu elektryka). Zdjęcie to zwykły wpis budowy z polami `room` i `wall`
 * (`JournalEntry`), a „bez przewodów” siedzi przy pomieszczeniu (`Room.noRoutes`). Czyste funkcje; ekran: `RoomWallPhotos.tsx`.
 */
export const WALLS = [
  { id: "1", label: "Ściana 1" },
  { id: "2", label: "Ściana 2" },
  { id: "3", label: "Ściana 3" },
  { id: "4", label: "Ściana 4" },
  // Dodatkowe: bez zdjęcia nie są brakiem.
  { id: "sufit", label: "Sufit", optional: true },
  { id: "podloga", label: "Podłoga", optional: true },
] as const satisfies readonly { id: string; label: string; optional?: true }[];
export type WallId = (typeof WALLS)[number]["id"];
export const isWallId = (v: unknown): v is WallId => WALLS.some((w) => w.id === v);
export const wallLabel = (id: WallId): string => WALLS.find((w) => w.id === id)!.label;
/** Jak numerować, żeby numer coś znaczył też po latach: ten sam opis na ekranie i w PDF. */
export const WALL_ORDER_HINT = "Ściana 1 to ta z drzwiami, następne kolejno w prawo.";

export interface WallState {
  id: WallId;
  label: string;
  optional: boolean;
  /** Zdjęcia od najstarszego. */
  shots: PointShot[];
  /** „Bez przewodów”: zdjęcie niepotrzebne. */
  noRoutes: boolean;
}

/** Zdjęcia ścian wszystkich pomieszczeń: id pomieszczenia → ściana → zdjęcia od najstarszego. */
export type WallShots = ReadonlyMap<string, ReadonlyMap<WallId, PointShot[]>>;

export function wallShots(journal: readonly { at: number; room?: string; wall?: string; images: readonly string[] }[]): WallShots {
  const out = new Map<string, Map<WallId, PointShot[]>>();
  for (const e of journal) {
    if (!e.room || !isWallId(e.wall) || e.images.length === 0) continue;
    let room = out.get(e.room);
    if (!room) out.set(e.room, (room = new Map()));
    room.set(e.wall, [...(room.get(e.wall) ?? []), ...e.images.map((ref) => ({ ref, at: e.at }))]);
  }
  for (const room of out.values()) for (const list of room.values()) list.sort((a, b) => a.at - b.at);
  return out;
}

export const roomWalls = (room: Pick<Room, "id" | "noRoutes">, shots: WallShots): WallState[] =>
  WALLS.map((w) => ({
    id: w.id, label: w.label, optional: "optional" in w,
    shots: shots.get(room.id)?.get(w.id) ?? [],
    noRoutes: room.noRoutes?.includes(w.id) ?? false,
  }));

/** Ściany, na których brakuje zdjęcia. */
export const missingWalls = (walls: readonly WallState[]): WallState[] => walls.filter((w) => !w.optional && !w.noRoutes && w.shots.length === 0);

/** „ściana 2, 4” — lista ścian w zdaniu; sufit i podłoga swoimi nazwami. */
export function wallsPhrase(walls: readonly Pick<WallState, "id" | "label">[]): string {
  const numbered = walls.filter((w) => /^\d$/.test(w.id)).map((w) => w.id);
  return [...(numbered.length ? [`ściana ${numbered.join(", ")}`] : []), ...walls.filter((w) => !/^\d$/.test(w.id)).map((w) => w.label.toLowerCase())].join(", ");
}

/** Pomieszczenia ze zdjęciami ścian: u elektryka wszystkie, w innej branży te z punktem prądu albo z takim zdjęciem. */
export const roomsWithWalls = (rooms: readonly Room[], points: readonly WaterPoint[], shots: WallShots, trade: TradeId): Room[] =>
  rooms.filter((r) => trade === "elektryk" || shots.has(r.id) || points.some((p) => p.room === r.id && pointTypeTrade(p.type) === "elektryk"));

/** Pomieszczenia z brakami, z tych, które pokazują ściany (`roomsWithWalls`) — dopiero gdy na budowie jest choć jedno zdjęcie ściany (kto z tego nie korzysta, nie dostaje uwag). */
export function roomsMissingWalls(rooms: readonly Room[], points: readonly WaterPoint[], shots: WallShots, trade: TradeId): Room[] {
  return rooms.some((r) => shots.has(r.id)) ? roomsWithWalls(rooms, points, shots, trade).filter((r) => missingWalls(roomWalls(r, shots)).length > 0) : [];
}

/** Punkty, których trasę widać na zdjęciach ścian: pomieszczenie ma zdjęcie i żadnych braków. */
export function pointsOnWallPhotos(rooms: readonly Room[], points: readonly WaterPoint[], shots: WallShots): string[] {
  const done = new Set(rooms.filter((r) => shots.has(r.id) && missingWalls(roomWalls(r, shots)).length === 0).map((r) => r.id));
  return points.filter((p) => done.has(p.room)).map((p) => p.id);
}

export const wallCaption = (roomName: string, wall: WallId): string => `${roomName} · ${wallLabel(wall)}`;

/** Najwięcej zdjęć w jednym PDF; ponad to zostaje najnowsze z każdej ściany. */
export const ROUTES_PDF_PHOTOS_MAX = 120;

export interface RoutesRoom { name: string; photos: { ref: string; caption: string }[]; noRoutes: string; missing: string; /** Zdjęcia tego pomieszczenia, które się nie zmieściły. */ left: number }
export interface RoutesDoc { site: string; address?: string; date: string; rooms: RoutesRoom[]; /** Zdjęcia, które się nie zmieściły. */ left: number }

/** Treść PDF „Trasy przed zakryciem”. Pomieszczenia bez zdjęć i oznaczeń pomija: nie są częścią dokumentacji. */
export function buildRoutesDoc(site: { name: string; address?: string }, rooms: readonly Room[], shots: WallShots, now: number): RoutesDoc {
  const states = rooms.map((r) => ({ room: r, walls: roomWalls(r, shots) })).filter(({ room, walls }) => shots.has(room.id) || walls.some((w) => w.noRoutes));
  const all = states.reduce((n, { walls }) => n + walls.reduce((m, w) => m + w.shots.length, 0), 0);
  const newestOnly = all > ROUTES_PDF_PHOTOS_MAX;
  let room = ROUTES_PDF_PHOTOS_MAX;
  const out = states.map(({ room: r, walls }): RoutesRoom => {
    const photos = walls.flatMap((w) => (newestOnly ? w.shots.slice(-1) : w.shots).map((s) => ({ ref: s.ref, caption: `${w.label}, ${dateDmy(s.at)}` }))).slice(0, room);
    room -= photos.length;
    const left = walls.reduce((n, w) => n + w.shots.length, 0) - photos.length;
    // Ściana ze zdjęciem mimo „bez przewodów” ma zdjęcie — ono rozstrzyga.
    return { name: r.name, photos, noRoutes: wallsPhrase(walls.filter((w) => w.noRoutes && w.shots.length === 0)), missing: wallsPhrase(missingWalls(walls)), left };
  });
  return { site: site.name, ...(site.address ? { address: site.address } : {}), date: dateDmy(now), rooms: out, left: out.reduce((n, r) => n + r.left, 0) };
}
