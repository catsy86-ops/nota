import { useEffect, useRef } from "react";
import { logDiag } from "@/lib/diagnostics";
import { endpointFetch } from "@/lib/net/endpoints";
import { setEntryWeather } from "@/lib/study/journalActions";
import { getStudy, useStudyJournal, useStudySites } from "@/lib/study/store";
import { parseWeather, weatherAt, weatherJobs, weatherUrl } from "@/lib/study/weather";
import { useWeatherOn } from "@/lib/study/weatherPrefs";

/** Zapytania już wysłane w tej sesji (`budowa|dzień`) — także nieudane, żeby błąd sieci nie powtarzał się w kółko. */
const tried = new Set<string>();

/**
 * P2.6: po włączeniu „Pogoda we wpisach” i przy otwartej Pracy uzupełnia wpisy z ostatnich dni o temperaturę i opad
 * z ich godziny — jedno zapytanie na budowę i dzień w sesji, tylko w sieci. Nic nie rysuje.
 */
export function WeatherFill() {
  const on = useWeatherOn();
  const journal = useStudyJournal();
  const sites = useStudySites();
  const busy = useRef(false);

  useEffect(() => {
    if (!on || busy.current || (typeof navigator !== "undefined" && !navigator.onLine)) return;
    const jobs = weatherJobs(journal, sites, Date.now(), tried);
    if (jobs.length === 0) return;
    busy.current = true;
    void (async () => {
      try {
        for (const job of jobs) {
          tried.add(`${job.siteId}|${job.day}`);
          try {
            const res = await endpointFetch(weatherUrl(job.geo, job.day), { credentials: "omit", referrerPolicy: "no-referrer", signal: AbortSignal.timeout(10_000) });
            const body = res.ok ? await res.text() : "";
            const series = body && body.length <= 64 * 1024 ? parseWeather(JSON.parse(body)) : null;
            if (!series) continue;
            // Stan po `await`: wpis mógł zmienić datę albo budowę — wtedy `setEntryWeather` nic nie zapisze.
            const current = getStudy().journal;
            for (const id of job.ids) {
              const e = current.find((x) => x.id === id);
              const w = e ? weatherAt(series, e.at) : null;
              if (e && w) setEntryWeather(id, w, { at: e.at, siteId: job.siteId });
            }
          } catch (err) {
            logDiag("warn", "study", "pogoda: nie udało się pobrać", err);
          }
        }
      } finally {
        busy.current = false;
      }
    })();
  }, [on, journal, sites]);

  return null;
}
