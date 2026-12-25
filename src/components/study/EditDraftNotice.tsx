import { PencilLine } from "lucide-react";
import { HintCard } from "@/components/guide/OnceHint";
import { putEditDraft, useEditDrafts } from "@/lib/study/editDraft";
import { discardJournalEdit, openJournalEdit, useJournalSheet } from "@/lib/study/entrySheet";
import { useStudyJournal } from "@/lib/study/store";
import { toastWithUndo } from "@/lib/undoToast";

/**
 * Niezapisane zmiany wpisu nad zakładkami Pracy: po zamknięciu aplikacji dymek z „Dokończ” już nie wraca, a sam wpis
 * na osi pokazuje starą treść. Pokazuje najnowszą poprawkę; poprawki wpisów, których już nie ma, pomija.
 */
export function EditDraftNotice() {
  const drafts = useEditDrafts();
  const journal = useStudyJournal();
  const { open } = useJournalSheet();
  if (open) return null;
  const latest = Object.values(drafts)
    .filter((d) => journal.some((e) => e.id === d.form.id))
    .sort((a, b) => b.savedAt - a.savedAt)[0];
  if (!latest) return null;
  const { form } = latest;
  const what = form.text.trim().split("\n")[0].slice(0, 60) || form.site || "bez opisu";
  return (
    <HintCard
      label="Niezapisane zmiany wpisu"
      icon={PencilLine}
      title="Niezapisane zmiany wpisu."
      action={{ label: "Dokończ", primary: true, onClick: () => { const e = journal.find((x) => x.id === form.id); if (e) openJournalEdit(e); } }}
      onClose={() => { discardJournalEdit(form.id); toastWithUndo("Odrzucono zmiany wpisu", () => putEditDraft(latest)); }}
      closeLabel="Odrzuć niezapisane zmiany wpisu"
      testId="edit-draft-notice"
    >
      „{what}”
    </HintCard>
  );
}
