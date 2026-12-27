import { describe, expect, it } from "vitest";
import { EMPTY_SHIFT_DATA, type ShiftData } from "@/lib/shifts/model";
import { buildPushSchedulePlan, NATIVE_HORIZON_DAYS, NATIVE_MAX_ITEMS, PUSH_MAX_ITEMS, type PushNote } from "./schedule";
import { planNative } from "@/lib/reminders/nativePlan";
import { fitKeepalive, KEEPALIVE_MAX_BYTES } from "./client";

const NOW = new Date(2026, 9, 14, 12, 0).getTime();
const HOUR = 3600_000;
const DAY = 24 * HOUR;

const note = (i: number) =>
  ({ id: `n${i}`, title: `T${i}`, content: "", reminder: NOW + (i + 1) * HOUR, reminderRepeat: "none", locked: false }) as never;

describe("limit harmonogramu push (S1 audytu 2: obcinanie po czasie)", () => {
  it("bez przekroczenia limitu nic nie odpada", () => {
    const plan = buildPushSchedulePlan({ now: NOW, notes: [note(0), note(1)] });
    expect(plan).toEqual({ items: expect.any(Array), total: 2, dropped: 0, droppedBy: {}, horizonEnd: null });
    expect(plan.items).toHaveLength(2);
  });

  it("nad limitem odpada najpóźniejsze przypomnienie, liczby i koniec horyzontu się zgadzają", () => {
    const notes = Array.from({ length: PUSH_MAX_ITEMS + 1 }, (_, i) => note(i));
    const plan = buildPushSchedulePlan({ now: NOW, notes });
    expect(plan.items).toHaveLength(PUSH_MAX_ITEMS);
    expect(plan.total).toBe(PUSH_MAX_ITEMS + 1);
    expect(plan.dropped).toBe(1);
    expect(plan.droppedBy).toEqual({ notatki: 1 });
    expect(plan.items.some((i) => i.title === "T200")).toBe(false);
    expect(plan.horizonEnd).toBe(NOW + PUSH_MAX_ITEMS * HOUR);
  });

  it("bliższy termin wygrywa niezależnie od grupy: jutrzejszy serwis zostaje, odpada najdalsza notatka", () => {
    const notes = Array.from({ length: PUSH_MAX_ITEMS }, (_, i) => note(i));
    const sites = { s: { name: "Lipowa", service: [{ id: "c1", text: "przegląd", at: 0, due: "2026-10-14" }] } } as never;
    const plan = buildPushSchedulePlan({ now: NOW - 3 * HOUR, notes, sites });
    expect(plan.items.some((i) => i.key.startsWith("v:"))).toBe(true);
    expect(plan.droppedBy).toEqual({ notatki: 1 });
  });

  it("10 notatek dziennych z zapowiedzią i zmiana jutro: budzik zmiany zostaje w liście", () => {
    const work = { id: "w", name: "Dzień", short: "D", color: "#000", start: "06:00", end: "14:00", breakMin: 0, kind: "work" as const };
    const shifts: ShiftData = { ...EMPTY_SHIFT_DATA, types: [work], days: { "2026-10-15": { type: "w" } } };
    const notes: PushNote[] = Array.from({ length: 10 }, (_, i) => ({
      id: `d${i}`, title: `Codziennie ${i}`, content: "", reminder: NOW + (i + 1) * 60_000, reminderRepeat: "daily", reminderLead: 15,
    }));
    const plan = buildPushSchedulePlan({ now: NOW, notes, shifts });
    // Zapowiedzi tylko dla 3 najbliższych wystąpień każdej serii.
    for (const n of notes) expect(plan.items.filter((i) => i.key.startsWith(`n:${n.id}:`) && i.key.endsWith(":lead"))).toHaveLength(3);
    expect(plan.items.some((i) => i.key === "a:2026-10-15")).toBe(true);
  });

  it("koniec próby szczelności nigdy nie odpada, nawet daleko za limitem", () => {
    const notes = Array.from({ length: PUSH_MAX_ITEMS + 50 }, (_, i) => note(i));
    const endsAt = NOW + 13 * DAY;
    const plan = buildPushSchedulePlan({ now: NOW, notes, pressure: [{ startedAt: NOW - HOUR, endsAt }] });
    expect(plan.items).toHaveLength(PUSH_MAX_ITEMS);
    expect(plan.items.some((i) => i.key.startsWith("t:"))).toBe(true);
  });
});

describe("strażnik przy obciętej liście (S2 audytu 2)", () => {
  it("obcięcie → strażnik dobę przed końcem listy; bez obcięcia i bez terminów przy końcu horyzontu — brak", () => {
    const notes = Array.from({ length: PUSH_MAX_ITEMS + 10 }, (_, i) => note(i));
    const plan = buildPushSchedulePlan({ now: NOW, notes });
    const cut = planNative(plan.items, [], NOW, { horizonEnd: plan.horizonEnd, dropped: plan.dropped });
    const sentinel = cut.schedule.find((a) => a.key === "sentinel");
    expect(sentinel).toBeDefined();
    expect(sentinel!.at).toBeLessThanOrEqual(plan.horizonEnd! - DAY + HOUR);
    expect(sentinel!.at).toBeGreaterThanOrEqual(plan.horizonEnd! - DAY - HOUR);

    const short = buildPushSchedulePlan({ now: NOW, notes: [note(0)] });
    const none = planNative(short.items, [], NOW, { horizonEnd: short.horizonEnd, dropped: short.dropped });
    expect(none.schedule.some((a) => a.key === "sentinel")).toBe(false);
  });

  it("lista obcięta tuż przed teraz: strażnik nie wcześniej niż za godzinę", () => {
    const plan = planNative([], [], NOW, { horizonEnd: NOW + 2 * HOUR, dropped: 5 });
    const sentinel = plan.schedule.find((a) => a.key === "sentinel");
    expect(sentinel!.at).toBeGreaterThanOrEqual(NOW + HOUR);
  });
});

describe("wysyłka przy chowaniu aplikacji (S3 audytu 2)", () => {
  it("200 pozycji o maksymalnej długości: treść żądania ≤ 60 KB, najbliższe zostają", () => {
    const long = "Łódź żółć ".repeat(12).slice(0, 120);
    const items = Array.from({ length: PUSH_MAX_ITEMS }, (_, i) => ({
      key: `n:x${i}:${NOW + i}`, at: NOW + i * HOUR, title: long, body: long.repeat(2), url: `/notatka/${"x".repeat(30)}${i}`,
    }));
    const subscription = { endpoint: `https://push.example/${"e".repeat(200)}`, keys: { p256dh: "k".repeat(88), auth: "a".repeat(24) } };
    const body = (list: typeof items) => ({ subscription, items: list });
    const sent = fitKeepalive(body, items);
    expect(new TextEncoder().encode(JSON.stringify(body(sent))).length).toBeLessThanOrEqual(KEEPALIVE_MAX_BYTES);
    expect(sent.length).toBeLessThan(items.length);
    expect(sent).toEqual(items.slice(0, sent.length));
    // Mała lista przechodzi bez zmian.
    expect(fitKeepalive(body, items.slice(0, 3))).toHaveLength(3);
  });
});

describe("alarmy telefonu: dłuższy horyzont (A3 planu powiadomień)", () => {
  const daily: PushNote = { id: "d", title: "Leki", content: "", reminder: NOW + 6 * HOUR, reminderRepeat: "daily" };

  it("seria codzienna sięga 60 dni w APK, 14 w Web Push", () => {
    const web = buildPushSchedulePlan({ now: NOW, notes: [daily] });
    const apk = buildPushSchedulePlan({ now: NOW, notes: [daily], horizonDays: NATIVE_HORIZON_DAYS, maxItems: NATIVE_MAX_ITEMS });
    expect(web.items).toHaveLength(14);
    expect(apk.items).toHaveLength(NATIVE_HORIZON_DAYS);
    expect(apk.dropped).toBe(0);
  });

  it("strażnik dobę przed końcem 60 dni, nie po 14", () => {
    const apk = buildPushSchedulePlan({ now: NOW, notes: [daily], horizonDays: NATIVE_HORIZON_DAYS, maxItems: NATIVE_MAX_ITEMS });
    const sentinel = planNative(apk.items, [], NOW, { horizonEnd: apk.horizonEnd, dropped: apk.dropped }).schedule.find((a) => a.key === "sentinel");
    expect(sentinel!.at).toBeGreaterThan(NOW + (NATIVE_HORIZON_DAYS - 2) * DAY);
    expect(sentinel!.body).toContain(`${NATIVE_HORIZON_DAYS} dni`);
  });

  it("limit APK: 400 pozycji, nadmiar odpada od najdalszych", () => {
    const many = Array.from({ length: 10 }, (_, i): PushNote => ({ ...daily, id: `d${i}` }));
    const apk = buildPushSchedulePlan({ now: NOW, notes: many, horizonDays: NATIVE_HORIZON_DAYS, maxItems: NATIVE_MAX_ITEMS });
    expect(apk.items).toHaveLength(NATIVE_MAX_ITEMS);
    expect(apk.dropped).toBe(10 * NATIVE_HORIZON_DAYS - NATIVE_MAX_ITEMS);
  });
});

describe("alarmy telefonu: napis „Odłóż” (C5 planu powiadomień)", () => {
  const items = [
    { key: "n:a:1", at: NOW + HOUR, title: "Jednorazowe", body: "", url: "/", snooze: true },
    { key: "n:b:1", at: NOW + HOUR, title: "Seria", body: "", url: "/" },
  ];

  it("domyślny napis nie zmienia skrótu (alarmy sprzed C5 zostają); inny planuje od nowa tylko alarm z „Odłóż”", () => {
    const base = planNative(items, [], NOW).schedule;
    expect(planNative(items, [], NOW, undefined, "Odłóż 10 min").schedule.map((a) => a.hash)).toEqual(base.map((a) => a.hash));
    const pending = base.map((a) => ({ id: a.id, hash: a.hash }));
    const changed = planNative(items, pending, NOW, undefined, "Odłóż 1 h");
    expect(changed.schedule.map((a) => a.key)).toEqual(["n:a:1"]);
    expect(changed.cancel).toEqual([base.find((a) => a.key === "n:a:1")!.id]);
  });
});

describe("alarmy telefonu: paczki w grupie (C3 planu powiadomień)", () => {
  const at7 = NOW + 19 * HOUR;
  const n = (id: string, at: number, title = id) => ({ key: `n:${id}:${at}`, at, title, body: "", url: "/", snooze: true });

  it("dwa przypomnienia notatek o tej samej chwili: wspólna grupa i podsumowanie; pojedynczy alarm bez grupy", () => {
    const { schedule } = planNative([n("a", at7, "Leki"), n("b", at7, "Hurtownia"), n("c", at7 + HOUR)], [], NOW);
    const summary = schedule.find((a) => a.groupSummary);
    expect(summary).toMatchObject({ key: `g:notatki:${at7}`, at: at7, group: "notki-notatki", channel: "notki-notatki", title: "Przypomnienia notatek: 2", url: "/dzis" });
    expect(summary!.body).toBe("Leki · Hurtownia");
    expect(schedule.filter((a) => a.group === "notki-notatki" && !a.groupSummary).map((a) => a.key)).toEqual([`n:a:${at7}`, `n:b:${at7}`]);
    expect(schedule.find((a) => a.key === `n:c:${at7 + HOUR}`)?.group).toBeUndefined();
    expect(new Set(schedule.map((a) => a.id)).size).toBe(schedule.length);
  });

  it("różne kategorie o tej samej chwili się nie łączą", () => {
    const { schedule } = planNative([n("a", at7), { key: "v:c1:2026-10-15", at: at7, title: "Serwis", body: "", url: "/" }], [], NOW);
    expect(schedule.some((a) => a.group || a.groupSummary)).toBe(false);
  });

  it("zmiana składu paczki planuje ją od nowa, alarm spoza paczki zostaje", () => {
    const first = planNative([n("a", at7), n("b", at7), n("c", at7 + HOUR)], [], NOW).schedule;
    const pending = first.map((a) => ({ id: a.id, hash: a.hash }));
    const next = planNative([n("a", at7), n("c", at7 + HOUR)], pending, NOW);
    expect(next.schedule.map((a) => a.key)).toEqual([`n:a:${at7}`]);
    expect(next.cancel).toHaveLength(3); // stare „a” w grupie, „b” i podsumowanie
  });
});

describe("alarmy telefonu: przyciski z polem tekstowym (A5 planu powiadomień)", () => {
  it("poranne podsumowanie ma „Dopisz do Skrzynki”, notatka jednorazowa — zestaw z „Odłóż do…”", () => {
    const { schedule } = planNative([
      { key: "m:2026-10-15", at: NOW + HOUR, title: "Dziś: zmiana", body: "", url: "/dzis" },
      { key: "n:a:1", at: NOW + HOUR, title: "Leki", body: "", url: "/", snooze: true },
      { key: "a:2026-10-15", at: NOW + HOUR, title: "Zmiana", body: "", url: "/grafik" },
    ], [], NOW);
    expect(Object.fromEntries(schedule.map((a) => [a.key, a.actions]))).toEqual({ "m:2026-10-15": "capture", "n:a:1": "note-snooze", "a:2026-10-15": undefined });
  });
});

describe("alarmy telefonu: pilne jak budzik (A6 planu powiadomień)", () => {
  const items = [
    { key: "a:2026-10-15", at: NOW + HOUR, title: "Zmiana za 60 min", body: "", url: "/grafik", urgent: true },
    { key: "v:c:2026-10-15", at: NOW + HOUR, title: "Serwis", body: "", url: "/" },
  ];

  it("wyłączone — kanał kategorii, skrót jak dotąd; włączone — kanał budzika i nowy skrót tylko dla pilnych", () => {
    const off = planNative(items, [], NOW).schedule;
    const on = planNative(items, [], NOW, undefined, undefined, true).schedule;
    expect(off.find((a) => a.key.startsWith("a:"))?.channel).toBe("notki-grafik");
    expect(on.find((a) => a.key.startsWith("a:"))?.channel).toBe("notki-pilne");
    expect(on.find((a) => a.key.startsWith("v:"))?.channel).toBe("notki-serwis");
    const pending = off.map((a) => ({ id: a.id, hash: a.hash }));
    expect(planNative(items, pending, NOW, undefined, undefined, true).schedule.map((a) => a.key)).toEqual(["a:2026-10-15"]);
  });
});
