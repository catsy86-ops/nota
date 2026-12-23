import type { ComponentProps } from "react";
import { InboxBar } from "@/components/InboxBar";
import { InboxCapture } from "@/components/InboxCapture";
import { InboxSnoozed } from "@/components/InboxSnoozed";

/** Góra Skrzynki: pole zapisu, pasek „Do posortowania” i „Odłożone”. Osobny moduł, bo na start aplikacji jest zbędny. */
export function InboxTop({ onCapture, onFiles, labels, folders, count, onTriage, notes, onOpen, onUpdate }:
  Pick<ComponentProps<typeof InboxCapture>, "onCapture" | "onFiles" | "labels" | "folders">
  & ComponentProps<typeof InboxBar> & ComponentProps<typeof InboxSnoozed>) {
  return (
    <>
      <InboxCapture onCapture={onCapture} onFiles={onFiles} labels={labels} folders={folders} />
      <InboxBar count={count} onTriage={onTriage} />
      <InboxSnoozed notes={notes} onOpen={onOpen} onUpdate={onUpdate} />
    </>
  );
}
