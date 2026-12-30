import { describe, expect, it } from "vitest";
import { EMPTY_SHIFT_DATA, type ShiftData } from "@/lib/shifts/model";
import type { JournalEntry } from "@/lib/study/yStudy";
import { buildPushSchedule, cleanQuietHours, moveOutOfQuiet, outsideQuietHours, PUSH_HORIZON_DAYS, PUSH_TITLE_MAX, type PushNote } from "./schedule";

const at = (day: number, h: number, m = 0) => new Date(2026, 9, day, h, m).getTime();
const note = (over: Partial<PushNote> = {}): PushNote => ({ id: "n1", title: "Zadzwonić do hurtowni", content: "", reminder: null, ...over });
const entry = (over: Partial<JournalEntry> = {}): JournalEntry =>
  ({ id: "e1", at: at(14, 9), kind: "ok", topic: null, text: "Montaż", site: "Lipowa 5", checked: [], images: [], ...over });

// 2026-10-14 to środa, 16 — piątek.
const WED_NOON = at(14, 12);

describe("buildPushSchedule — notatki", () => {
  it("jednorazowe przypomnienie w przyszłości, przeszłe pomija", () => {
    const items = buildPushSchedule({ now: WED_NOON, notes: [note({ reminder: at(14, 15) }), note({ id: "n2", reminder: at(14, 11) })] });
    expect(items).toEqual([{ key: `n:n1:${at(14, 15)}`, at: at(14, 15), title: "Zadzwonić do hurtowni", body: "Przypomnienie z notki", url: "/notatka/n1", snooze: true }]);
  });

  it("seria: kolejne terminy w horyzoncie", () => {
    const items = buildPushSchedule({ now: WED_NOON, notes: [note({ reminder: at(14, 15), reminderRepeat: "daily" })] });
    expect(items).toHaveLength(PUSH_HORIZON_DAYS);
    expect(items[1].at).toBe(at(15, 15));
  });

  it("notatka prywatna bez tytułu i treści, bez tytułu — pierwsza linia treści", () => {
    const [locked, untitled] = buildPushSchedule({ now: WED_NOON, notes: [
      note({ reminder: at(14, 13), locked: true }),
      note({ id: "n2", title: " ", content: "\n  Kupić złączki\nreszta", reminder: at(14, 14) }),
    ] });
    expect(locked.title).toBe("Przypomnienie z notatki prywatnej");
    expect(locked.body).not.toContain("hurtowni");
    expect(untitled.title).toBe("Kupić złączki");
  });
});

describe("buildPushSchedule — Grafik i raporty", () => {
  const shifts: ShiftData = { ...EMPTY_SHIFT_DATA, days: { "2026-10-15": { type: "b" } } };

  it("wieczorem przed dniem ze zmianą", () => {
    // Alarm przed zmianą (G4.1) też jest w grafiku, więc porównujemy tylko przypomnienia wieczorne.
    const evening = (items: { key: string }[]) => items.filter((i) => i.key.startsWith("e:"));
    const items = buildPushSchedule({ now: WED_NOON, notes: [], shifts, eveningTime: "20:00" });
    expect(evening(items).map((i) => i.key)).toEqual(["e:2026-10-15"]);
    expect(items.find((i) => i.key.startsWith("e:"))?.at).toBe(at(14, 20));
    expect(evening(buildPushSchedule({ now: WED_NOON, notes: [], shifts, eveningTime: "20:00", eveningNudged: "2026-10-15" }))).toEqual([]);
    expect(evening(buildPushSchedule({ now: WED_NOON, notes: [], shifts, eveningTime: null }))).toEqual([]);
  });

  it("raport dnia tylko z dzisiejszymi wpisami i raz dziennie", () => {
    const items = buildPushSchedule({ now: WED_NOON, notes: [], journal: [entry()] });
    expect(items.map((i) => i.key)).toEqual(["rd:2026-10-14", "rw:2026-10-12"]);
    expect(items[0]).toMatchObject({ at: at(14, 17), title: "Raport dnia gotowy", url: "/praca?raport=koniec" });
    expect(buildPushSchedule({ now: WED_NOON, notes: [], journal: [entry()], reportNudged: "2026-10-14", weekReportNudged: "2026-10-12" })).toEqual([]);
  });

  it("w piątek raport tygodnia zamiast dnia", () => {
    const items = buildPushSchedule({ now: at(16, 10), notes: [], journal: [entry({ at: at(16, 8) }), entry({ id: "e2", at: at(14, 8), site: "Polna 2" })] });
    expect(items.map((i) => i.key)).toEqual(["rw:2026-10-12"]);
    expect(items[0].url).toBe("/praca?raport=tydzien-wszystkie");
  });
});

describe("buildPushSchedule — Praca", () => {
  it("problem otwarty od 3 dni, rozwiązany nie", () => {
    const items = buildPushSchedule({ now: WED_NOON, notes: [], journal: [
      entry({ id: "p1", kind: "problem", at: at(13, 10), text: "Przeciek na zaworze" }),
      entry({ id: "p2", kind: "problem", at: at(13, 11), resolved: at(13, 12) }),
    ] });
    const p = items.filter((i) => i.key.startsWith("p:"));
    expect(p).toEqual([expect.objectContaining({ key: "p:p1", at: at(16, 10), body: "Lipowa 5: Przeciek na zaworze" })]);
  });

  it("materiał zamówiony ponad 3 dni — bez archiwalnych budów", () => {
    const shortage = { id: "s1", text: "Kolano 16", qty: "4", status: "ordered" as const, at: at(13, 9), changed: at(13, 23) };
    const items = buildPushSchedule({ now: WED_NOON, notes: [], sites: {
      a: { id: "a", name: "Lipowa 5", shortages: [shortage] },
      b: { id: "b", name: "Stara", archived: 1, shortages: [{ ...shortage, id: "s2" }] },
    } });
    // Próg wypada o 23:00 — przesunięty na 7:00 następnego dnia.
    expect(items).toEqual([expect.objectContaining({ key: `o:s1:${at(13, 23)}`, at: at(17, 7), body: expect.stringContaining("Kolano 16 (4)") })]);
  });
});

describe("outsideQuietHours", () => {
  it("noc przesuwa na 7:00, dzień zostaje", () => {
    expect(outsideQuietHours(at(14, 12))).toBe(at(14, 12));
    expect(outsideQuietHours(at(14, 3))).toBe(at(14, 7));
    expect(outsideQuietHours(at(14, 22))).toBe(at(15, 7));
  });
});

describe("godziny ciszy (C1 planu powiadomień)", () => {
  const night = { from: "22:00", to: "06:30" };

  it("okno przez północ: wieczór na rano następnego dnia, noc na rano tego dnia, dzień bez zmian", () => {
    expect(moveOutOfQuiet(at(14, 23, 15), night)).toBe(at(15, 6, 30));
    expect(moveOutOfQuiet(at(15, 2), night)).toBe(at(15, 6, 30));
    expect(moveOutOfQuiet(at(15, 6, 30), night)).toBe(at(15, 6, 30));
    expect(moveOutOfQuiet(at(14, 21, 59), night)).toBe(at(14, 21, 59));
  });

  it("okno w ciągu dnia (13:00–15:00)", () => {
    const q = { from: "13:00", to: "15:00" };
    expect(moveOutOfQuiet(at(14, 14), q)).toBe(at(14, 15));
    expect(moveOutOfQuiet(at(14, 12), q)).toBe(at(14, 12));
  });

  it("niepoprawne ustawienie jest odrzucane", () => {
    expect(cleanQuietHours({ from: "22:00", to: "07:00" })).toEqual({ from: "22:00", to: "07:00" });
    expect(cleanQuietHours({ from: "22:00", to: "22:00" })).toBeUndefined();
    expect(cleanQuietHours({ from: "25:00", to: "07:00" })).toBeUndefined();
    expect(cleanQuietHours("22-7")).toBeUndefined();
  });

  it("harmonogram przesuwa przypomnienie notatki, klucz zostaje", () => {
    const [item] = buildPushSchedule({ now: WED_NOON, notes: [note({ reminder: at(14, 23) })], quiet: night });
    expect(item.at).toBe(at(15, 6, 30));
    expect(item.key).toBe(`n:n1:${at(14, 23)}`);
  });

  it("termin, który minął w trakcie ciszy, nadal czeka na jej koniec, a po niej znika (przegląd 29.12, T4)", () => {
    const notes = [note({ reminder: at(14, 23) })];
    expect(buildPushSchedule({ now: at(15, 1), notes, quiet: night }).map((i) => [i.key, i.at])).toEqual([[`n:n1:${at(14, 23)}`, at(15, 6, 30)]]);
    expect(buildPushSchedule({ now: at(15, 7), notes, quiet: night })).toEqual([]);
    expect(buildPushSchedule({ now: at(15, 1), notes })).toEqual([]);
  });

  it("koniec próby szczelności przychodzi o czasie mimo ciszy", () => {
    const items = buildPushSchedule({ now: WED_NOON, notes: [], pressure: [{ startedAt: at(14, 22), endsAt: at(14, 23) }], quiet: night });
    expect(items.find((i) => i.key.startsWith("t:"))?.at).toBe(at(14, 23));
  });
});

describe("push: dostawa dziś (2.2)", () => {
  const at = (d: number, h: number) => new Date(2026, 9, d, h).getTime();

  it("rano w dniu dostawy, zanim zamówienie się spóźni", () => {
    const sites = { s: { id: "s", name: "Lipowa", shortages: [{ id: "a", text: "Kolano 16", qty: "3", status: "ordered", at: at(10, 8), changed: at(10, 8), due: at(15, 12) }] } };
    const items = buildPushSchedule({ now: at(14, 20), notes: [], sites } as never);
    expect(items).toContainEqual({ key: `d:a:${at(15, 12)}`, at: at(15, 7), title: "Dostawa dziś: Lipowa", body: "Kolano 16 (3)", url: "/praca?budowa=s" });
  });
});

describe("push: dziś zmiana bez wpisu albo podziału godzin (2.3)", () => {
  const work = { id: "w", name: "Dzień", short: "D", color: "#000", start: "06:00", end: "14:00", breakMin: 0, kind: "work" as const };
  const absence = { id: "u", name: "Urlop", short: "U", color: "#000", start: "00:00", end: "00:00", breakMin: 0, kind: "absence" as const };
  const shifts: ShiftData = { ...EMPTY_SHIFT_DATA, types: [work, absence], days: { "2026-10-14": { type: "w" } } };
  const hoursSite = { s: { id: "s", name: "Lipowa", hours: [{ id: "2026-10-14", minutes: 480 }] } };

  it("zmiana dziś, brak wpisu: wieczorem przypomnienie o dzienniku", () => {
    const items = buildPushSchedule({ now: WED_NOON, notes: [], shifts, eveningTime: "20:00" });
    expect(items).toContainEqual({ key: "z:2026-10-14", at: at(14, 20), title: "Dziś zmiana: brak wpisu w dzienniku", body: expect.any(String), url: "/praca" });
  });

  it("wpis jest, ale bez podziału godzin: inny tytuł", () => {
    const items = buildPushSchedule({ now: WED_NOON, notes: [], shifts, eveningTime: "20:00", journal: [entry({ at: WED_NOON })] });
    expect(items.find((i) => i.key === "z:2026-10-14")?.title).toBe("Dziś zmiana: podziel godziny między budowy");
  });

  it("wpis i godziny są — nic; urlop i brak zmiany — nic", () => {
    const withAll = buildPushSchedule({ now: WED_NOON, notes: [], shifts, eveningTime: "20:00", journal: [entry({ at: WED_NOON })], sites: hoursSite });
    expect(withAll.some((i) => i.key.startsWith("z:"))).toBe(false);
    const onLeave = buildPushSchedule({ now: WED_NOON, notes: [], shifts: { ...shifts, days: { "2026-10-14": { type: "u" } } }, eveningTime: "20:00" });
    expect(onLeave.some((i) => i.key.startsWith("z:"))).toBe(false);
  });
});

describe("buildPushSchedule — alarm przed zmianą (G4.1)", () => {
  // Budowa to 7–17 (domyślny rodzaj „b”); środa 14 o 12:00, więc zmiana w czwartek 15 jest w przyszłości.
  const shifts: ShiftData = { ...EMPTY_SHIFT_DATA, days: { "2026-10-15": { type: "b" } } };
  const alarms = <T extends { key: string }>(items: T[]): T[] => items.filter((i) => i.key.startsWith("a:"));

  it("domyślnie godzina przed początkiem zmiany", () => {
    const items = alarms(buildPushSchedule({ now: WED_NOON, notes: [], shifts }));
    expect(items).toEqual([{ key: "a:2026-10-15", at: at(15, 6), title: "Zmiana za 60 min: Budowa", body: "07:00–17:00", url: "/grafik", urgent: true }]);
  });

  it("ustawienie per grafik: 30 minut", () => {
    const items = alarms(buildPushSchedule({ now: WED_NOON, notes: [], shifts: { ...shifts, alarmBeforeMin: 30 } }));
    expect(items[0].at).toBe(at(15, 6, 30));
  });

  it("0 wyłącza alarm", () => {
    expect(alarms(buildPushSchedule({ now: WED_NOON, notes: [], shifts: { ...shifts, alarmBeforeMin: 0 } }))).toEqual([]);
  });

  it("wyłączona kategoria „Grafik” nie wysyła alarmu", () => {
    expect(alarms(buildPushSchedule({ now: WED_NOON, notes: [], shifts, off: ["grafik"] }))).toEqual([]);
  });
});

describe("buildPushSchedule — koniec zmiany (G4.1)", () => {
  // Jak w alarmie: budowa 7–17, środa 14 o 12:00, zmiana w czwartek 15.
  const shifts: ShiftData = { ...EMPTY_SHIFT_DATA, days: { "2026-10-15": { type: "b" } } };
  const ends = <T extends { key: string }>(items: T[]): T[] => items.filter((i) => i.key.startsWith("s:"));

  it("push o planowanym końcu zmiany z kluczem dnia", () => {
    expect(ends(buildPushSchedule({ now: WED_NOON, notes: [], shifts }))).toEqual([
      { key: "s:2026-10-15", at: at(15, 17), title: "Koniec zmiany: Budowa", body: "Stuknij „Koniec zmiany”, żeby zapisać godzinę końca.", url: "/grafik" },
    ]);
  });

  it("dzień z już zapisanym odchyleniem od planu nie dostaje przypomnienia", () => {
    const done = { ...shifts, days: { "2026-10-15": { type: "b", extraMin: 30 } } };
    expect(ends(buildPushSchedule({ now: WED_NOON, notes: [], shifts: done }))).toEqual([]);
  });

  it("wyłączona kategoria „Grafik” wyłącza też koniec zmiany", () => {
    expect(ends(buildPushSchedule({ now: WED_NOON, notes: [], shifts, off: ["grafik"] }))).toEqual([]);
  });

  it("długa nazwa zmiany: tytuł przycięty do limitu serwera z wielokropkiem (S4 audytu 2)", () => {
    const long = { ...shifts, types: shifts.types.map((t) => (t.id === "b" ? { ...t, name: "Budowa ".repeat(30).trim() } : t)) };
    const [item] = ends(buildPushSchedule({ now: WED_NOON, notes: [], shifts: long }));
    expect(item.title).toHaveLength(PUSH_TITLE_MAX);
    expect(item.title.startsWith("Koniec zmiany: Budowa")).toBe(true);
    expect(item.title.endsWith("…")).toBe(true);
  });
});

describe("buildPushSchedule — koniec próby szczelności (B3.1)", () => {
  const now = new Date(2026, 10, 11, 14, 0).getTime(); // środa po południu
  const endsAt = now + 20 * 60_000;

  it("planuje powiadomienie na koniec trwającej próby — o tej godzinie, bez przesuwania na rano", () => {
    const items = buildPushSchedule({ now, notes: [], pressure: [{ startedAt: now - 10 * 60_000, endsAt }] });
    expect(items).toEqual([expect.objectContaining({ key: `t:${now - 10 * 60_000}`, at: endsAt, title: "Próba szczelności: czas minął", url: "/praca" })]);
  });

  it("dwie próby naraz: każda ma swoje powiadomienie", () => {
    const items = buildPushSchedule({ now, notes: [], pressure: [{ startedAt: now, endsAt }, { startedAt: now + 1, endsAt: endsAt + 30 * 60_000 }] });
    expect(items.map((i) => [i.key, i.at])).toEqual([[`t:${now}`, endsAt], [`t:${now + 1}`, endsAt + 30 * 60_000]]);
  });

  it("nie planuje, gdy próba już się skończyła, nie trwa albo kategoria jest wyłączona", () => {
    expect(buildPushSchedule({ now, notes: [], pressure: [{ startedAt: now - 50 * 60_000, endsAt: now - 1000 }] })).toEqual([]);
    expect(buildPushSchedule({ now, notes: [], pressure: [] })).toEqual([]);
    expect(buildPushSchedule({ now, notes: [], pressure: [{ startedAt: now, endsAt }], off: ["proby"] })).toEqual([]);
  });

  it("w nocy też: koniec próby to umówiony moment, nie przypomnienie", () => {
    const night = new Date(2026, 10, 11, 23, 30).getTime();
    const items = buildPushSchedule({ now: night, notes: [], pressure: [{ startedAt: night, endsAt: night + 30 * 60_000 }] });
    expect(items[0].at).toBe(night + 30 * 60_000);
  });
});

describe("buildPushSchedule — koniec przerwy w treningu (C2.6)", () => {
  const now = new Date(2026, 10, 27, 18, 0).getTime();

  it("planuje koniec trwającej przerwy, także w nocy; wyłączona kategoria albo skończona przerwa — nic", () => {
    const items = buildPushSchedule({ now, notes: [], rest: { startedAt: now - 30_000, until: now + 60_000 } });
    expect(items).toEqual([expect.objectContaining({ key: `c:${now - 30_000}`, at: now + 60_000, title: "Koniec przerwy", url: "/cwiczenia" })]);
    const night = new Date(2026, 10, 27, 23, 50).getTime();
    expect(buildPushSchedule({ now: night, notes: [], rest: { startedAt: night, until: night + 90_000 } })[0].at).toBe(night + 90_000);
    expect(buildPushSchedule({ now, notes: [], rest: { startedAt: now, until: now + 60_000 }, off: ["przerwa"] })).toEqual([]);
    expect(buildPushSchedule({ now, notes: [], rest: { startedAt: now - 90_000, until: now - 1 } })).toEqual([]);
  });
});


describe("poranne podsumowanie (C2 planu powiadomień)", () => {
  const work = { id: "w", name: "Dzień", short: "D", color: "#000", start: "06:00", end: "14:00", breakMin: 0, kind: "work" as const };
  const shifts: ShiftData = { ...EMPTY_SHIFT_DATA, types: [work], days: { "2026-10-15": { type: "w" } } };
  const morningOf = (items: ReturnType<typeof buildPushSchedule>) => items.filter((i) => i.key.startsWith("m:"));

  it("zmiana i przypomnienia dnia w jednym powiadomieniu; dzień bez niczego — bez podsumowania", () => {
    const items = buildPushSchedule({ now: WED_NOON, notes: [note({ reminder: at(15, 9, 30) }), note({ id: "n2", title: "Odebrać kable", reminder: at(15, 16) })], shifts, morning: "07:00" });
    expect(morningOf(items)).toEqual([{
      key: "m:2026-10-15", at: at(15, 7), title: "Dziś: zmiana 06:00–14:00, 2 przypomnienia",
      body: "9:30 Zadzwonić do hurtowni · 16:00 Odebrać kable", url: "/dzis",
    }]);
    // Przypomnienia notatek zostają o swojej godzinie.
    expect(items.filter((i) => i.key.startsWith("n:"))).toHaveLength(2);
  });

  it("serwis i dostawa dziś wchodzą do podsumowania zamiast osobno", () => {
    const sites = { s: { id: "s", name: "Lipowa", service: [{ id: "c1", text: "Przegląd pieca", due: "2026-10-16", at: 0 }], shortages: [{ id: "a", text: "Kolano 16", status: "ordered" as const, at: at(13, 8), changed: at(13, 8), due: at(16, 12) }] } };
    const items = buildPushSchedule({ now: WED_NOON, notes: [], sites: sites as never, morning: "06:45" });
    const m = morningOf(items);
    expect(m).toEqual([expect.objectContaining({ key: "m:2026-10-16", at: at(16, 6, 45), title: "Dziś: serwis, dostawa" })]);
    expect(m[0].body).toContain("Serwis dziś: Lipowa — Przegląd pieca");
    expect(items.some((i) => /^v:c1:2026-10-16$/.test(i.key) || i.key.startsWith("d:"))).toBe(false);
    // Serwis zaległy (następnego dnia) zostaje osobno.
    expect(items.some((i) => i.key === "v:c1:2026-10-16+1")).toBe(true);
  });

  it("bez szczegółów: same liczby, bez tytułów i nazw budów (2.8)", () => {
    const sites = { s: { id: "s", name: "Lipowa", service: [{ id: "c1", text: "Przegląd pieca", due: "2026-10-15", at: 0 }] } };
    const items = buildPushSchedule({ now: WED_NOON, notes: [note({ reminder: at(15, 9, 30) })], sites: sites as never, shifts, morning: "07:00", morningPlain: true });
    expect(morningOf(items)).toEqual([expect.objectContaining({ title: "Dziś: zmiana 06:00–14:00, 1 przypomnienie, serwis", body: "Plan dnia w zakładce Dziś." })]);
  });

  it("godzina w ciszy przesuwa podsumowanie na koniec ciszy; wyłączone — brak", () => {
    const items = buildPushSchedule({ now: WED_NOON, notes: [], shifts, morning: "06:00", quiet: { from: "22:00", to: "06:30" } });
    expect(morningOf(items).map((i) => i.at)).toEqual([at(15, 6, 30)]);
    expect(morningOf(buildPushSchedule({ now: WED_NOON, notes: [], shifts }))).toEqual([]);
  });
});

describe("termin zlecenia własnego (KW3)", () => {
  const sites = { s: { id: "s", name: "Kowalski kran" }, old: { id: "old", name: "Stare", archived: 1 } } as never;
  const run = (jobs: [string, { status: string; term?: string }][], off?: string[]) =>
    buildPushSchedule({ now: WED_NOON, notes: [], sites, jobs: new Map(jobs), off }).filter((i) => i.key.startsWith("j:"));

  it("umówione zlecenie przypomina o 18:00 dnia poprzedniego", () => {
    expect(run([["s", { status: "booked", term: "2026-10-16T14:00" }]])).toEqual([
      expect.objectContaining({ key: "j:s:2026-10-16T14:00", at: at(15, 18), title: "Jutro 14:00: Kowalski kran" }),
    ]);
  });

  it("wycena, zlecenie bez terminu, archiwum, nieznana budowa, miniony wieczór i wyłączona kategoria — nic", () => {
    const term = "2026-10-16T14:00";
    expect(run([["s", { status: "quote", term }]])).toEqual([]);
    expect(run([["s", { status: "booked" }]])).toEqual([]);
    expect(run([["old", { status: "booked", term }], ["brak", { status: "booked", term }]])).toEqual([]);
    expect(run([["s", { status: "booked", term: "2026-10-14T16:00" }]])).toEqual([]);
    expect(run([["s", { status: "booked", term }]], ["zlecenia"])).toEqual([]);
  });
});

describe("pilne terminy (A6 planu powiadomień)", () => {
  it("notatka z wysokim priorytetem jest pilna, zapowiedź i zwykła — nie", () => {
    const items = buildPushSchedule({ now: WED_NOON, notes: [
      note({ id: "h", reminder: at(14, 15), priority: "high", reminderLead: 15 }),
      note({ id: "m", reminder: at(14, 16), priority: "medium" }),
    ] });
    expect(items.map((i) => [i.key.split(":").slice(0, 2).join(":") + (i.key.endsWith(":lead") ? ":lead" : ""), i.urgent === true])).toEqual([
      ["n:h:lead", false], ["n:h", true], ["n:m", false],
    ]);
  });
});

it("raport dla szefa nie liczy wpisów zleceń własnych (B6)", () => {
  const journal = [entry({ siteId: "moje" })];
  expect(buildPushSchedule({ now: WED_NOON, notes: [], journal }).length).toBeGreaterThan(0);
  expect(buildPushSchedule({ now: WED_NOON, notes: [], journal, jobs: new Map([["moje", { status: "agreed" }]]) })).toEqual([]);
});
