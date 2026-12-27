import { describe, expect, it } from "vitest";
import { cleanRoom, newPoint, type Room } from "./points";
import { buildRoutesDoc, missingWalls, pointsOnWallPhotos, roomsMissingWalls, roomsWithWalls, roomWalls, ROUTES_PDF_PHOTOS_MAX, wallShots, wallsPhrase } from "./wallPhotos";

const at = (d: number) => new Date(2026, 11, d, 10).getTime();
const shot = (room: string, wall: string, d: number, ...images: string[]) => ({ at: at(d), room, wall, images });
const salon: Room = { id: "s", name: "Salon", order: 0, noRoutes: ["3"] };
const kuchnia: Room = { id: "k", name: "Kuchnia", order: 1 };

describe("braki zdjęć ścian", () => {
  it("brakuje ścian bez zdjęcia i bez „bez przewodów”; sufit i podłoga nie są brakiem", () => {
    const shots = wallShots([shot("s", "1", 2, "b"), shot("s", "1", 1, "a"), shot("s", "nieznana", 1, "x"), shot("s", "2", 1)]);
    const walls = roomWalls(salon, shots);
    expect(walls[0].shots.map((x) => x.ref)).toEqual(["a", "b"]);
    expect(missingWalls(walls).map((w) => w.id)).toEqual(["2", "4"]);
    expect(wallsPhrase(missingWalls(walls))).toBe("ściana 2, 4");
    expect(wallsPhrase(walls.slice(3, 5))).toBe("ściana 4, sufit");
  });

  it("bez żadnego zdjęcia ściany nie ma uwag; po pierwszym liczą się wszystkie pomieszczenia", () => {
    expect(roomsMissingWalls([salon, kuchnia], [], wallShots([]), "elektryk")).toEqual([]);
    const full = ["1", "2", "4"].map((w) => shot("s", w, 1, w));
    expect(roomsMissingWalls([salon, kuchnia], [], wallShots(full), "elektryk").map((r) => r.name)).toEqual(["Kuchnia"]);
    const points = [newPoint("p1", "s", "el-gniazdo", 0), newPoint("p2", "k", "el-gniazdo", 0)];
    expect(pointsOnWallPhotos([salon, kuchnia], points, wallShots(full))).toEqual(["p1"]);
    expect(pointsOnWallPhotos([salon], points, wallShots(full.slice(1)))).toEqual([]);
  });

  it("w innej branży liczą się tylko pomieszczenia z prądem albo ze zdjęciem ściany", () => {
    const points = [newPoint("p1", "k", "el-gniazdo", 0), newPoint("p2", "s", "umywalka", 0)];
    expect(roomsWithWalls([salon, kuchnia], points, wallShots([]), "hydraulik")).toEqual([kuchnia]);
    expect(roomsWithWalls([salon, kuchnia], points, wallShots([shot("s", "1", 1, "a")]), "hydraulik")).toHaveLength(2);
    expect(roomsWithWalls([salon, kuchnia], [], wallShots([]), "elektryk")).toHaveLength(2);
  });

  it("oznaczenia pomieszczenia: powtórki i śmieci odpadają, puste pole znika", () => {
    expect(cleanRoom({ ...salon, noRoutes: ["3", "3", 5, ""] })).toEqual(salon);
    expect(cleanRoom({ ...salon, noRoutes: [] })).not.toHaveProperty("noRoutes");
  });
});

describe("buildRoutesDoc", () => {
  it("zdjęcia w kolejności ścian z datą, osobno „bez przewodów” i braki; pusty pokój pominięty", () => {
    const doc = buildRoutesDoc({ name: "Lipowa 5" }, [salon, kuchnia], wallShots([shot("s", "sufit", 3, "c"), shot("s", "1", 2, "a")]), at(27));
    expect(doc).toEqual({
      site: "Lipowa 5", date: "27.12.2026", left: 0,
      rooms: [{ name: "Salon", photos: [{ ref: "a", caption: "Ściana 1, 02.12.2026" }, { ref: "c", caption: "Sufit, 03.12.2026" }], noRoutes: "ściana 3", missing: "ściana 2, 4", left: 0 }],
    });
  });

  it("ponad limit zostaje najnowsze zdjęcie każdej ściany", () => {
    const many = Array.from({ length: ROUTES_PDF_PHOTOS_MAX }, (_, i) => ({ ...shot("s", "1", 1, `r${i}`), at: at(1) + i }));
    const doc = buildRoutesDoc({ name: "L" }, [salon], wallShots([...many, shot("s", "2", 1, "x")]), at(27));
    expect(doc.rooms[0].photos.map((p) => p.ref)).toEqual([`r${ROUTES_PDF_PHOTOS_MAX - 1}`, "x"]);
    expect(doc.left).toBe(ROUTES_PDF_PHOTOS_MAX - 1);
  });

  it("bardzo duża budowa: pomieszczenie bez miejsca na zdjęcia mówi, ile ich pominięto", () => {
    const rooms = Array.from({ length: 31 }, (_, i): Room => ({ id: `r${i}`, name: `Pokój ${i}`, order: i }));
    const doc = buildRoutesDoc({ name: "L" }, rooms, wallShots(rooms.flatMap((r) => ["1", "2", "3", "4"].map((w) => shot(r.id, w, 1, `${r.id}-${w}`)))), at(27));
    expect(doc.rooms.at(-1)).toMatchObject({ photos: [], missing: "", left: 4 });
    expect(doc.left).toBe(4);
  });
});
