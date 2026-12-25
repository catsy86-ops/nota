import { useEffect, useMemo } from "react";
import { useStudyReady } from "@/lib/study/data";
import { useStudyJournal, useStudySites } from "@/lib/study/store";
import { useJobs } from "@/lib/study/jobsStore";
import { studyReminders } from "@/lib/study/reminders";
import { studyDueRows } from "@/lib/study/dueRows";
import { setStudyOverdueCount } from "@/lib/studyOverdueCount";
import { useNow } from "@/lib/dayClock";

/**
 * Podaje liczbę terminów Pracy do paska bocznego i tytułu karty — tę samą listę, którą
 * pokazują Terminy (`StudyDueRows`). Nic nie rysuje. Leniwy, żeby dane Pracy nie weszły do paczki startowej.
 */
export default function StudyOverdueSync() {
  const ready = useStudyReady();
  if (!ready) return null;
  return <StudyOverdueCounter />;
}

function StudyOverdueCounter() {
  const journal = useStudyJournal();
  const sites = useStudySites();
  const jobs = useJobs();
  const now = useNow();
  // Ta sama chwila co w `StudyDueRows` — przelicza się z dziennikiem i z zegarem (minuta, północ).
  // Gwarancja, która dopiero się kończy, ma wiersz na Dziś, ale nie jest zaległością.
  const count = useMemo(() => studyDueRows(studyReminders(journal, now, sites, jobs)).filter((r) => r.kind !== "warranty").length, [journal, sites, jobs, now]);
  useEffect(() => { setStudyOverdueCount(count); }, [count]);
  useEffect(() => () => setStudyOverdueCount(0), []);
  return null;
}
