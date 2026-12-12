import { useState } from "react";
import { FileText } from "lucide-react";
import { Dialog, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ResponsiveDialogContent, ResponsiveDialogFooter } from "@/components/ui/responsive-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cleanUrl } from "@/lib/canvas/model";
import type { Note } from "@/lib/types/note";

export type AddKind = "note" | "link";
type NoteRef = Pick<Note, "id" | "title" | "content" | "locked">;

/** Wybór notatki (z wyszukiwaniem) albo adresu linku dla nowej karty na kanwie. */
export function CanvasAddDialog({ kind, notes, onClose, onAddNote, onAddLink }: {
  kind: AddKind | null;
  notes: readonly NoteRef[];
  onClose: () => void;
  onAddNote: (noteId: string) => void;
  onAddLink: (url: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [url, setUrl] = useState("");
  const q = query.trim().toLowerCase();
  const found = notes
    .filter((n) => !n.locked && (!q || n.title.toLowerCase().includes(q) || n.content.toLowerCase().includes(q)))
    .slice(0, 30);
  const okUrl = cleanUrl(url.trim() && !/^https?:\/\//i.test(url.trim()) ? `https://${url.trim()}` : url.trim());
  const close = () => { setQuery(""); setUrl(""); onClose(); };

  return (
    <Dialog open={kind !== null} onOpenChange={(o) => { if (!o) close(); }}>
      <ResponsiveDialogContent className="max-w-md">
        {kind === "note" ? (
          <>
            <DialogHeader>
              <DialogTitle>Notatka na kanwę</DialogTitle>
              <DialogDescription>Karta pokazuje tytuł i początek treści; zmiany w notatce widać od razu.</DialogDescription>
            </DialogHeader>
            <Input autoFocus value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Szukaj notatki…" aria-label="Szukaj notatki" />
            <ul className="max-h-72 space-y-1 overflow-y-auto" aria-label="Notatki">
              {found.map((n) => (
                <li key={n.id}>
                  <button type="button" onClick={() => { onAddNote(n.id); close(); }} className="flex w-full items-start gap-2 rounded-field p-2 text-left hover:bg-muted coarse:min-h-11">
                    <FileText className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
                    <span className="min-w-0">
                      <span className="block truncate font-medium">{n.title || "Bez tytułu"}</span>
                      {n.content && <span className="block truncate text-xs text-muted-foreground">{n.content.slice(0, 80)}</span>}
                    </span>
                  </button>
                </li>
              ))}
              {found.length === 0 && <li className="ui-hint p-2">Nie ma takiej notatki. Notatek prywatnych nie da się dodać — ich treść jest zaszyfrowana.</li>}
            </ul>
          </>
        ) : (
          <form onSubmit={(e) => { e.preventDefault(); if (okUrl) { onAddLink(okUrl); close(); } }} className="space-y-3">
            <DialogHeader>
              <DialogTitle>Link na kanwę</DialogTitle>
              <DialogDescription>Adres strony, np. karta katalogowa albo instrukcja montażu.</DialogDescription>
            </DialogHeader>
            <Input autoFocus value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://…" aria-label="Adres strony" inputMode="url" />
            {url.trim() && !okUrl && <p className="text-xs text-destructive-ink">To nie wygląda na adres strony. Wpisz np. kan-therm.com/pl.</p>}
            <ResponsiveDialogFooter>
              <Button type="button" variant="ghost" onClick={close}>Anuluj</Button>
              <Button type="submit" disabled={!okUrl}>Dodaj link</Button>
            </ResponsiveDialogFooter>
          </form>
        )}
      </ResponsiveDialogContent>
    </Dialog>
  );
}
