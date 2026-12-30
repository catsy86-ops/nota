import { useImperativeHandle, useState } from "react";
import { SiteCardDialog } from "./SiteCardDialog";
import type { SiteCardRef } from "./useJournalDialogs";

/**
 * Która karta budowy jest otwarta (5.1). Stan jest tutaj, a nie w `StudyJournal`: otwarcie karty nie przerysowuje
 * wtedy całej osi dziennika pod spodem.
 */
export function SiteCardHost({ ref, onClosed, onShowEntries, onReport, onNewEntry }: {
  ref: SiteCardRef;
  /** Karta zamknięta i zdjęta z ekranu. Wcześniej nie wolno chować zakładki, w której leży: okno nie skończyłoby zamykania i zostałoby na stronie. */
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
      onOpenChange={(o) => { if (!o) setSiteId(null); }}
      onExited={onClosed}
      onShowEntries={onShowEntries}
      onReport={onReport}
      onNewEntry={onNewEntry}
    />
  );
}
