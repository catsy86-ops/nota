import { useEffect, useMemo } from "react";
import { studyReady, useStudyReady } from "@/lib/study/data";
import { studyDayMarks, type StudyDayMarks } from "@/lib/study/calendarMarks";
import { useStudySites } from "@/lib/study/store";
import { useJobs } from "@/lib/study/jobsStore";

/**
 * Znaczniki Pracy dla kalendarza (K2). Dokument Pracy dociąga się leniwie, więc do gotowości
 * mapa jest pusta, a po wczytaniu przelicza się sama. Tylko odczyt.
 */
export function useStudyDayMarks(): Map<string, StudyDayMarks> {
  const ready = useStudyReady();
  const sites = useStudySites();
  const jobs = useJobs();
  useEffect(() => { void studyReady(); }, []);
  return useMemo(() => (ready ? studyDayMarks(sites, jobs) : new Map<string, StudyDayMarks>()), [ready, sites, jobs]);
}
