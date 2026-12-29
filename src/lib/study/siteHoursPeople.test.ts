import * as Y from "yjs";
import { beforeEach, describe, expect, it } from "vitest";
import { EMPTY_SHIFT_DATA } from "@/lib/shifts/model";
import { setAuthor } from "./companyPrefs";
import { buildJournalReport, dayKeyOf, workLine, workMinutesOf } from "./report";
import { cleanSiteHours, dayHours, hoursId } from "./siteHours";
import { buildSiteTimesheetCsv } from "./siteTimesheet";
import { getStudy, saveSiteCard, setDayHours } from "./store";
import type { JournalEntry } from "./yStudy";
import { createYStudy } from "./yStudy";

const DAY = "2026-10-05";
const marek = { id: hoursId(DAY, "Marek"), minutes: 480, by: "Marek" };
const jan = { id: hoursId(DAY, "Jan"), minutes: 300, by: "Jan" };
const work = { id: "d", name: "Dzień", short: "D", color: "#000", start: "06:00", end: "14:00", breakMin: 0, kind: "work" as const };
const shifts = { ...EMPTY_SHIFT_DATA, types: [work], days: { [DAY]: { type: "d" } }, hourlyRate: 50 };
const entry = (siteId: string) => ({ id: `e-${siteId}`, at: new Date(2026, 9, 5, 12).getTime(), kind: "ok", topic: null, text: "x", site: siteId, siteId, checked: [], images: [] }) as unknown as JournalEntry;

describe("godziny osobno dla każdej osoby", () => {
  beforeEach(() => { localStorage.clear(); setAuthor(""); });

  it("wielkość liter w imieniu to ta sama osoba; imię niezgodne z id odpada", () => {
    expect(hoursId(DAY, "MAREK")).toBe(hoursId(DAY, "marek"));
    expect(cleanSiteHours([{ id: DAY, minutes: 60 }, marek])).toEqual([{ id: DAY, minutes: 60 }, marek]);
    expect(cleanSiteHours([{ ...marek, by: "Jan" }, { id: DAY, minutes: 60, by: "Jan" }])).toEqual([]);
  });

  it("dwa telefony wpisują godziny tego samego dnia bez łączności: po scaleniu są oba wpisy", () => {
    const a = new Y.Doc(); const b = new Y.Doc();
    createYStudy(a).setSiteList("s", "hours", [marek], []);
    createYStudy(b).setSiteList("s", "hours", [jan], []);
    Y.applyUpdate(a, Y.encodeStateAsUpdate(b)); Y.applyUpdate(b, Y.encodeStateAsUpdate(a));
    const keys = (d: Y.Doc) => [...d.getMap("studySiteItems").entries()].filter(([k]) => k.includes("hours\u0001")).sort();
    expect(keys(a)).toHaveLength(2);
    expect(keys(a)).toEqual(keys(b));
  });

  it("zapis zmienia tylko moje godziny, a „To moje” przejmuje wpis bez imienia", () => {
    const id = "os-1";
    saveSiteCard(id, { name: "Osobowa", address: "", investor: "" });
    const hours = () => getStudy().sites[id]?.hours;
    setDayHours(DAY, { [id]: 60 });
    setAuthor("Marek"); setDayHours(DAY, { [id]: 480 });
    setAuthor("Jan"); setDayHours(DAY, { [id]: 300 });
    expect(hours()).toEqual([{ id: DAY, minutes: 60 }, jan, marek]);
    setDayHours(DAY, { [id]: 0 });
    expect(hours()).toEqual([{ id: DAY, minutes: 60 }, marek]);
    setDayHours(DAY, { [id]: 60 }, { [id]: [DAY] });
    expect(hours()).toEqual([{ ...jan, minutes: 60 }, marek]);
  });

  it("suma budowy to suma osób; budowa bez godzin przy dwóch osobach jest nierozdzielona, nie zero", () => {
    const cards = { a: { name: "A", hours: [marek, jan] } };
    const day = dayHours([entry("a"), entry("b")], cards, 480, DAY, dayKeyOf);
    expect(day.sites.map((s) => s.minutes)).toEqual([780, null]);
    expect(day.persons).toBe(2);
    const one = dayHours([entry("a"), entry("b")], { a: { name: "A", hours: [jan] } }, 480, DAY, dayKeyOf);
    expect(one.sites.map((s) => s.minutes)).toEqual([300, 180]);
  });

  it("raport budowy podaje, kto ile pracował, a raport wszystkich budów ma tę samą sumę", () => {
    const sites = { a: { name: "A", hours: [jan, marek] } };
    const base = { from: DAY, to: DAY, shifts, sites: sites as never, today: DAY };
    const one = buildJournalReport([entry("a")], { ...base, siteId: "a" });
    expect(workLine(one.days[0].work!).replace(/\u00a0/g, " ")).toBe("Godziny na budowie · 13 h (Jan: 5 h, Marek: 8 h)");
    const all = buildJournalReport([entry("a")], { ...base, siteId: null });
    expect(workMinutesOf(all.days[0].work!)).toBe(780);
  });

  it("CSV: przy kilku osobach osobny wiersz na osobę, przy jednej układ bez zmian", () => {
    const csv = (hours: unknown[]) => buildSiteTimesheetCsv({ shifts, sites: { a: { name: "A", hours: hours as never } }, journal: [], year: 2026, month: 9 });
    expect(csv([jan, marek])).toContain(`${DAY};A;5,00;250,00;Jan\r\n${DAY};A;8,00;400,00;Marek`);
    expect(csv([marek, jan])).toContain("Razem;13,00;650,00");
    expect(csv([marek])).not.toContain("Osoba");
  });
});
