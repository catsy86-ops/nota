import { createPersistedStore } from "@/lib/persistedStore";
import { CWICZENIA } from "@/lib/storage/names";
import { isFinished, type TrainingSession } from "./session";

/**
 * Prowadzony trening w toku zapisany na urządzeniu (Fala 1, 1.10): system potrafi ubić kartę w czasie przerwy między
 * seriami, a wtedy trening wracał do punktu wyjścia. Zapisane serie siedzą już w dzienniku — tu tylko miejsce w planie
 * i liczniki podsumowania. Wygasa po `SESSION_TTL_MS` od startu, a skończony trening nie wraca.
 */
export const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const IDS_MAX = 40;
const count = (v: unknown, max = 10_000) => (typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= max ? Math.floor(v) : null);

/** Dowolna wartość z pamięci → poprawna sesja albo `null` (śmieci, skończona, wygasła). */
export function cleanSession(raw: unknown, now: number): TrainingSession | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Partial<Record<keyof TrainingSession, unknown>>;
  if (typeof r.planName !== "string" || !Array.isArray(r.exerciseIds)) return null;
  const exerciseIds = r.exerciseIds.filter((x): x is string => typeof x === "string" && x.length > 0 && x.length <= 64).slice(0, IDS_MAX);
  const index = count(r.index, IDS_MAX);
  const targetSets = count(r.targetSets, 50);
  const targetReps = count(r.targetReps, 500);
  const logged = count(r.logged, IDS_MAX);
  const skipped = count(r.skipped, IDS_MAX);
  const volume = count(r.volume, 1e9);
  const records = count(r.records, IDS_MAX);
  const startedAt = typeof r.startedAt === "number" && Number.isFinite(r.startedAt) ? r.startedAt : null;
  if (exerciseIds.length === 0 || index === null || targetSets === null || targetReps === null || logged === null || skipped === null
    || volume === null || records === null || startedAt === null) return null;
  if (now - startedAt > SESSION_TTL_MS || startedAt > now + 60_000) return null;
  const steps = Array.isArray(r.steps) ? r.steps.filter((s): s is "logged" | "skipped" => s === "logged" || s === "skipped").slice(0, IDS_MAX) : undefined;
  const session: TrainingSession = { planName: r.planName.slice(0, 80), exerciseIds, index, targetSets, targetReps, startedAt, logged, skipped, volume, records, ...(steps ? { steps } : {}) };
  return isFinished(session) ? null : session;
}

export const sessionStore = createPersistedStore<TrainingSession | null>(CWICZENIA.session, null, {
  merge: (def, stored) => cleanSession(stored, Date.now()) ?? def,
});

/** Zapisuje trwającą sesję; `null` albo skończona kasuje zapis (podsumowanie nie wraca po odświeżeniu). */
export function saveSession(session: TrainingSession | null): void {
  sessionStore.set(session && !isFinished(session) ? session : null);
}

/** Zapisana sesja do wznowienia; wygasa także w trakcie życia strony (pamięć trzyma ostatni zapis). */
export const loadSession = (now = Date.now()): TrainingSession | null => cleanSession(sessionStore.get(), now);