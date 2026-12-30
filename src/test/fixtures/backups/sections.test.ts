import { beforeEach, describe, expect, it } from "vitest";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { buildFullBackup } from "@/lib/backup/build";
import { parseFullBackup } from "@/lib/backup/parse";
import { restoreFullBackup } from "@/lib/backup/merge";
import { imageStore } from "@/lib/imageStore";
import { clearAllStorage } from "@/lib/notesStore";
import { MAIN_SCHEDULE_ID } from "@/lib/shifts/yShifts";
import { createSchedule, extraSchedulesDump, mainShiftData, restoreExtraSchedule, scheduleDump, setActiveSchedule, setDayShift } from "@/lib/shifts/store";
import { PRACA } from "@/lib/storage/names";
import { entryCheckDump } from "@/lib/study/entryCheckStore";
import { getKits } from "@/lib/study/kitsStore";
import { addCircuit, getSiteMeasure, mergeSiteMeasureDump, patchCircuit } from "@/lib/study/measureStore";
import { addRoom, getSitePoints } from "@/lib/study/pointsStore";
import { getStudy } from "@/lib/study/store";
import { versionsStore } from "@/lib/versionsStore";
import { yjsStore } from "@/lib/yjsStore";
import { resetTradePrefs, SEED, seedElectrician, seedNote, seedShifts, stableBackup, T } from "./workSeed";

/**
 * 0.4 planu „gotowa dla ludzi”: wzorzec kopii z działami, których nie miały `v1`–`v3` ani wzorzec wydania 2026.12.10 —
 * Grafik z cyklem i premią, drugi grafik, budowa elektryka z punktami i pomiarami. Dwa przypadki: czysty telefon
 * (wraca wszystko) i telefon z własnymi danymi (kopia dokłada, nie nadpisuje).
 *
 * Zmiana kształtu działu: `GEN_SECTIONS_FIXTURE=1 npx vitest run src/test/fixtures/backups/sections` zapisuje **nowy** plik
 * `dzialy-<data>.json`. Starych wzorców się nie zmienia.
 */
const DIR = resolve(process.cwd(), "src/test/fixtures/backups");
const FIXTURE = /^dzialy-\d{4}-\d{2}-\d{2}\.json$/;
const ALL = { versions: true, settings: true, achievements: true, shifts: true, study: true };
const read = (f: string) => JSON.parse(readFileSync(resolve(DIR, f), "utf8")) as Record<string, unknown>;

beforeEach(async () => {
  setActiveSchedule(MAIN_SCHEDULE_ID);
  resetTradePrefs();
  localStorage.clear();
  await clearAllStorage();
  await yjsStore.resetForTests();
  versionsStore.replaceAll([]);
});

it.runIf(process.env.GEN_SECTIONS_FIXTURE)("generator wzorca działów", async () => {
  yjsStore.upsertNote(seedNote("d1"));
  seedShifts();
  await seedElectrician();
  const { appVersion: _v, ...full } = await buildFullBackup();
  const day = new Date().toLocaleDateString("sv-SE");
  writeFileSync(resolve(DIR, `dzialy-${day}.json`), JSON.stringify({ ...full, exportedAt: T }, null, 2) + "\n");
});

describe("wzorzec działów: Grafik, drugi grafik, elektryk, pomiary (0.4)", () => {
  const files = readdirSync(DIR).filter((f) => FIXTURE.test(f)).sort();
  it("wzorzec istnieje", () => { expect(files.length).toBeGreaterThan(0); });

  it.each(files)("%s: czysty telefon dostaje wszystko, a ponowny eksport niczego nie gubi", async (f) => {
    const raw = read(f);
    const result = await restoreFullBackup(await parseFullBackup(JSON.stringify(raw)), ALL);
    expect(result).toEqual({ studyDropped: 0, schedulesSkipped: 0, failed: [], withheld: 0 });

    const main = mainShiftData();
    expect(main.days[SEED.day]?.type).toBe("d");
    expect(main.days["2026-12-02"]).toMatchObject({ type: "n", note: "za Marka" });
    expect(main.patterns).toMatchObject([{ id: "p-dn", steps: ["d", "n", null, null], anchor: SEED.day }]);
    expect(main.bonuses).toMatchObject([{ name: "Święta", amount: 500 }]);
    expect(main).toMatchObject({ hourlyRate: 38, paidGross: { [SEED.month]: 6740 } });

    const [second, ...rest] = extraSchedulesDump();
    expect(rest).toEqual([]);
    expect(second.name).toBe(SEED.second);
    expect(Object.keys(second.data.days)).toEqual([SEED.secondDay]);
    expect(second.data).toMatchObject({ hourlyRate: 55, paidGross: { [SEED.month]: 1250.5 } });

    expect(getStudy().sites[SEED.site]).toMatchObject({ name: "Lipowa 5", trade: "elektryk" });
    const { rooms, points } = getSitePoints(SEED.site);
    expect(rooms.map((r) => r.name)).toEqual(["Salon"]);
    expect(points.map((p) => p.type)).toEqual(["el-gniazdo-2", "el-wlacznik"]);
    expect(points[0]).toMatchObject({ height: 30, steps: { podejscie: T, proba: T + 1, montaz: T + 2 } });
    expect(getKits("elektryk").kits.find((k) => k.id === "z-gniazdo")).toMatchObject({ name: "Gniazdo podwójne", forPoints: ["el-gniazdo-2"] });
    expect(JSON.stringify(entryCheckDump())).toContain("Klucz do rozdzielnicy");
    expect(JSON.parse(localStorage.getItem(PRACA.trades)!)).toEqual({ on: ["hydraulik", "elektryk"], def: "elektryk" });

    const { circuits, head } = getSiteMeasure(SEED.site);
    expect(circuits).toMatchObject([
      { name: "Gniazda salon", protection: "B16", pe: 0.35, iso: 500, isoOver: true, loop: 0.8, rcdMa: 30, rcdMs: 24, polarity: true, verdict: "ok", note: "po wymianie puszki" },
      { name: "Światło" },
    ]);
    expect(circuits[1]).not.toHaveProperty("verdict");
    expect(head).toMatchObject({ date: SEED.day, person: "Jan Testowy", license: "E/123/2026", meter: "MPI-530", signature: { name: "Jan Testowy", at: T } });
    expect(await imageStore.getDataUrl(head.signature!.image)).toMatch(/^data:image\/png;base64,/);

    const { sections: nowSections, ...now } = stableBackup(await buildFullBackup());
    const { sections: oldSections, ...old } = stableBackup(raw);
    expect(now).toMatchObject(old);
    expect(nowSections).toEqual(expect.arrayContaining(oldSections as unknown[]));
  });

  it.each(files)("%s: telefon z własnymi danymi — kopia dokłada braki i nie nadpisuje pomiarów, punktów ani drugiego grafiku", async (f) => {
    const raw = read(f);
    const backup = await parseFullBackup(JSON.stringify(raw));
    const [saved] = JSON.parse(raw.shiftSchedules as string) as { id: string; name: string; data: ReturnType<typeof scheduleDump> }[];

    // Ten sam drugi grafik ze zmienionym dniem i nowym dniem, własny trzeci grafik.
    restoreExtraSchedule(saved.id, saved.name, saved.data);
    setActiveSchedule(saved.id);
    setDayShift(SEED.secondDay, "n");
    setDayShift("2026-12-06", "d");
    const third = createSchedule("Weekendy")!;
    setActiveSchedule(MAIN_SCHEDULE_ID);
    // Ta sama budowa: poprawiony wynik pierwszego obwodu, drugiego brak, trzeci tylko tutaj, własny pokój.
    const dump = JSON.parse(raw.siteMeasure as string) as { sites: Record<string, ReturnType<typeof getSiteMeasure>> };
    const [first, light] = dump.sites[SEED.site].circuits;
    mergeSiteMeasureDump({ sites: { [SEED.site]: { circuits: [first], head: { person: "Anna Inna" } } } });
    patchCircuit(SEED.site, first.id, { iso: 200, isoOver: undefined, verdict: "bad" });
    const own = addCircuit(SEED.site, "Płyta", T + 5)!;
    const room = addRoom(SEED.site, "Kuchnia", undefined, ["el-plyta"], T + 5)!;

    expect(await restoreFullBackup(backup, ALL)).toMatchObject({ schedulesSkipped: 0, failed: [] });

    const second = scheduleDump(saved.id);
    expect(second.days[SEED.secondDay]?.type).toBe("n");
    expect(second.days["2026-12-06"]?.type).toBe("d");
    expect(extraSchedulesDump().map((s) => s.id).sort()).toEqual([saved.id, third.id].sort());
    const { circuits, head } = getSiteMeasure(SEED.site);
    expect(new Set(circuits.map((c) => c.id))).toEqual(new Set([first.id, light.id, own.id]));
    expect(circuits.find((c) => c.id === first.id)).toMatchObject({ iso: 200, verdict: "bad" });
    expect(circuits.find((c) => c.id === first.id)).not.toHaveProperty("isoOver");
    expect(head).toEqual({ person: "Anna Inna" });
    expect(getSitePoints(SEED.site).rooms.map((r) => r.name).sort()).toEqual(["Kuchnia", "Salon"]);
    expect(getSitePoints(SEED.site).points.filter((p) => p.room === room.id)).toHaveLength(1);
  });
});
