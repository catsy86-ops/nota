import { useSyncExternalStore } from "react";
import type { JournalReportRequest } from "./reportLink";
import { localDayKey } from "@/lib/dayDone";

/**
 * D-4 (`docs-zrobione/plan-praca-w-pracy-2026-12-06.md`, W2.5): przypomnienie „Raport dnia/tygodnia gotowy” przy otwartej
 * Pracy trafia na Budowę jako karta zamiast dymka u góry, który zasłaniał kartę budowy. Tylko w pamięci —
 * znacznik „już przypomniano” trzyma `DailyReportNudge` (localStorage), więc po zamknięciu karta nie wraca.
 */
export interface ReportNudgeCard {
  title: string;
  description: string;
  req: JournalReportRequest;
  label: string;
  /** Dzień pokazania („2026-12-06”) — karta zostawiona na noc nie otwiera rano raportu z niewłaściwego dnia. */
  day: string;
}

let current: ReportNudgeCard | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function showReportNudgeCard(card: Omit<ReportNudgeCard, "day">): void { current = { ...card, day: localDayKey() }; emit(); }
export function dismissReportNudgeCard(): void { if (current) { current = null; emit(); } }
const getReportNudgeCard = (): ReportNudgeCard | null => current;

export function useReportNudgeCard(): ReportNudgeCard | null {
  return useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, getReportNudgeCard, getReportNudgeCard);
}
