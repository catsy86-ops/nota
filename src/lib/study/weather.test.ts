import { describe, expect, it } from "vitest";
import type { JournalEntry } from "./journalEntry";
import { cleanWeather } from "./journalEntry";
import { parseWeather, weatherAt, weatherJobs, weatherLabel, weatherUrl } from "./weather";

const H = 3_600_000;
const D0 = new Date(2026, 11, 2, 0, 0).getTime();
const api = (temps: (number | null)[], rain: (number | null)[]) => ({
  hourly: { time: temps.map((_, i) => (D0 + i * H) / 1000), temperature_2m: temps, precipitation: rain },
});

describe("pogoda we wpisie (P2.6)", () => {
  it("adres: współrzędne zaokrąglone do 0,05°, dzień wpisu i następny, czas uniksowy", () => {
    const u = new URL(weatherUrl({ lat: 52.229676, lng: 21.012229 }, "2026-12-31"));
    expect(u.origin + u.pathname).toBe("https://api.open-meteo.com/v1/forecast");
    expect(Object.fromEntries(u.searchParams)).toMatchObject({ latitude: "52.25", longitude: "21", start_date: "2026-12-31", end_date: "2027-01-01", hourly: "temperature_2m,precipitation", timeformat: "unixtime" });
  });

  it("odpowiedź: zły kształt → null; temperatura z pełnej godziny, opad z godziny wpisu", () => {
    expect(parseWeather({})).toBeNull();
    expect(parseWeather({ hourly: { time: [1], temperature_2m: [], precipitation: [] } })).toBeNull();
    const s = parseWeather(api([1, 2, 3.04, 4], [0, 0.1, 0.25, 0.4]))!;
    expect(weatherAt(s, D0 + 2 * H + 30 * 60_000)).toEqual({ wTemp: 3, wRain: 0.4 });
    expect(weatherAt(s, D0 + 3 * H + 10)).toBeNull(); // opad tej godziny jeszcze nieznany — bez zgadywania
    expect(weatherAt(s, D0 - 1)).toBeNull();
    expect(weatherAt(s, D0 + 5 * H)).toBeNull();
    expect(weatherAt(parseWeather(api([null, 2], [0, 0]))!, D0 + 10)).toBeNull();
  });

  it("zadania: wpisy bez pogody z ostatnich 3 dni na budowach z lokalizacją, po budowie i dniu; pominięte klucze", () => {
    const e = (id: string, at: number, over: Partial<JournalEntry> = {}) => ({ id, at, kind: "ok", topic: null, text: "", site: "Lipowa", siteId: "lipowa", checked: [], images: [], ...over }) as JournalEntry;
    const now = D0 + 12 * H;
    const geo = { lat: 52, lng: 21, acc: 10 };
    const jobs = weatherJobs([
      e("a", D0 + 8 * H), e("b", D0 + 9 * H), e("c", D0 - 10 * H),
      e("old", D0 - 4 * 24 * H), e("done", D0 + 7 * H, { wTemp: 1, wRain: 0 }), e("future", now + H), e("thisHour", now - H),
      e("nogeo", D0 + 8 * H, { site: "Polna", siteId: "polna" }),
    ], { lipowa: { geo }, polna: {} }, now);
    expect(jobs.map((j) => [j.day, j.ids])).toEqual([["2026-12-02", ["a", "b"]], ["2026-12-01", ["c"]]]);
    expect(weatherJobs([e("a", D0 + 8 * H)], { lipowa: { geo } }, now, new Set(["lipowa|2026-12-02"]))).toEqual([]);
  });

  it("czyszczenie pól i etykieta", () => {
    expect(cleanWeather({ wTemp: 4.56, wRain: 0 })).toEqual({ wTemp: 4.6, wRain: 0 });
    expect(cleanWeather({ wTemp: 4 })).toEqual({});
    expect(cleanWeather({ wTemp: 99, wRain: 0 })).toEqual({});
    expect(weatherLabel({ wTemp: -2.5, wRain: 0 })).toBe("-2,5°C · bez opadu");
    expect(weatherLabel({ wTemp: 4, wRain: 1.2 })).toBe("4°C · 1,2 mm");
  });
});
