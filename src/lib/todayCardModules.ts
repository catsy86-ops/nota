/**
 * Paczki kart widoku Dziś. Osobne chunki, ale pobierane razem: gdy karty dochodziły po kolei, każda spychała w dół
 * wszystko pod sobą. Szkielet tego nie leczy, bo większość kart bez treści nic nie rysuje i oddałaby zajęte miejsce.
 */
const modules = {
  shift: () => import("@/components/review/TodayShiftCard"),
  timeline: () => import("@/components/review/TodayTimeline"),
  due: () => import("@/components/review/TodayDueList"),
  lists: () => import("@/components/review/TodayListsCard"),
  workDue: () => import("@/components/review/StudyDueRows"),
  hint: () => import("@/components/guide/TodayHint"),
  site: () => import("@/components/review/TodaySiteCard"),
  invoiceDue: () => import("@/components/review/TodayInvoiceDue"),
  receivables: () => import("@/components/review/TodayReceivables"),
  study: () => import("@/components/review/TodayStudyCard"),
  brainTraining: () => import("@/components/review/BrainTrainingCard"),
  personal: () => import("@/components/review/TodayPersonalRows"),
  weeklyReview: () => import("@/components/review/WeeklyReviewCard"),
} as const;

type Modules = typeof modules;

let all: Promise<unknown> | undefined;

/** Pobiera paczki wszystkich kart (raz). Nie rzuca: karta z błędem pobierania zgłosi go sama w swojej granicy. */
export function preloadTodayCards(): Promise<unknown> {
  return (all ??= Promise.allSettled(Object.values(modules).map((load) => load())));
}

/** Moduł karty, gdy gotowe są wszystkie — karty pojawiają się w jednym kroku. */
export async function loadTodayCard<K extends keyof Modules>(key: K): Promise<Awaited<ReturnType<Modules[K]>>> {
  await preloadTodayCards();
  return modules[key]() as Promise<Awaited<ReturnType<Modules[K]>>>;
}

// Start prosto na Dziś: paczki ruszają razem z aplikacją, nie dopiero po pierwszym rysowaniu widoku.
if (typeof window !== "undefined" && window.location.pathname === "/dzis") void preloadTodayCards();
