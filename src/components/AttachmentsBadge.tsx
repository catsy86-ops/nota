import { Paperclip } from "lucide-react";
import type { Attachment } from "@/lib/attachments";
import { cn } from "@/lib/utils";

// Osobno od `AttachmentsList`: znacznik jest na kaflach (paczka startowa), wiersze z akcjami ładują się dopiero w edytorze i czytniku.
/** Mały znacznik „📎 N” na kaflu — nic nie renderuje bez załączników. */
export function AttachmentsBadge({ attachments, className }: { attachments?: Attachment[]; className?: string }) {
  const n = attachments?.length ?? 0;
  if (!n) return null;
  return (
    <span
      data-testid="attachments-badge"
      title={`Załączniki: ${n}`}
      aria-label={`Załączniki: ${n}`}
      className={cn("inline-flex items-center gap-1 rounded-full bg-foreground/5 px-1.5 py-0.5 text-2xs font-medium text-muted-foreground", className)}
    >
      <Paperclip className="size-3.5" aria-hidden />
      {n}
    </span>
  );
}
