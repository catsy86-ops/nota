import { lazyOptional, lazyPart } from "@/lib/lazyOptional";
import { lazy } from "react";
import type { View } from "@/hooks/useFilteredNotes";
import { loadCalendarView, loadShiftsView, loadStudyView } from "@/lib/viewPreload";

// Kolejność działów (jak w pasku bocznym) — od niej zależy kierunek przejścia między widokami.
export const VIEW_ORDER: View[] = ["notes", "today", "week", "reminders", "calendar", "canvas", "shifts", "study", "debts", "cwiczenia", "plans", "archive", "trash", "inbox", "label", "folder", "widget"];

export const ShortcutsDialog = lazyPart(() => import("@/components/ShortcutsDialog").then((m) => ({ default: m.ShortcutsDialog })));
export const RemindersView = lazy(() => import("@/components/reminders/RemindersView").then((m) => ({ default: m.RemindersView })));
export const WeekView = lazy(() => import("@/components/week/WeekView").then((m) => ({ default: m.WeekView })));
// Układ tabeli i pasek zaznaczenia: na start zbędne, doczytują się przy pierwszym użyciu.
export const NoteTable = lazyPart(() => import("@/components/NoteTable").then((m) => ({ default: m.NoteTable })));
export const BulkActionBar = lazyPart(() => import("@/components/BulkActionBar").then((m) => ({ default: m.BulkActionBar })));
export const InboxTop = lazyPart(() => import("@/components/InboxTop").then((m) => ({ default: m.InboxTop })));
export const PaletteReminderDialog = lazyPart(() => import("@/components/reminders/PaletteReminderDialog").then((m) => ({ default: m.PaletteReminderDialog })));
export const PropDefsDialog = lazyPart(() => import("@/components/PropDefsDialog").then((m) => ({ default: m.PropDefsDialog })));
export const WidgetPanel = lazy(() => import("@/components/WidgetPanel").then((m) => ({ default: m.WidgetPanel })));
export const RecentActionsPanel = lazyPart(() => import("@/components/RecentActionsPanel").then((m) => ({ default: m.RecentActionsPanel })));
export const OnboardingTour = lazyOptional(() => import("@/components/OnboardingTour").then((m) => ({ default: m.OnboardingTour })));
export const CommandPalette = lazyPart(() => import("@/components/CommandPalette").then((m) => ({ default: m.CommandPalette })));
export const ImportExternalDialog = lazyPart(() => import("@/components/ImportExternalDialog").then((m) => ({ default: m.ImportExternalDialog })));
export const SettingsDialog = lazyPart(() => import("@/components/SettingsDialog").then((m) => ({ default: m.SettingsDialog })));
export const QuickInboxDialog = lazyPart(() => import("@/components/QuickInboxDialog").then((m) => ({ default: m.QuickInboxDialog })));
export const StatsDialog = lazyPart(() => import("@/components/StatsDialog").then((m) => ({ default: m.StatsDialog })));
export const FocusMode = lazyPart(() => import("@/components/FocusMode").then((m) => ({ default: m.FocusMode })));
// Kalendarz wchodzi tylko po wejściu w swój widok — siatka notatek go nie potrzebuje.
// Grafik zmian — osobny dział, ładowany dopiero po wejściu.
// Loadery wspólne z nawigacją (`preloadView` przy `pointerdown`), patrz lib/viewPreload.ts.
export const StudyView = lazy(loadStudyView);
export const DebtsView = lazy(() => import("@/components/debts/DebtsView").then((m) => ({ default: m.DebtsView })));
/** Szukanie w treści notatek prywatnych — tylko w widoku „Prywatne”. */
export const PrivateSearch = lazyPart(() => import("@/components/vault/PrivateSearch").then((m) => ({ default: m.PrivateSearch })));
export const CanvasView = lazy(() => import("@/components/canvas/CanvasView").then((m) => ({ default: m.CanvasView })));
export const CwiczeniaView = lazy(() => import("@/components/cwiczenia/CwiczeniaView").then((m) => ({ default: m.CwiczeniaView })));
// Porządkowanie Skrzynki — okno ładuje się przy pierwszym otwarciu.
export const InboxTriage = lazyPart(() => import("@/components/InboxTriage").then((m) => ({ default: m.InboxTriage })));
export const ShiftsView = lazy(() => loadShiftsView().then((m) => ({ default: m.ShiftsView })));
export const ReminderCalendarView = lazy(() => loadCalendarView().then((m) => ({ default: m.ReminderCalendarView })));
// „Nowy termin” w Terminach — dialog z kalendarzem; ładowany dopiero na tym widoku.
// Przypomnienie „Raport dnia gotowy” (dział Praca) — leniwie, żeby dziennik nie wchodził do głównej paczki.
// P2.10: „Jesteś przy budowie” — tylko gdy włączone w Ustawieniach (Praca).
export const SiteArrivalPrompt = lazyOptional(() => import("@/components/study/SiteArrivalPrompt"));
export const DailyReportNudge = lazyOptional(() => import("@/components/study/DailyReportNudge"));
// Harmonogram dla serwera push — tylko przy włączonych powiadomieniach przy zamkniętej aplikacji.
export const PushScheduleSync = lazyOptional(() => import("@/components/PushScheduleSync"));
export const ShiftEveningNudge = lazyOptional(() => import("@/components/ShiftEveningNudge"));
/** Grafik (store, Cofnij/Ponów) — doczytywany w tle po starcie i przy wejściu na widok Grafiku. */
export const loadShiftsStore = () => import("@/lib/shifts/store");
// Odznaki: liczone zaraz po starcie, poza paczką startową. Bez nich aplikacja działa dalej, więc błąd pobrania nic nie psuje.
export const AchievementToasts = lazyOptional(() => import("@/components/AchievementToasts"));
export const StudyOverdueSync = lazyOptional(() => import("@/components/review/StudyOverdueSync"));
// Czytnik notatek poza paczką startową; doczytywany w tle, gdy przeglądarka odpocznie (patrz efekt w `Index`),
// więc pierwsze otwarcie notatki nie czeka.
export const loadNoteReader = () => import("@/components/NoteReader");
export const NoteReader = lazyPart(() => loadNoteReader().then((m) => ({ default: m.NoteReader })));
