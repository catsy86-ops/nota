import { beforeEach, describe, expect, it, vi } from "vitest";

const toastMock = vi.hoisted(() => Object.assign(vi.fn(() => "t"), { error: vi.fn(), success: vi.fn(), dismiss: vi.fn() }));
vi.mock("sonner", () => ({ toast: toastMock }));

import { yjsStore } from "@/lib/yjsStore";
import { currentSite, screenTrade } from "./currentSite";
import { resetStudyForTests } from "./data";
import { activeSitesByRecency } from "./siteRecency";
import { addJournalEntry, getStudy, saveSiteCard, setSite, setSiteArchived, siteDirectoryOf } from "./store";
import { cleanTradePrefs, DEFAULT_TRADE_PREFS, followTrade, tradePrefsStore, withTrade } from "./tradePrefs";
import { applyTrades, switchTrade } from "./tradeSwitch";
import { tradeOf } from "./trades/registry";
import type { TradeId } from "./trades/types";

const BOTH = { on: ["hydraulik", "elektryk"] as TradeId[], def: "hydraulik" as TradeId };
const sites = () => activeSitesByRecency(siteDirectoryOf(getStudy()), getStudy().journal);
const shown = () => currentSite(sites(), getStudy().site, tradePrefsStore.get().def)?.name;
const undoLast = () => (toastMock.mock.calls.at(-1) as unknown as [string, { action: { onClick: () => void } }])[1].action.onClick();

/** Budowa z jednym wpisem w danym dniu, żeby „ostatnio używana” była jednoznaczna. */
function site(id: string, name: string, trade: TradeId, day: number) {
  saveSiteCard(id, { name, address: "", investor: "", trade });
  addJournalEntry({ kind: "ok", topic: null, text: "Wpis", site: name, at: new Date(2026, 11, day, 9).getTime() });
}

beforeEach(async () => {
  localStorage.clear();
  toastMock.mockClear();
  await yjsStore.resetForTests();
  resetStudyForTests();
  tradePrefsStore.set(DEFAULT_TRADE_PREFS);
});

describe("bieżąca budowa i branża", () => {
  it("nowa budowa bierze branżę wybranej budowy, także gdy ta branża jest tu wyłączona", () => {
    site("b", "Klonowa 3", "elektryk", 12);
    setSite("Klonowa 3");
    expect(tradePrefsStore.get().on).toEqual(["hydraulik"]);
    expect(screenTrade()).toBe("elektryk");
    setSite("");
    expect(screenTrade()).toBe("hydraulik");
  });

  it("najpierw budowa arkusza wpisu, potem ostatnia z bieżącej branży, a bez niej żadna", () => {
    site("a", "Lipowa 5", "hydraulik", 10);
    site("b", "Klonowa 3", "elektryk", 12);
    expect(currentSite(sites(), "Lipowa 5", "elektryk")?.name).toBe("Lipowa 5");
    expect(currentSite(sites(), "", "hydraulik")?.name).toBe("Lipowa 5");
    expect(currentSite(sites(), "Nieznana 9", "elektryk")?.name).toBe("Klonowa 3");
    expect(currentSite(sites().filter((s) => tradeOf(s) === "hydraulik"), "", "elektryk")).toBeUndefined();
  });

  it("wybór budowy innej branży przestawia bieżącą, ale wyłączonej nie włącza", () => {
    site("a", "Lipowa 5", "hydraulik", 10);
    site("b", "Klonowa 3", "elektryk", 12);
    setSite("Klonowa 3");
    expect(tradePrefsStore.get()).toEqual(DEFAULT_TRADE_PREFS);
    tradePrefsStore.set(BOTH);
    setSite("Klonowa 3");
    expect(tradePrefsStore.get().def).toBe("elektryk");
    setSite("Nazwa dopiero wpisywana");
    expect(tradePrefsStore.get().def).toBe("elektryk");
    followTrade("hydraulik");
    expect(tradePrefsStore.get()).toEqual(BOTH);
  });

  it("`withTrade` włącza wyłączoną, trzyma stałą kolejność i przechodzi przez odczyt ustawienia", () => {
    const next = withTrade({ on: ["elektryk"], def: "elektryk" }, "hydraulik");
    expect(next).toEqual({ on: ["hydraulik", "elektryk"], def: "hydraulik" });
    expect(cleanTradePrefs(JSON.parse(JSON.stringify(next)))).toEqual(next);
  });
});

describe("przełączenie branży", () => {
  it("przechodzi na ostatnio używaną budowę branży i włącza branżę, a „Cofnij” oddaje budowę i ustawienie", () => {
    site("a", "Lipowa 5", "hydraulik", 14);
    site("b", "Klonowa 3", "elektryk", 10);
    site("c", "Polna 7", "elektryk", 12);
    setSite("Lipowa 5");
    switchTrade("elektryk");
    expect(shown()).toBe("Polna 7");
    expect(getStudy().site).toBe("Polna 7");
    expect(tradePrefsStore.get()).toEqual({ on: ["hydraulik", "elektryk"], def: "elektryk" });
    undoLast();
    expect(shown()).toBe("Lipowa 5");
    expect(tradePrefsStore.get()).toEqual(DEFAULT_TRADE_PREFS);
  });

  it("branża bez budowy: ekran nie pokazuje cudzej, a wpis nie zostaje przypięty do poprzedniej", () => {
    site("a", "Lipowa 5", "hydraulik", 14);
    setSite("Lipowa 5");
    switchTrade("elektryk");
    expect(shown()).toBeUndefined();
    expect(getStudy().site).toBe("");
    undoLast();
    expect(getStudy().site).toBe("Lipowa 5");
  });

  it("budowa z ekranu zostaje, gdy już jest z tej branży, choć inna jest nowsza", () => {
    site("a", "Lipowa 5", "elektryk", 10);
    site("b", "Klonowa 3", "elektryk", 14);
    tradePrefsStore.set(BOTH);
    setSite("Lipowa 5");
    tradePrefsStore.set(BOTH);
    expect(applyTrades({ ...BOTH, def: "elektryk" }).site?.name).toBe("Lipowa 5");
  });

  it("archiwalna budowa nie jest celem przełączenia", () => {
    site("a", "Lipowa 5", "hydraulik", 14);
    saveSiteCard("b", { name: "Klonowa 3", address: "", investor: "", trade: "elektryk" });
    setSiteArchived("b", true);
    expect(applyTrades(withTrade(tradePrefsStore.get(), "elektryk")).site).toBeNull();
  });
});
