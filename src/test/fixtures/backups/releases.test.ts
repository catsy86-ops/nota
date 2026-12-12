import { beforeEach, describe, expect, it } from "vitest";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { buildFullBackup } from "@/lib/backup/build";
import { parseFullBackup } from "@/lib/backup/parse";
import { restoreFullBackup } from "@/lib/backup/merge";
import { yjsStore } from "@/lib/yjsStore";
import { versionsStore } from "@/lib/versionsStore";
import { clearAllStorage } from "@/lib/notesStore";
import { setDayShift } from "@/lib/shifts/store";
import { addDebt } from "@/lib/debts/store";
import { setFeature } from "@/lib/featureFlags";
import { APP_VERSION } from "@/content/changelog";
import type { Note } from "@/lib/types/note";

/**
 * DA-1 (plan ostateczny, 2026-12-10): kopia z każdego wydania jako wzorzec. Koperta v3 stoi od listopada, ale jej
 * zawartość (pola notatek, sekcje działów) zmienia się co tydzień — wzorce `v1`–`v3` sprawdzają tylko kopertę.
 *
 * Przy wydaniu (podbiciu `APP_VERSION`): `GEN_RELEASE_FIXTURE=1 npx vitest run src/test/fixtures/backups/releases`
 * zapisuje `release-<wersja>.json` z bieżącego kodu; plik idzie do tego samego commitu. Starych wzorców się nie
 * zmienia — mają zostać takie, jakie zapisało dane wydanie. Test: bieżący kod przywraca każdy wzorzec, a ponowny
 * eksport ma te same sekcje co wzorzec, czyli nic nie zginęło po drodze. Dane syntetyczne.
 */
const DIR = resolve(process.cwd(), "src/test/fixtures/backups");
const RELEASE = /^release-(\d{4}\.\d{2}\.\d{2})\.json$/;
const T = Date.UTC(2026, 11, 1, 12);
const ALL = { versions: true, settings: true, achievements: true, shifts: true, study: true };
/** Pola koperty, które z natury różnią się między eksportami. */
const VOLATILE = new Set(["exportedAt", "schema"]);

const note = (id: string, over: Partial<Note> = {}): Note => ({
  id, title: `Notatka ${id}`, content: `Treść ${id}`, color: "default", pinned: false, archived: false, trashed: false,
  trashedAt: null, labels: [], reminder: null, priority: "none", images: [], checklist: [], folderId: null,
  order: 0, createdAt: T, updatedAt: T, ...over,
});

/** Sekcje działów są w kopii tekstem JSON — rozpakowane, żeby porównać ich treść, nie kolejność kluczy. */
const unpack = (v: unknown): unknown => {
  if (typeof v !== "string" || !/^[[{]/.test(v)) return v;
  try { return JSON.parse(v); } catch { return v; }
};

/** Kopia tak, jak trafia do pliku (JSON gubi pola `undefined`), bez pól koperty zmiennych z natury. */
const stable = (backup: object) =>
  Object.fromEntries(Object.entries(JSON.parse(JSON.stringify(backup)) as object)
    .filter(([k]) => !VOLATILE.has(k)).map(([k, v]) => [k, unpack(v)]));

beforeEach(async () => {
  localStorage.clear();
  await clearAllStorage();
  await yjsStore.resetForTests();
  versionsStore.replaceAll([]);
});

it.runIf(process.env.GEN_RELEASE_FIXTURE)("generator wzorca wydania", async () => {
  yjsStore.upsertFolder({ id: "f1", name: "Dom", color: "default", emoji: null, parentId: null, order: 0, createdAt: T, updatedAt: T });
  yjsStore.addLabel("pilne");
  yjsStore.upsertNote(note("r1", {
    pinned: true, labels: ["pilne"], folderId: "f1", aliases: ["Rura"], icon: "🔧", favorite: true, priority: "high",
    reminder: T + 86_400_000, reminderRepeat: "monthly", reminderDay: 31, reminderLead: 15, reminderTime: 9 * 60,
  }));
  yjsStore.upsertNote(note("r2", { parentId: "r1", checklist: [{ id: "c1", text: "kolano 90°", checked: true }], wide: true }));
  yjsStore.upsertNote(note("r3", { archived: true, dailyDate: "2026-12-01", content: "Zażółć gęślą jaźń\n\n![[r1]]" }));
  setDayShift("2026-12-01", "d");
  addDebt({ person: "Ola", kind: "lent", amount: 12_000, at: "2026-12-01", note: "na materiał" });
  setFeature("workTrials", true);
  const full = { ...(await buildFullBackup()), exportedAt: T };
  writeFileSync(resolve(DIR, `release-${APP_VERSION}.json`), JSON.stringify(full, null, 2) + "\n");
});

describe("wzorce wydań (DA-1)", () => {
  const files = readdirSync(DIR).filter((f) => RELEASE.test(f)).sort();

  it("bieżące wydanie ma wzorzec", () => {
    expect(files, `brak release-${APP_VERSION}.json — uruchom generator (opis na górze pliku)`).toContain(`release-${APP_VERSION}.json`);
  });

  it.each(files)("%s: przywrócenie i ponowny eksport bez strat", async (f) => {
    const raw = JSON.parse(readFileSync(resolve(DIR, f), "utf8"));
    const backup = await parseFullBackup(JSON.stringify(raw));
    expect((await restoreFullBackup(backup, ALL)).failed).toEqual([]);
    // Wszystko ze wzorca jest w ponownym eksporcie; nowsza wersja może dopisać pola domyślne (np. `order` typu
    // zmiany w Grafiku) — to normalizacja, nie strata.
    // Spis sekcji (`sections`) też może urosnąć (np. „Kanwy”, Faza 8) — wszystkie dawne sekcje muszą w nim zostać.
    const { sections: nowSections, ...now } = stable(await buildFullBackup());
    const { sections: oldSections, ...old } = stable(raw);
    expect(now).toMatchObject(old);
    expect(nowSections).toEqual(expect.arrayContaining((oldSections as unknown[]) ?? []));
  });
});
