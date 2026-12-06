import { SITE_PACKAGE_FORMAT, SITE_PACKAGE_VERSION, type SitePackage } from "./sitePackage";
import type { JournalEntry } from "./journalEntry";
import type { Room, WaterPoint } from "./points";
import type { Shortage } from "./shortages";
import { DEFAULT_STAGES, type SiteStage } from "./stages";
import { DEMO_SITE_ID } from "./siteKey";

/**
 * P0.1 Przykładowa budowa: „Łazienka — ul. Lipowa 5” z etapami, punktami, wpisami (jeden problem z naprawą) i brakiem.
 * Pokazuje nowej osobie, jak wygląda Praca w użyciu, i służy do pokazywania aplikacji. Zbudowana jako paczka `.budowa`
 * (`sitePackage.ts`), więc wczytanie idzie istniejącą drogą `applySitePackage` (czyszczenie, limity, jedna transakcja).
 *
 * Znak „przykład” to stałe id karty (`DEMO_SITE_ID`), nie osobna flaga: rozpoznaje ją każde urządzenie i kopia, bez
 * nowego pola w danych. Usunięcie (`removeDemoSite` w `demoSiteIo.ts`) zdejmuje kartę, listy, wpisy i punkty tej budowy.
 */

export { DEMO_SITE_ID };
export const DEMO_SITE_NAME = "Łazienka — ul. Lipowa 5";
const DEMO_ADDRESS = "ul. Lipowa 5, Kraków";

export const isDemoSite = (siteId: string | null | undefined): boolean => siteId === DEMO_SITE_ID;

const DAY = 24 * 60 * 60 * 1000;

/** Paczka przykładowej budowy; czasy liczone wstecz od `now` (praca trwa od 6 dni, ostatni wpis — godzinę temu). */
export function buildDemoPackage(now: number): SitePackage {
  const day = (d: number, h: number, m = 0) => {
    const t = new Date(now - d * DAY);
    t.setHours(h, m, 0, 0);
    return t.getTime();
  };
  const done: Record<string, number> = { "kan-pod": day(6, 15), woda: day(4, 14), "kan-pion": day(3, 13) };
  const stages: SiteStage[] = DEFAULT_STAGES.map((s) => (done[s.id] ? { ...s, done: done[s.id] } : { ...s }));

  const rooms: Room[] = [
    { id: "demo-lazienka", name: "Łazienka", order: 0 },
    { id: "demo-kuchnia", name: "Kuchnia", order: 1 },
  ];
  const point = (id: string, room: string, type: string, sides: WaterPoint["sides"], order: number, steps: WaterPoint["steps"], height?: number): WaterPoint =>
    ({ id, room, type, sides, order, steps, ...(height ? { height } : {}) });
  const points: WaterPoint[] = [
    point("demo-p1", "demo-lazienka", "umywalka", ["z", "c", "k"], 0, { podejscie: day(4, 10), proba: day(1, 11) }, 58),
    point("demo-p2", "demo-lazienka", "wc-stelaz", ["z", "k"], 1, { podejscie: day(4, 11), proba: day(1, 11) }, 130),
    point("demo-p3", "demo-lazienka", "prysznic", ["z", "c", "k"], 2, { podejscie: day(3, 9) }, 110),
    point("demo-p4", "demo-lazienka", "pralka", ["z", "k"], 3, { podejscie: day(3, 10) }, 58),
    point("demo-p5", "demo-kuchnia", "zlew", ["z", "c", "k"], 0, { podejscie: day(2, 9) }, 48),
    point("demo-p6", "demo-kuchnia", "zmywarka", ["z", "k"], 1, {}),
  ];

  const entry = (id: string, at: number, kind: JournalEntry["kind"], text: string, extra: Partial<JournalEntry> = {}): JournalEntry =>
    ({ id, at, added: at, kind, topic: null, text, site: DEMO_SITE_NAME, siteId: DEMO_SITE_ID, checked: [], images: [], ...extra });
  const entries: JournalEntry[] = [
    entry("demo-e1", day(6, 15, 30), "ok", "Kanalizacja pod posadzką ułożona, spadek 2%. Rury PP 110 i 50, kolana 45°."),
    entry("demo-e2", day(4, 14, 10), "ok", "Rozprowadzenie wody PEX 16 w łazience i kuchni, rozdzielacz przy pionie."),
    entry("demo-e3", day(2, 12, 40), "problem", "Przeciek na złączce zaprasowywanej pod zlewem w kuchni (próba 6 bar).", {
      resolved: day(1, 9, 15),
      solution: "Złączka wymieniona, ponowna próba 30 min bez spadku.",
    }),
    entry("demo-e4", now - 60 * 60 * 1000, "note", "Inwestor prosi o przesunięcie stelaża WC o 20 cm w lewo — do potwierdzenia przy zakryciu."),
  ];

  const shortages: Shortage[] = [
    { id: "demo-b1", text: "Syfon brodzikowy 50", qty: "1 szt.", status: "missing", at: now - 50 * 60 * 1000 },
    { id: "demo-b2", text: "Taśma teflonowa", qty: "2 rolki", status: "ordered", at: day(1, 16), changed: day(1, 16, 30) },
  ];

  return {
    format: SITE_PACKAGE_FORMAT,
    version: SITE_PACKAGE_VERSION,
    exportedAt: now,
    site: { id: DEMO_SITE_ID, name: DEMO_SITE_NAME, address: DEMO_ADDRESS },
    stages,
    shortages,
    plan: [],
    rooms,
    points,
    entries,
  };
}
