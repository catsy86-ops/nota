import { Button } from "@/components/ui/button";
import { CircleCheck, Copy, Ellipsis, FileCheck2, Images, Pencil, RotateCcw, Share2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { haptic } from "@/lib/haptics";
import { useContextMenuTarget } from "@/hooks/useContextMenu";
import { shareOrCopy } from "@/lib/shareOrCopy";
import { toastWithUndo } from "@/lib/undoToast";
import { openJournalEdit } from "@/lib/study/entrySheet";
import { entryShareText } from "@/lib/study/journalView";
import type { TradeId } from "@/lib/study/trades/types";
import type { JournalEntry } from "@/lib/study/store";
import { TRASHED_HINT, trashJournalEntry, undoTrashEntry } from "@/lib/study/journalTrash";
import { pluralPl } from "@/lib/plural";
import { splitPhotoSeries } from "@/lib/study/photoEntry";
import { isPhotoOnly } from "@/lib/study/photoSeries";
import { isRunning } from "@/lib/study/pressureTest";
import { useState } from "react";
import { TestProtocolDialog } from "./TestProtocolDialog";
import { copyFailed } from "@/lib/study/failToast";

/**
 * Menu „⋯” przy wpisie dziennika (prośba właściciela 2026-10-30): edycja w tym samym arkuszu co nowy wpis,
 * rozwiązanie problemu, kopiowanie i wysyłka tekstu, usunięcie do kosza z „Cofnij”. Zastępuje sam ołówek.
 */
export function JournalItemMenu({ entry: e, trade, resolved, onToggleResolved }: {
  entry: JournalEntry;
  trade: TradeId;
  resolved: boolean;
  onToggleResolved: () => void;
}) {
  const item = "gap-2 coarse:min-h-11";
  // Q5.3: otwierane też prawym przyciskiem na wierszu wpisu (`JournalItem`).
  const [open, setOpen] = useContextMenuTarget(`journal:${e.id}`);
  const [protocolOpen, setProtocolOpen] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(entryShareText(e, trade));
      toast.success("Skopiowano wpis");
    } catch {
      copyFailed();
    }
  }

  async function share() {
    const outcome = await shareOrCopy({ title: e.site.trim() || "Wpis z budowy", text: entryShareText(e, trade) });
    if (outcome === "copied") toast.success("Skopiowano wpis — wklej, gdzie trzeba");
    else if (outcome === "failed") copyFailed();
  }

  // P1.3: seria zdjęć (sam wpis ze zdjęciami, bez kształtek, próby, etapu…) → osobne wpisy.
  const canSplit = e.images.length > 1 && isPhotoOnly(e);
  function split() {
    const done = splitPhotoSeries(e);
    if (!done) return;
    haptic("tap");
    toastWithUndo(`Rozdzielono zdjęcia: ${done.added + 1} ${pluralPl(done.added + 1, ["wpis", "wpisy", "wpisów"])}`, done.undo);
  }

  function remove() {
    const removed = trashJournalEntry(e.id);
    if (!removed) return;
    haptic("tap");
    toastWithUndo("Usunięto wpis", () => undoTrashEntry(removed), { description: TRASHED_HINT, id: "journal-removed", rows: [e.id] });
  }

  return (
    <>
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          aria-label="Opcje wpisu"
          title="Edytuj, kopiuj, usuń"
          variant="ghost" size="icon-sm" className="shrink-0 text-muted-foreground data-[state=open]:bg-muted"
        >
          <Ellipsis className="size-4" aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-48">
        <DropdownMenuItem onSelect={() => openJournalEdit(e)} className={item}>
          <Pencil className="size-4" aria-hidden />Edytuj wpis
        </DropdownMenuItem>
        {e.kind === "problem" && (
          <DropdownMenuItem onSelect={onToggleResolved} className={item}>
            {resolved ? <RotateCcw className="size-4" aria-hidden /> : <CircleCheck className="size-4" aria-hidden />}
            {resolved ? "Otwórz problem ponownie" : "Oznacz jako rozwiązany"}
          </DropdownMenuItem>
        )}
        {e.test && !isRunning(e.test) && (
          <DropdownMenuItem onSelect={() => setProtocolOpen(true)} className={item} data-testid="journal-test-protocol">
            <FileCheck2 className="size-4" aria-hidden />Protokół próby
          </DropdownMenuItem>
        )}
        {canSplit && (
          <DropdownMenuItem onSelect={split} className={item} data-testid="journal-split">
            <Images className="size-4" aria-hidden />Rozdziel zdjęcia
          </DropdownMenuItem>
        )}
        <DropdownMenuItem onSelect={() => void copy()} className={item}>
          <Copy className="size-4" aria-hidden />Kopiuj tekst
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => void share()} className={item}>
          <Share2 className="size-4" aria-hidden />Udostępnij
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={remove} className={`${item} text-destructive-ink focus:text-destructive-ink`}>
          <Trash2 className="size-4" aria-hidden />Usuń wpis
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
    {protocolOpen && <TestProtocolDialog entry={e} open onOpenChange={setProtocolOpen} />}
    </>
  );
}
