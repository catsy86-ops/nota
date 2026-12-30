import { Suspense, useCallback, type ComponentProps, type RefObject } from "react";
import type { Note } from "@/lib/types/note";
import type { View } from "@/lib/types/view";
import { useReminderSinkOn } from "@/lib/reminders/sink";
import { AchievementStamp } from "@/components/AchievementStamp";
import { AppearanceLinkImport } from "@/components/settings/AppearanceLinkImport";
import { QuickPresetsHost } from "@/components/settings/QuickPresetsHost";
import { AboutHost } from "@/components/about/AboutHost";
import { AwayChangesHost } from "@/components/sync/AwayChangesHost";
import { VoiceRecoveryHost } from "@/components/VoiceRecoveryHost";
import { FolderSyncHost } from "@/components/FolderSyncHost";
import { MeaningHost } from "@/components/MeaningHost";
import { AchievementToasts, SiteArrivalPrompt, OnboardingTour, DailyReportNudge, PushScheduleSync, ShiftEveningNudge, StudyOverdueSync } from "./indexViews";
import { IdleWarmup, MarkOpenedSync, ReaderHistoryKeys, SearchTermsSync, UndoHandlersSync } from "./IndexEffects";

/**
 * N-2 (`docs-zrobione/plan-ostateczny-2026-12-09.md`, mapa w `docs/index-mapa.md`): to, co od A2.5 najczęściej dopisywano do
 * `Index.tsx` — efekty bez widoku, przypominajki i globalne hosty okien. Nowy taki element trafia tutaj, nie do `Index`.
 * Dwa komponenty, bo stoją w drzewie w dwóch miejscach (przed nakładkami i po dolnych paskach) — kolejność w DOM
 * decyduje o warstwach i kolejności fokusu.
 */

/** Efekty w tle i przypominajki (przed `IndexOverlays`). */
export function IndexBackground({ search, restore, unarchive, readerId, notesRef, archivedRef, showPreview, reminderNotes, setView, achievements }: {
  search: string;
  restore: (ids: string[]) => void;
  unarchive: (id: string) => void;
  readerId: string | null;
  notesRef: RefObject<Note[]>;
  archivedRef: RefObject<Note[]>;
  showPreview: (id: string) => void;
  reminderNotes: Note[];
  setView: (view: View) => void;
  achievements: ComponentProps<typeof AchievementToasts>;
}) {
  const pushEnabled = useReminderSinkOn();
  const openShifts = useCallback(() => setView("shifts"), [setView]);
  return (
    <>
      <IdleWarmup />
      <SearchTermsSync search={search} />
      <UndoHandlersSync restore={restore} unarchive={unarchive} />
      <MarkOpenedSync noteId={readerId} />
      <FolderSyncHost />
      <MeaningHost />
      <ReaderHistoryKeys notesRef={notesRef} archivedRef={archivedRef} show={showPreview} />
      <Suspense fallback={null}>
        <DailyReportNudge onOpenWork={() => setView("study")} />
        <ShiftEveningNudge onOpenShifts={openShifts} />
        <SiteArrivalPrompt />
        {pushEnabled && <PushScheduleSync notes={reminderNotes} />}
        <Suspense fallback={null}>
          <StudyOverdueSync />
        </Suspense>
      </Suspense>

      {/* Własna granica: odznaki nie czekają na sąsiednie paczki, a one na nie. */}
      <Suspense fallback={null}><AchievementToasts {...achievements} /></Suspense>
      <AchievementStamp />
    </>
  );
}

/** Globalne hosty okien (po dolnych paskach). */
export function IndexHosts({ openNote, openWork }: { openNote: (id: string) => void; openWork: () => void }) {
  return (
    <>
      {/* Poza Suspense: leniwe sąsiedztwo (samouczek) odkładałoby montaż i gubiło kliknięcie „O aplikacji”. */}
      <AboutHost />
      <AwayChangesHost onOpenNote={openNote} />
      <VoiceRecoveryHost onOpenNote={openNote} />
      <Suspense fallback={null}>
        <OnboardingTour onOpenWork={openWork} />
        <AppearanceLinkImport />
      </Suspense>
      <QuickPresetsHost />
    </>
  );
}
