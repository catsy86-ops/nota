import { beforeEach, describe, expect, it } from "vitest";
import { yjsStore } from "@/lib/yjsStore";
import { resetStudyForTests } from "../data";
import { buildHandover, handoverText, handoverTitle } from "../handover";
import type { JournalEntry } from "../journalEntry";
import { entryHeadline, entryShareText } from "../journalView";
import { storedKit } from "../kits";
import { materialCsv, materialUsage } from "../materialUsage";
import { nextAction } from "../nextAction";
import { supplierOrderText } from "../order";
import { cleanPoint, newPoint, pointsTodo, storedPoint, toggleStep } from "../points";
import { materialChips } from "../quoteSuggest";
import { buildJournalReport, reportText } from "../report";
import { applySitePattern } from "../sitePatterns";
import { cleanSite, newSiteTrade, resolveSite } from "../sites";
import { missingStages, siteStages, STAGES_MAX, stagesForTrade } from "../stages";
import { acceptanceChecklist, stageTemplateKey } from "../stageTemplates";
import { addJournalEntry, getStudy, saveSiteCard, setSiteTrade, siteDirectoryOf } from "../store";
import { cleanTradePrefs, DEFAULT_TRADE_PREFS, toggleTrade, tradePrefsStore } from "../tradePrefs";
import { cleanTrade, sitePack, TRADE_IDS, tradeOf, tradePack } from "./registry";
import { materialPhrase, materialTitles } from "./words";

/** Słowa, których na budowie elektryka nie ma być nigdzie: ani w raporcie, ani w zamówieniu, ani w protokole. */
const PLUMBING = /kształt|\brur|podejści|szczelnoś|hydraul|kanaliz|wod-kan|piony/i;

const at = new Date(2026, 11, 24, 9).getTime();
const site = { id: "s1", name: "Lipowa 5", address: "", investor: "", trade: "elektryk" };
const entry = (over: Partial<JournalEntry> = {}) => ({
  id: "e1", at, kind: "ok", topic: null, text: "", site: "Lipowa 5", siteId: "s1", checked: [], images: [],
  fittings: [{ name: "Gniazdo podwójne", qty: 4 }], pipes: [{ name: "Przewód YDYp 3×2,5", cm: 2400 }], ...over,
}) as JournalEntry;
const card = (id: string) => siteDirectoryOf(getStudy()).find((s) => s.id === id)!;

describe("treść budowy elektryka", () => {
  it("nagłówek wpisu, wiadomość, raport i zamówienie mówią o osprzęcie i przewodach", () => {
    expect(entryHeadline(entry(), "elektryk")).toBe("Osprzęt");
    const share = entryShareText(entry(), "elektryk");
    const report = reportText(buildJournalReport([entry()], { siteId: "s1", siteCard: site, from: "2026-12-24", to: "2026-12-24" }));
    const order = supplierOrderText("Lipowa 5", { items: [{ name: "Gniazdo podwójne", qty: 4 }], pipes: [{ name: "Przewód YDYp 3×2,5", cm: 2400 }], since: null, entries: 1 }, [], "elektryk");
    for (const text of [share, report, order]) {
      expect(text).toContain("Gniazdo podwójne");
      expect(text).toMatch(/osprzęt/i);
      expect(text).toMatch(/przew[oó]d/i);
      expect(text).not.toMatch(PLUMBING);
    }
  });

  it("raport z budów różnych branż nie nazywa sumy po jednej z nich", () => {
    const plumbing = entry({ id: "e2", site: "Długa 1", siteId: "s2", fittings: [{ name: "Kolano 16", qty: 2 }], pipes: [] });
    const r = buildJournalReport([entry(), plumbing], { siteId: null, sites: { s1: site, s2: { name: "Długa 1" } }, from: "2026-12-24", to: "2026-12-24" });
    expect(r.material).toEqual({ pieces: "Materiał w sztukach", lengths: "Materiał w metrach" });
    const text = reportText(r);
    expect(text).toContain("Osprzęt: Gniazdo podwójne × 4");
    expect(text).toContain("Kształtki: Kolano 16 × 2");
  });

  it("wpis bez budowy bierze branżę domyślną, a bez ustawienia — hydraulika", () => {
    const loose = entry({ site: "", siteId: undefined });
    const opts = { siteId: null, from: "2026-12-24", to: "2026-12-24" };
    expect(buildJournalReport([loose], { ...opts, defTrade: "elektryk" }).material.pieces).toBe("Osprzęt");
    expect(buildJournalReport([loose], opts).material.pieces).toBe("Kształtki");
  });

  it("protokół odbioru: tytuł branży i bez sekcji prób szczelności, dopóki nie ma w dzienniku próby", () => {
    const h = buildHandover([entry()], site, at);
    expect(handoverTitle(h, "paper")).toBe("Protokół odbioru instalacji elektrycznej");
    expect(handoverText(h)).not.toMatch(PLUMBING);
    expect(handoverText({ ...h, trade: "hydraulik" })).toContain("Brak protokołów prób w dzienniku.");
  });

  it("zakrycie: zdjęcia puszek i kabli, a punkty liczą kroki elektryka", () => {
    const stages = siteStages(site).map((s, i) => (i < 3 ? { ...s, done: at } : s));
    const covered = toggleStep(newPoint("p", "r", "el-gniazdo", 0), 0, at);
    const a = nextAction({ siteName: "Lipowa 5", hour: 12, entriesToday: 1, stages, points: [covered], pointsWithPhoto: new Set(), trade: "elektryk" });
    expect(a.kind).toBe("cover-photos");
    expect(a.detail).not.toMatch(PLUMBING);
    expect(pointsTodo([newPoint("p", "r", "el-gniazdo", 0)], "elektryk")).not.toMatch(PLUMBING);
  });

  it("CSV zużycia i chipy cennika mają nazwy z katalogu elektryka", () => {
    const usage = materialUsage([entry()], "s1", undefined, {});
    expect(materialCsv(usage, {}, "elektryk")).not.toMatch(PLUMBING);
    const name = tradePack("elektryk").material.pieceGroups![0].items[0];
    expect(materialChips({ [name.toLowerCase()]: 5 }, "hydraulik")).toEqual([]);
  });

  it("nagłówki materiału i zdanie do pustej listy: jedna branża — jej słowa, kilka — wspólne", () => {
    expect(materialTitles([])).toEqual({ pieces: "Kształtki", lengths: "Rury" });
    expect(materialPhrase(["hydraulik"])).toBe("kształtki i rury");
    expect(materialPhrase(["elektryk"])).toBe("osprzęt i przewody");
    expect(materialPhrase(["hydraulik", "elektryk"])).toBe("materiał");
  });
});

describe("branża w karcie budowy", () => {
  it("hydraulik nie zapisuje pola, a branża z nowszej wersji zostaje, choć pokazuje się jak hydraulik", () => {
    expect(cleanTrade("hydraulik")).toBeUndefined();
    expect(cleanSite({ ...site, trade: "ciesla" })?.trade).toBe("ciesla");
    expect(tradeOf({ trade: "ciesla" })).toBe("hydraulik");
    expect(cleanSite({ ...site, trade: "<b>" })?.trade).toBeUndefined();
    expect(newSiteTrade("ciesla")).toEqual({ trade: "ciesla" });
  });

  it("nowa budowa elektryka ma etapy zapisane w karcie — starsza aplikacja nie pokaże na niej etapów hydraulika", () => {
    expect(resolveSite([], "Lipowa 5", 1, "elektryk").card).toMatchObject({ trade: "elektryk", stages: tradePack("elektryk").stages });
    expect(resolveSite([], "Lipowa 5", 1).card).not.toHaveProperty("stages");
  });

  it("zmiana branży: zrobione, własne i wspólne etapy zostają, reszta z nowej listy", () => {
    const next = stagesForTrade([{ id: "woda", name: "Rozprowadzenie wody", done: 5 }, { id: "bialy", name: "Biały montaż" }, { id: "s-1", name: "Mój etap" }, { id: "odbior", name: "Odbiór", done: 9 }], "elektryk");
    expect(next[0]).toEqual({ id: "woda", name: "Rozprowadzenie wody", done: 5 });
    expect(next.at(-1)).toEqual({ id: "s-1", name: "Mój etap" });
    expect(next.find((s) => s.id === "odbior")?.done).toBe(9);
    expect(next.filter((s) => s.id.startsWith("el-"))).toHaveLength(6);
    expect(next.some((s) => s.id === "bialy")).toBe(false);
  });

  it("zmiana branży: ponad limit odpada koniec nowej listy, a nie własne etapy; etap z kwotą zostaje", () => {
    const done = tradePack("hydraulik").stages.slice(0, 4).map((s) => ({ ...s, done: 1 }));
    const own = Array.from({ length: 10 }, (_, i) => ({ id: `s-${i}`, name: `Mój etap ${i}` }));
    const next = stagesForTrade([...done, ...own], "elektryk");
    expect(next).toHaveLength(STAGES_MAX);
    expect(next.slice(-10)).toEqual(own);
    expect(next.slice(0, 4)).toEqual(done);
    expect(missingStages(next, "elektryk").map((s) => s.name)).toEqual(tradePack("elektryk").stages.slice(6).map((s) => s.name));
    const paid = stagesForTrade([{ id: "bialy", name: "Biały montaż" }, { id: "proba", name: "Próba szczelności" }], "elektryk", new Set(["bialy"]));
    expect(paid.map((s) => s.id)).toEqual([...tradePack("elektryk").stages.map((s) => s.id), "bialy"]);
  });

  it("etapy z drugiej branży: tylko te, których budowa nie ma", () => {
    const more = missingStages(siteStages(site), "hydraulik");
    expect(more.length).toBeGreaterThan(0);
    expect(more.map((s) => s.id)).not.toContain("odbior");
    expect(more.map((s) => s.id)).not.toContain("zakrycie");
  });

  it("własna lista etapu elektryka nie podmienia listy hydraulika o tym samym etapie", () => {
    const stage = { id: "odbior", name: "Odbiór" };
    expect(stageTemplateKey(stage, "elektryk")).not.toBe(stageTemplateKey(stage, "hydraulik"));
    expect(JSON.stringify(acceptanceChecklist(siteStages(site), [], "elektryk"))).not.toMatch(PLUMBING);
  });
});

describe("magazyn: budowa elektryka", () => {
  beforeEach(async () => {
    localStorage.clear();
    await yjsStore.resetForTests();
    resetStudyForTests();
    tradePrefsStore.set(DEFAULT_TRADE_PREFS);
  });

  it("wpis z nową nazwą zakłada budowę w branży domyślnej", () => {
    tradePrefsStore.set({ on: ["hydraulik", "elektryk"], def: "elektryk" });
    const e = addJournalEntry({ kind: "ok", topic: null, text: "Trasy w salonie", site: "Nowa Elektryczna 1" })!;
    expect(card(e.siteId!)).toMatchObject({ trade: "elektryk" });
    expect(siteStages(card(e.siteId!)).map((s) => s.id)).toEqual(tradePack("elektryk").stages.map((s) => s.id));
  });

  it("zapis danych karty nie zmienia branży, a zmiana branży ma pełne cofnięcie", () => {
    saveSiteCard("zmiana", { name: "Zmiana 2", address: "", investor: "", trade: "elektryk" });
    saveSiteCard("zmiana", { name: "Zmiana 2", address: "Kraków", investor: "", trade: "hydraulik" });
    expect(tradeOf(card("zmiana"))).toBe("elektryk");
    const before = siteStages(card("zmiana"));
    const { undo, skipped } = setSiteTrade("zmiana", "hydraulik")!;
    expect(skipped).toEqual([]);
    expect(tradeOf(card("zmiana"))).toBe("hydraulik");
    expect(siteStages(card("zmiana")).map((s) => s.id)).toEqual(tradePack("hydraulik").stages.map((s) => s.id));
    undo();
    expect(tradeOf(card("zmiana"))).toBe("elektryk");
    expect(siteStages(card("zmiana"))).toEqual(before);
    expect(setSiteTrade("zmiana", "elektryk")).toBeNull();
  });

  it("wzorzec zastępuje etapy z paczki, zamiast dopisywać swoje pod nimi", () => {
    saveSiteCard("wzor", { name: "Wzór 3", address: "", investor: "", trade: "elektryk" });
    applySitePattern("wzor", { stages: [{ id: "el-pomiary", name: "Pomiary" }, { id: "s-9", name: "Alarm" }], rooms: [] });
    expect(siteStages(card("wzor")).map((s) => s.id)).toEqual(["el-pomiary", "s-9"]);
  });
});

describe("zgodność z aplikacją sprzed branż", () => {
  it("punkt i zestaw elektryka mają w dokumencie rodzaj „inny” i pole, którego stara wersja nie kasuje", () => {
    const p = newPoint("p1", "r1", "el-gniazdo", 0);
    const stored = storedPoint(p);
    expect(stored).toMatchObject({ type: "inny", kind: "el-gniazdo" });
    expect(cleanPoint(stored)?.type).toBe("el-gniazdo");
    expect(storedPoint(newPoint("p2", "r1", "umywalka", 0))).not.toHaveProperty("kind");
    const kit = tradePack("elektryk").kits[0];
    expect(storedKit(kit)).toMatchObject({ kinds: ["el-gniazdo"], trade: "elektryk" });
    expect(storedKit(kit)).not.toHaveProperty("forPoints");
  });

});

describe("ustawienie „Branże”", () => {
  it("na start sam hydraulik, a śmieci wracają do niego", () => {
    for (const raw of [undefined, null, 5, {}, { on: [] }, { on: ["ciesla"], def: "ciesla" }]) expect(cleanTradePrefs(raw)).toEqual(DEFAULT_TRADE_PREFS);
    expect(cleanTradePrefs({ on: ["elektryk"], def: "hydraulik" })).toEqual({ on: ["elektryk"], def: "elektryk" });
  });

  it("ostatniej nie da się wyłączyć, a wyłączenie domyślnej przenosi ją na pozostałą", () => {
    expect(toggleTrade(DEFAULT_TRADE_PREFS, "hydraulik")).toBeNull();
    const both = toggleTrade(DEFAULT_TRADE_PREFS, "elektryk")!;
    expect(both).toEqual({ on: ["hydraulik", "elektryk"], def: "hydraulik" });
    expect(toggleTrade(both, "hydraulik")).toEqual({ on: ["elektryk"], def: "elektryk" });
  });

  it("wyłączona branża nie zmienia budowy", () => {
    tradePrefsStore.set(DEFAULT_TRADE_PREFS);
    expect(sitePack(site).id).toBe("elektryk");
  });
});

describe("rejestr", () => {
  it("rodzaje punktów, zestawy i etapy różnych branż mają różne id poza wspólnymi", () => {
    const shared = new Set(["inny", "zakrycie", "odbior"]);
    const ids = TRADE_IDS.flatMap((t) => { const p = tradePack(t); return [...p.points.types, ...p.points.rooms, ...p.stages, ...p.kits].map((x) => x.id).filter((id) => !shared.has(id)); });
    expect(ids.filter((id, i) => ids.indexOf(id) !== i)).toEqual([]);
  });
});
