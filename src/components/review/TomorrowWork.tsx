import { useStudyReady } from "@/lib/study/data";
import { useJobs } from "@/lib/study/jobsStore";
import { useStudySites } from "@/lib/study/store";
import { workTomorrow, workTomorrowText } from "@/lib/study/tomorrowWork";
import { useNow } from "@/lib/dayClock";

/**
 * Dopisek Pracy do wiersza „Jutro” na karcie zmiany (D1 planu rozwoju): „ · 14:00 Nowak · 2 dostawy · serwis”. Ładowany leniwie,
 * jak `StudyDueRows` — magazyn Pracy dochodzi dopiero wieczorem, gdy wiersz „Jutro” jest widoczny.
 */
export default function TomorrowWork() {
  const ready = useStudyReady();
  if (!ready) return null;
  return <TomorrowWorkText />;
}

function TomorrowWorkText() {
  const sites = useStudySites();
  const jobs = useJobs();
  const now = useNow();
  const text = workTomorrowText(workTomorrow(sites, now, jobs));
  return text ? <span data-testid="today-tomorrow-work"> · {text}</span> : null;
}
