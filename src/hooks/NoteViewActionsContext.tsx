import type { ReactNode } from "react";
import { NoteViewActionsContext, type NoteViewActions } from "@/hooks/useNoteViewActions";

export function NoteViewActionsProvider({ value, children }: { value: NoteViewActions; children: ReactNode }) {
  return <NoteViewActionsContext.Provider value={value}>{children}</NoteViewActionsContext.Provider>;
}
