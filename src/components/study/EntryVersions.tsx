import { useId, useState } from "react";
import { History } from "lucide-react";
import { useEntryVersions } from "@/lib/study/store";
import { KIND_LABEL } from "@/lib/study/journalView";
import { Button } from "@/components/ui/button";

const dm = (t: number) => { const d = new Date(t); return `${d.getDate()}.${String(d.getMonth() + 1).padStart(2, "0")}`; };
const dmyHm = (t: number) => new Date(t).toLocaleString("pl-PL", { day: "numeric", month: "numeric", year: "numeric", hour: "2-digit", minute: "2-digit" });

/**
 * P2.3 „edytowano 3.12” w wierszu wpisu, gdy wpis ma poprzednie wersje; stuknięcie rozwija je pod spodem
 * (od najnowszej: kiedy zastąpiona, data wpisu, autor, treść). Elementy są w wierszu `flex-wrap` — lista ma `basis-full`.
 */
export function EntryVersions({ entryId }: { entryId: string }) {
  const list = useEntryVersions().get(entryId);
  const [open, setOpen] = useState(false);
  const id = useId();
  if (!list || list.length === 0) return null;
  return (
    <>
      <Button type="button" variant="link" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-controls={id}
        className="h-auto gap-1 p-0 text-xs font-normal text-muted-foreground hover:text-foreground coarse:min-h-11"
        data-testid="journal-edited">
        <History className="size-3.5" aria-hidden />edytowano {dm(list[0].savedAt)}
        <span className="sr-only">— {list.length} {list.length === 1 ? "poprzednia wersja" : "poprzednie wersje"}</span>
      </Button>
      {open && (
        <ol id={id} className="basis-full space-y-2 border-l-2 border-border pl-3 pt-1" aria-label="Poprzednie wersje wpisu" data-testid="journal-versions">
          {list.map((v) => (
            <li key={v.savedAt}>
              <p className="ui-meta">Do {dmyHm(v.savedAt)} · {KIND_LABEL[v.kind]}, wpis z {dmyHm(v.at)}{v.by ? ` · ${v.by}` : ""}</p>
              <p className="whitespace-pre-wrap wrap-break-word text-sm text-foreground">{v.text || "(bez tekstu)"}</p>
            </li>
          ))}
        </ol>
      )}
    </>
  );
}
