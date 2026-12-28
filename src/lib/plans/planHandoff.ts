import { hiddenViewsStore, isViewShown, setViewHidden } from "@/lib/hiddenViews";
import { toast } from "@/lib/notify";
import { PLANS_TAB_VALUE, STUDY_TAB_PARAM } from "@/lib/study/tab";

/**
 * „Do Planów” (P3 planu końcowego): plik przekazany do „Nowej analizy” z innego miejsca — skrzynki udostępniania albo
 * karty budowy (wtedy z `siteId`, decyzja D1 z 2026-11-01). Tylko w pamięci, jeden naraz: Plany są leniwym fragmentem,
 * więc nadawca odkłada plik i przechodzi na zakładkę, a widok Planów odbiera go po wczytaniu. Mały moduł bez Planów.
 */
export interface PlanHandoff {
  file: File;
  siteId?: string;
}

/** Adres zakładki Plany w Pracy. */
export const PLANS_URL = `/praca?${STUDY_TAB_PARAM}=${PLANS_TAB_VALUE}`;

let pending: PlanHandoff | null = null;
const listeners = new Set<() => void>();

export function handOffToPlans(handoff: PlanHandoff): void {
  pending = handoff;
  listeners.forEach((l) => l());
}

/**
 * Plik z innej aplikacji: odkłada go i przechodzi do Planów. Schowaną zakładkę włącza z powrotem — bez niej nikt nie
 * odebrałby pliku, a użytkownik właśnie po nią sięgnął.
 */
export function openFileInPlans(file: File, navigate: (url: string) => void): void {
  if (!isViewShown(hiddenViewsStore.get(), "plans")) {
    setViewHidden("plans", false);
    toast("Włączono zakładkę Plany", { description: "Schowasz ją znowu w Ustawieniach, w części Wygląd." });
  }
  handOffToPlans({ file });
  navigate(PLANS_URL);
}

/** Odbiera odłożony plik (raz). */
export function takePlanHandoff(): PlanHandoff | null {
  const p = pending;
  pending = null;
  return p;
}

export function onPlanHandoff(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
