import type { Note } from "@/lib/types/note";
import { imageStore } from "@/lib/imageStore";
import { createSchedule, saveBonus, savePattern, setActiveSchedule, setDayEntry, setDayShift, setHourlyRate, setPaidGross, shiftStore } from "@/lib/shifts/store";
import { MAIN_SCHEDULE_ID } from "@/lib/shifts/yShifts";
import { saveSiteCard } from "@/lib/study/siteActions";
import { addRoom, getSitePoints, savePoint, togglePointStep } from "@/lib/study/pointsStore";
import { addCircuit, patchCircuit, patchMeasureHead } from "@/lib/study/measureStore";
import { saveKit } from "@/lib/study/kitsStore";
import { saveEntryCheckItems } from "@/lib/study/entryCheckStore";
import { DEFAULT_TRADE_PREFS, tradePrefsStore } from "@/lib/study/tradePrefs";

/**
 * Wspólny zasiew wzorców kopii (0.4 planu „gotowa dla ludzi”): Grafik z cyklem i premią, drugi grafik, budowa elektryka
 * z punktami, zestawem, listą przed wejściem i podpisanymi pomiarami. Dane syntetyczne. Nowy dział dopisuje się tutaj:
 * wejdzie do wzorca następnego wydania (`releases.test.ts`) i do nowego wzorca działów (`sections.test.ts`).
 */
export const T = Date.UTC(2026, 11, 1, 12);
export const SEED = { site: "lipowa-5", second: "Dorobek", day: "2026-12-01", secondDay: "2026-12-05", month: "2026-12" } as const;

const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

export const seedNote = (id: string, over: Partial<Note> = {}): Note => ({
  id, title: `Notatka ${id}`, content: `Treść ${id}`, color: "default", pinned: false, archived: false, trashed: false,
  trashedAt: null, labels: [], reminder: null, priority: "none", images: [], checklist: [], folderId: null,
  order: 0, createdAt: T, updatedAt: T, ...over,
});

/** Grafik główny i drugi: dni, notatka dnia, cykl, premia, stawka i kwota z paska. Zostawia aktywny grafik główny. */
export function seedShifts(): void {
  setActiveSchedule(MAIN_SCHEDULE_ID);
  setDayShift(SEED.day, "d");
  setDayEntry("2026-12-02", { type: "n", note: "za Marka" });
  savePattern({ id: "p-dn", name: "Dzień, noc, wolne", steps: ["d", "n", null, null], anchor: SEED.day });
  saveBonus({ id: "b-swieta", month: SEED.month, name: "Święta", amount: 500 });
  setHourlyRate(38);
  setPaidGross(SEED.month, 6740);
  const second = createSchedule(SEED.second)!;
  setActiveSchedule(second.id);
  setDayShift(SEED.secondDay, shiftStore.get().types[0].id);
  setHourlyRate(55);
  setPaidGross(SEED.month, 1250.5);
  setActiveSchedule(MAIN_SCHEDULE_ID);
}

/** Budowa elektryka: karta, pokój z punktami (jeden zrobiony do końca), zestaw, lista przed wejściem, pomiary z podpisem. */
export async function seedElectrician(): Promise<void> {
  const { site } = SEED;
  tradePrefsStore.set({ on: ["hydraulik", "elektryk"], def: "elektryk" });
  saveSiteCard(site, { name: "Lipowa 5", address: "ul. Lipowa 5", investor: "Inwestor", trade: "elektryk" }, T);
  const room = addRoom(site, "Salon", undefined, ["el-gniazdo-2", "el-wlacznik"], T)!;
  const [socket] = getSitePoints(site).points.filter((p) => p.room === room.id);
  savePoint(site, { ...socket, height: 30 });
  for (let i = 0; i < 3; i++) togglePointStep(site, getSitePoints(site).points.find((p) => p.id === socket.id)!, i, T + i);
  saveKit({ id: "z-gniazdo", name: "Gniazdo podwójne", fittings: [{ name: "Puszka 60", qty: 2 }], pipes: [], forPoints: ["el-gniazdo-2"], trade: "elektryk" });
  saveEntryCheckItems([{ id: "el-napiecie", text: "Wiem, gdzie wyłączyć zasilanie" }, { id: "k-klucze", text: "Klucz do rozdzielnicy" }], "elektryk");
  const sockets = addCircuit(site, "Gniazda salon", T)!;
  patchCircuit(site, sockets.id, { protection: "B16", pe: 0.35, iso: 500, isoOver: true, loop: 0.8, rcdMa: 30, rcdMs: 24, polarity: true, verdict: "ok", note: "po wymianie puszki" });
  addCircuit(site, "Światło", T + 1);
  const [image] = await imageStore.ingest([PNG]);
  patchMeasureHead(site, { date: SEED.day, person: "Jan Testowy", license: "E/123/2026", meter: "MPI-530", signature: { image, name: "Jan Testowy", at: T } });
}

/** Ustawienie branż trzyma pamięć modułu, nie tylko `localStorage` — czyszczenie między testami. */
export const resetTradePrefs = () => tradePrefsStore.set(DEFAULT_TRADE_PREFS);

/** Pola koperty, które z natury różnią się między eksportami. */
const VOLATILE = new Set(["exportedAt", "schema", "appVersion"]);

/** Sekcje działów są w kopii tekstem JSON — rozpakowane, żeby porównać ich treść, nie kolejność kluczy. */
const unpack = (v: unknown): unknown => {
  if (typeof v !== "string" || !/^[[{]/.test(v)) return v;
  try { return JSON.parse(v); } catch { return v; }
};

/** Kopia tak, jak trafia do pliku (JSON gubi pola `undefined`), bez pól koperty zmiennych z natury. */
export const stableBackup = (backup: object) =>
  Object.fromEntries(Object.entries(JSON.parse(JSON.stringify(backup)) as object)
    .filter(([k]) => !VOLATILE.has(k)).map(([k, v]) => [k, unpack(v)]));
