import { describe, expect, it } from "vitest";
import {
  addCheckItem, checkLine, checkStatus, cleanCheckItems, cleanRecord, DEFAULT_CHECK_ITEMS, enterSite, keepFrom,
  exitAt, leaveSite, openCheckDay, openPresences, presenceMinutes, recordKey, reopenCheck, runningPresence, siteContextItems, suggestedExit, toggleCheck, unleaveSite, visitsDay, CHECK_ITEMS_MAX,
} from "./entryCheck";
import type { JournalEntry } from "./yStudy";

const entry = (p: Partial<JournalEntry>): JournalEntry => ({
  id: p.id ?? "e1", at: p.at ?? 1, kind: p.kind ?? "note", topic: null, text: p.text ?? "", site: p.site ?? "Lipowa",
  checked: [], images: [], ...p,
}) as JournalEntry;

describe("lista przed wejściem — model", () => {
  it("czyści punkty: puste, duplikaty, punkty z karty i nadmiar odpadają", () => {
    const raw = [
      { id: "a", text: "  Kask  " }, { id: "a", text: "dubel" }, { id: "b", text: "" }, { id: "ctx-braki", text: "x" }, "śmieć",
      ...Array.from({ length: 30 }, (_, i) => ({ id: `k-${i}`, text: `punkt ${i}` })),
    ];
    const out = cleanCheckItems(raw)!;
    expect(out[0]).toEqual({ id: "a", text: "Kask" });
    expect(out).toHaveLength(CHECK_ITEMS_MAX);
    expect(out.some((i) => i.id === "ctx-braki")).toBe(false);
    expect(cleanCheckItems("nie lista")).toBeUndefined();
  });

  it("czyści zapis dnia; zła data albo brak budowy = null", () => {
    expect(cleanRecord({ site: "s1", day: "2026-10-22", done: ["a", "a", 5], at: 7 })).toEqual({ site: "s1", day: "2026-10-22", done: ["a"], at: 7 });
    expect(cleanRecord({ site: "s1", day: "22.10" , done: [] })).toBeNull();
    expect(cleanRecord({ day: "2026-10-22", done: [] })).toBeNull();
  });

  it("odhacza, wchodzi i cofa wejście bez gubienia odhaczeń", () => {
    let r = toggleCheck(undefined, "s1", "2026-10-22", "ochrona");
    r = toggleCheck(r, "s1", "2026-10-22", "rece");
    r = toggleCheck(r, "s1", "2026-10-22", "rece");
    expect(r.done).toEqual(["ochrona"]);
    r = enterSite(r, "s1", "2026-10-22", 1000);
    expect(r.at).toBe(1000);
    expect(toggleCheck(r, "s1", "2026-10-22", "rece").at).toBe(1000);
    expect(reopenCheck(r)).toEqual({ site: "s1", day: "2026-10-22", done: ["ochrona"] });
  });

  it("postęp liczy tylko punkty, które są dziś na liście", () => {
    const items = DEFAULT_CHECK_ITEMS.slice(0, 3);
    const r = { site: "s1", day: "2026-10-22", done: ["ochrona", "usuniety"], at: new Date(2026, 9, 22, 7, 12).getTime() };
    const s = checkStatus(items, r);
    expect(s).toMatchObject({ done: 1, total: 3, entered: true });
    expect(checkLine(s)).toBe("Lista przed wejściem: 1/3, wejście 07:12");
    expect(checkLine(checkStatus(items, undefined))).toBe("Lista przed wejściem: 0/3");
  });

  it("dodaje własny punkt na końcu; pusty tekst nic nie zmienia", () => {
    const items = addCheckItem(DEFAULT_CHECK_ITEMS, "  Klucz do skrzynki ", () => "k-1");
    expect(items.at(-1)).toEqual({ id: "k-1", text: "Klucz do skrzynki" });
    expect(addCheckItem(DEFAULT_CHECK_ITEMS, "   ")).toHaveLength(DEFAULT_CHECK_ITEMS.length);
  });

  it("punkty z karty: dostęp, braki, dostawa na dziś, etap, problemy, serwis", () => {
    const todayEnd = new Date(2026, 9, 22, 23, 59).getTime();
    const items = siteContextItems(
      {
        id: "s1",
        access: "kod do bramy 1234",
        stages: [{ id: "kan-pod", name: "Kanalizacja podposadzkowa", done: 1 }, { id: "woda", name: "Rozprowadzenie wody" }],
        shortages: [
          { id: "a", text: "Klej PCV", qty: "", status: "missing", at: 1 },
          { id: "b", text: "Kolano 16", qty: "10", status: "ordered", at: 2, due: new Date(2026, 9, 22).getTime() },
          { id: "c", text: "Rura 50", qty: "", status: "ordered", at: 3, due: new Date(2026, 9, 25).getTime() },
        ],
        service: [{ id: "v1", text: "Cieknie syfon", at: 1, due: "2026-10-22" }],
      },
      [
        entry({ id: "p1", kind: "problem", text: "Brak spadku na pionie\nszczegóły", siteId: "s1", at: 5 }),
        entry({ id: "p2", kind: "problem", text: "Rozwiązany", siteId: "s1", resolved: 9 }),
        entry({ id: "p3", kind: "problem", text: "Inna budowa", siteId: "s2" }),
      ],
      "2026-10-22",
      todayEnd,
    );
    expect(items.map((i) => i.id)).toEqual(["ctx-dostep", "ctx-braki", "ctx-dostawa", "ctx-etap", "ctx-problemy", "ctx-serwis"]);
    expect(items.find((i) => i.id === "ctx-dostawa")!.text).toContain("Kolano 16");
    expect(items.find((i) => i.id === "ctx-dostawa")!.text).not.toContain("Rura 50");
    expect(items.find((i) => i.id === "ctx-etap")!.text).toBe("Dziś w planie: Rozprowadzenie wody");
    expect(items.find((i) => i.id === "ctx-problemy")!.text).toBe("Otwarty problem: Brak spadku na pionie");
  });

  it("budowa bez zapisanych etapów nie dostaje etapu z listy domyślnej", () => {
    expect(siteContextItems({ id: "s1" }, [], "2026-10-22", 0)).toEqual([]);
  });

  it("granica przechowywania: 120 dni wstecz", () => {
    expect(keepFrom("2026-10-22")).toBe("2026-06-24");
  });
});

describe("„Wychodzę” (1.6 planu Praca 2026-10-24)", () => {
  const t = (h: number, m = 0) => new Date(2026, 9, 22, h, m).getTime();
  const entered = enterSite(undefined, "s1", "2026-10-22", t(7, 12));

  it("wyjście tylko po wejściu i nie przed nim; odhaczanie go nie gubi", () => {
    const left = leaveSite(entered, t(15, 31));
    expect(left.leftAt).toBe(t(15, 31));
    expect(toggleCheck(left, "s1", "2026-10-22", "ochrona").leftAt).toBe(t(15, 31));
    expect(leaveSite({ site: "s1", day: "2026-10-22", done: [] }, t(15)).leftAt).toBeUndefined();
    expect(leaveSite(entered, t(6)).leftAt).toBeUndefined();
  });

  it("cofnięcie wyjścia zostawia wejście, cofnięcie wejścia zdejmuje oba", () => {
    const left = leaveSite(entered, t(15));
    expect(unleaveSite(left)).toEqual(entered);
    expect(reopenCheck(left).at).toBeUndefined();
    expect(reopenCheck(left).leftAt).toBeUndefined();
  });

  it("czyszczenie odrzuca wyjście bez wejścia albo przed nim", () => {
    expect(cleanRecord({ site: "s1", day: "2026-10-22", done: [], leftAt: 5 })?.leftAt).toBeUndefined();
    expect(cleanRecord({ site: "s1", day: "2026-10-22", done: [], at: 10, leftAt: 5 })?.leftAt).toBeUndefined();
    expect(cleanRecord({ site: "s1", day: "2026-10-22", done: [], at: 5, leftAt: 10 })?.leftAt).toBe(10);
  });

  it("otwarte wejścia i podpowiedź wyjścia: druga budowa kończy pierwszą, ostatnia kończy się teraz (1.8)", () => {
    const other = enterSite(undefined, "s2", "2026-10-22", t(11));
    const records = new Map([other, entered, leaveSite(enterSite(undefined, "s3", "2026-10-22", t(6)), t(7))].map((r) => [recordKey(r.site, r.day), r]));
    const open = openPresences(records, t(16));
    expect(open.map((r) => r.site)).toEqual(["s1", "s2"]);
    expect(suggestedExit(open[0], records, t(16))).toBe(t(11));
    expect(suggestedExit(open[1], records, t(16))).toBe(t(16));
    // Wejście sprzed kilku dni nie jest „dzisiejsze”.
    expect(openPresences(records, t(16) + 3 * 86_400_000)).toEqual([]);
  });

  it("po północy podsumowanie jest z wczoraj, póki dziś nie ma nowego wejścia; po 5:00 z dziś", () => {
    const y = enterSite(undefined, "s1", "2026-10-22", t(20));
    expect(visitsDay([leaveSite(y, t(24, 30))], t(24, 35))).toBe("2026-10-22");
    expect(visitsDay([y, enterSite(undefined, "s2", "2026-10-23", t(24, 10))], t(24, 35))).toBe("2026-10-23");
    expect(visitsDay([y], t(30))).toBe("2026-10-23");
    expect(visitsDay([], t(24, 35))).toBe("2026-10-23");
  });

  it("godzina wyjścia z pola: przed wejściem i w przyszłości odpada, po północy wczorajsza jest wczoraj (1.8)", () => {
    expect(exitAt(entered, "15:30", t(16))).toBe(t(15, 30));
    expect(exitAt(entered, "06:00", t(16))).toBeNull();
    expect(exitAt(entered, "18:00", t(16))).toBeNull();
    expect(exitAt(entered, "", t(16))).toBeNull();
    const night = enterSite(undefined, "s1", "2026-10-22", t(20));
    expect(exitAt(night, "23:30", t(25, 10))).toBe(t(23, 30));
    expect(exitAt(night, "01:00", t(25, 10))).toBe(t(25));
    // Wejście i wyjście w tej samej minucie: nigdy przed wejściem.
    expect(exitAt({ ...entered, at: t(7, 12) + 40_000 }, "07:12", t(7, 13))).toBe(t(7, 12) + 40_000);
  });

  it("czas obecności zaokrąglony do 5 min, linia raportu z wyjściem", () => {
    expect(presenceMinutes(leaveSite(entered, t(15, 31)))).toBe(8 * 60 + 20);
    expect(presenceMinutes(entered)).toBeNull();
    expect(checkLine(checkStatus([], leaveSite(entered, t(15, 30))))).toBe("Lista przed wejściem: 0/0, wejście 07:12, wyjście 15:30");
  });
});

describe("openCheckDay (audyt B16)", () => {
  const at = (day: number, h: number) => new Date(2026, 11, day, h, 30).getTime();
  const yesterday = { site: "s", day: "2026-12-05", done: [], at: at(5, 16) };
  const map = (...list: { site: string; day: string; done: string[]; at?: number; leftAt?: number }[]) => new Map(list.map((r) => [recordKey(r.site, r.day), r]));
  it("po północy trwa wczorajsze wejście bez wyjścia; od 5:00 i po wyjściu liczy się dziś", () => {
    expect(openCheckDay(map(yesterday), "s", at(6, 1))).toBe("2026-12-05");
    expect(openCheckDay(map(yesterday), "s", at(6, 5))).toBe("2026-12-06");
    expect(openCheckDay(map({ ...yesterday, leftAt: at(5, 22) }), "s", at(6, 1))).toBe("2026-12-06");
    expect(openCheckDay(map(yesterday, { site: "s", day: "2026-12-06", done: [], at: at(6, 0) }), "s", at(6, 1))).toBe("2026-12-06");
    expect(openCheckDay(map(yesterday), "inna", at(6, 1))).toBe("2026-12-06");
  });
});

describe("runningPresence (Q2)", () => {
  const at = new Date(2026, 11, 6, 7, 0).getTime();
  const rec = { site: "s", day: "2026-12-06", done: [], at };
  it("po „Wchodzę” liczy godziny i minuty w dół", () => {
    expect(runningPresence(rec, at + (2 * 60 + 15) * 60_000 + 59_000)).toBe("2:15");
    expect(runningPresence(rec, at + 5 * 60_000)).toBe("0:05");
  });
  it("bez wejścia, po „Wychodzę” albo po dobie — null", () => {
    expect(runningPresence(undefined, at)).toBeNull();
    expect(runningPresence({ site: "s", day: "2026-12-06", done: [] }, at)).toBeNull();
    expect(runningPresence({ ...rec, leftAt: at + 60_000 }, at + 120_000)).toBeNull();
    expect(runningPresence(rec, at + 25 * 3_600_000)).toBeNull();
  });
});
