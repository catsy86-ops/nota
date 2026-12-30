import { useImperativeHandle, useState } from "react";
import { SiteCardDialog } from "./SiteCardDialog";
import type { SiteCardRef } from "./useJournalDialogs";

/**
 * Która karta budowy jest otwarta (5.1). Stan jest tutaj, a nie w `StudyJournal`: otwarcie karty nie przerysowuje
 * wtedy całej osi dziennika pod spodem.
 */
export function SiteCardHost({ ref, onClosed, onShowEntries, onReport, onNewEntry }: {
  ref: SiteCardRef;
  /** Karta zamknięta przez użytkownika (×, Esc, „wstecz”). */
  onClosed: () => void;
  onShowEntries: (siteId: string) => void;
  onReport: (siteId: string) => void;
  onNewEntry: (siteId: string) => void;
}) {
  const [siteId, setSiteId] = useState<string | null>(null);
  useImperativeHandle(ref, () => ({ set: setSiteId }), []);
  return (
    <SiteCardDialog
      siteId={siteId}
      onOpenChange={(o) => { if (!o) { setSiteId(null); onClosed(); } }}
      onShowEntries={onShowEntries}
      onReport={onReport}
      onNewEntry={onNewEntry}
    />
  );
}
