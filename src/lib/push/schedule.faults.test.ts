import { describe, expect, it } from "vitest";
import { planNative } from "@/lib/reminders/nativePlan";
import type { JournalEntry } from "@/lib/study/journalEntry";
import { buildPushSchedule } from "./schedule";

const at = (day: number, h: number, m = 0) => new Date(2026, 9, day, h, m).getTime();
// Środa 14 października 2026, 5:00 lokalnie — przed porannym przypomnieniem (7:00).
const NOW = at(14, 5);
const fault = (over: Partial<JournalEntry> = {}): JournalEntry =>
  ({ id: "u1", at: at(1, 9), kind: "problem", topic: null, text: "Cieknie zawór\nszczegóły", site: "Lipowa 5", siteId: "s", checked: [], images: [], due: "2026-10-14", ...over });
type Input = Parameters<typeof buildPushSchedule>[0];
const plan = (journal: JournalEntry[], over: Partial<Input> = {}) =>
  buildPushSchedule({ now: NOW, notes: [], journal, sites: { s: { id: "s", name: "Lipowa" } }, ...over });
const dueOnly = <T extends { key: string }>(items: T[]) => items.filter((i) => !i.key.endsWith(":po"));
const problems = (journal: JournalEntry[], over: Partial<Input> = {}) => plan(journal, over).filter((i) => i.key.startsWith("p:"));

describe("termin usterki w harmonogramie push (DQ-1)", () => {
  it("termin dziś: jedno powiadomienie o 7:00, prowadzi do karty budowy", () => {
    expect(dueOnly(problems([fault()]))).toEqual([
      { key: "p:u1:2026-10-14", at: at(14, 7), title: "Termin usterki dziś: Lipowa", body: "Cieknie zawór", url: "/praca?budowa=s" },
    ]);
  });

  it("termin jutro: jutro rano; dziś po 7:00: już nie", () => {
    expect(dueOnly(problems([fault({ due: "2026-10-15" })])).map((i) => i.at)).toEqual([at(15, 7)]);
    expect(dueOnly(problems([fault()], { now: at(14, 7) }))).toEqual([]);
  });

  it("dzień po terminie wciąż otwarta: jeszcze jedno o 7:00, potem cisza; naprawiona nie", () => {
    const late = { key: "p:u1:2026-10-13:po", at: at(14, 7), title: "Usterka po terminie: Lipowa", body: "Cieknie zawór", url: "/praca?budowa=s" };
    expect(problems([fault({ due: "2026-10-13" })])).toEqual([late]);
    expect(problems([fault()]).map((i) => [i.key, i.at])).toEqual([["p:u1:2026-10-14", at(14, 7)], ["p:u1:2026-10-14:po", at(15, 7)]]);
    expect(problems([fault({ due: "2026-10-12" })])).toEqual([]);
    expect(problems([fault({ due: "2026-10-13", resolved: at(13, 9) })])).toEqual([]);
  });

  it("7:00 czasu lokalnego także w dniu zmiany czasu", () => {
    expect(problems([fault({ due: "2026-10-25" })]).map((i) => i.at)).toEqual([at(25, 7), at(26, 7)]);
    expect(problems([fault({ due: "2026-10-24" })]).map((i) => i.at)).toEqual([at(24, 7), at(25, 7)]);
  });

  it("naprawiona, bez terminu i inny rodzaj wpisu: nic; przesunięty termin ma nowy klucz i dzień", () => {
    expect(problems([fault({ resolved: at(13, 9) }), fault({ id: "u2", due: undefined }), fault({ id: "u3", kind: "note" })])).toEqual([]);
    expect(dueOnly(problems([fault({ due: "2026-10-16" })])).map((i) => [i.key, i.at])).toEqual([["p:u1:2026-10-16", at(16, 7)]]);
  });

  it("usterka „do sprawdzenia” jest wciąż otwarta, więc przypomina", () => {
    expect(dueOnly(problems([fault({ faultStage: "check" })]))).toHaveLength(1);
  });

  it("bez budowy i bez opisu: tytuł bez nazwy, adres Pracy", () => {
    expect(problems([fault({ site: "", siteId: undefined, text: "" })])).toEqual([
      expect.objectContaining({ title: "Termin usterki dziś", body: "bez opisu", url: "/praca" }),
      expect.objectContaining({ title: "Usterka po terminie", body: "bez opisu", url: "/praca" }),
    ]);
  });

  it("budowa w archiwum i wyłączona kategoria: nic; branża bez znaczenia", () => {
    expect(problems([fault()], { sites: { s: { id: "s", name: "Lipowa", archived: 1 } } })).toEqual([]);
    expect(problems([fault()], { off: ["problemy"] })).toEqual([]);
    const electric = { s: { id: "s", name: "Lipowa", trade: "elektryka" } };
    expect(problems([fault()], { sites: electric })).toEqual(problems([fault()]));
  });

  it("godziny ciszy przesuwają powiadomienie na swój koniec", () => {
    expect(problems([fault()], { quiet: { from: "22:00", to: "08:30" } }).map((i) => i.at)).toEqual([at(14, 8, 30), at(15, 8, 30)]);
  });
});

describe("termin usterki i „otwarty od 3 dni”", () => {
  it("tego samego dnia zostaje tylko termin, także po jego godzinie", () => {
    const f = fault({ at: at(11, 14) });
    expect(dueOnly(problems([f])).map((i) => i.key)).toEqual(["p:u1:2026-10-14"]);
    expect(dueOnly(problems([f], { now: at(14, 9) }))).toEqual([]);
  });

  it("w różne dni przychodzą oba; „od 3 dni” w dniu po terminie zostaje pominięte", () => {
    expect(dueOnly(problems([fault({ at: at(13, 14) })])).map((i) => [i.key, i.at])).toEqual([["p:u1:2026-10-14", at(14, 7)], ["p:u1", at(16, 14)]]);
    expect(problems([fault({ at: at(12, 14) })]).map((i) => i.key)).toEqual(["p:u1:2026-10-14", "p:u1:2026-10-14:po"]);
  });

  it("cisza przenosi „od 3 dni” na dzień terminu: bez dubla", () => {
    // 3 dni mijają 14.10 o 20:30; cisza od 20:00 przesuwa to na rano 15.10, czyli na dzień terminu.
    const f = fault({ at: at(11, 20, 30), due: "2026-10-15" });
    expect(dueOnly(problems([f]))).toHaveLength(2);
    expect(dueOnly(problems([f], { quiet: { from: "20:00", to: "07:00" } })).map((i) => i.key)).toEqual(["p:u1:2026-10-15"]);
  });

  it("budowa w archiwum nie przypomina ani o terminie, ani „od 3 dni”", () => {
    const sites = { s: { id: "s", name: "Lipowa", archived: 1 } };
    expect(problems([fault({ at: at(11, 14) }), fault({ id: "u2", at: at(11, 14), due: undefined })], { sites })).toEqual([]);
  });
});

describe("kilka usterek jednego dnia", () => {
  const two = [fault(), fault({ id: "u2", text: "Brak uszczelki" })];

  it("osobne powiadomienia, w APK zwinięte we wspólną grupę", () => {
    const items = dueOnly(problems(two));
    expect(items.map((i) => i.key)).toEqual(["p:u1:2026-10-14", "p:u2:2026-10-14"]);
    const summary = planNative(items, [], NOW).schedule.filter((a) => a.groupSummary);
    expect(summary).toEqual([expect.objectContaining({ title: "Problemy w dzienniku: 2", at: at(14, 7) })]);
  });

  it("poranne podsumowanie zbiera je zamiast osobnych powiadomień; „od 3 dni” zostaje osobno", () => {
    const items = plan([...two, fault({ id: "u3", at: at(11, 8), due: undefined })], { morning: "06:45" });
    expect(items.filter((i) => i.key.startsWith("p:")).map((i) => i.key)).toEqual(["p:u3"]);
    expect(items.find((i) => i.key === "m:2026-10-14")).toMatchObject({ at: at(14, 6, 45), title: "Dziś: terminy usterek ×2" });
    expect(items.find((i) => i.key === "m:2026-10-15")).toMatchObject({ title: "Dziś: usterki po terminie ×2" });
    expect(plan([fault()], { morning: "06:45" }).find((i) => i.key.startsWith("m:"))).toMatchObject({ title: "Dziś: termin usterki", body: "Termin usterki dziś: Lipowa — Cieknie zawór" });
  });
});
