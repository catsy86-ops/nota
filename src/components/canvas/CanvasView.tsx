import { useRef, useState } from "react";
import { Download, Image as ImageIcon, Pencil, Plus, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import { yjsStore } from "@/lib/yjsStore";
import { downloadBlob } from "@/lib/downloadBlob";
import { useCanvasList } from "@/lib/canvas/useCanvas";
import { createCanvas, deleteCanvas, readCanvas, renameCanvas } from "@/lib/canvas/yCanvas";
import { fromJsonCanvas, toJsonCanvas } from "@/lib/canvas/model";
import { safeFileName } from "@/lib/exportZip";
import type { Note } from "@/lib/types/note";
import { CanvasBoard } from "./CanvasBoard";
import { canvasPngBlob, drawCanvasImage } from "./canvasImage";
import type { CanvasNode } from "@/lib/canvas/model";

const MAX_IMPORT_BYTES = 5 * 1024 * 1024;

/** Faza 8: dział „Kanwa” — lista kanw i wybrana kanwa. Plik `.canvas` (JSON Canvas, Obsidian) w obie strony. */
export function CanvasView({ notes, onOpenNote }: { notes: readonly Note[]; onOpenNote: (id: string) => void }) {
  const list = useCanvasList();
  const [chosen, setChosen] = useState<string | null>(null);
  const [renaming, setRenaming] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const current = list.find((c) => c.id === chosen) ?? list[0] ?? null;
  const refs = notes.map((n) => ({ id: n.id, title: n.title }));

  const pick = (id: string) => { setChosen(id); setRenaming(false); setConfirmDelete(false); };
  function create() {
    pick(createCanvas(yjsStore.doc, `Kanwa ${list.length + 1}`));
  }
  function exportCurrent() {
    if (!current) return;
    const data = readCanvas(yjsStore.doc, current.id);
    if (!data) return;
    downloadBlob(new Blob([toJsonCanvas(data, refs)], { type: "application/json" }), `${safeFileName(current.name, "kanwa")}.canvas`);
  }
  /** K3 planu rozwoju: obraz PNG kanwy w jasnej palecie. Notatka prywatna — sam napis, bez treści. */
  function exportPng() {
    if (!current) return;
    const data = readCanvas(yjsStore.doc, current.id);
    if (!data) return;
    const byId = new Map(notes.map((n) => [n.id, n]));
    const textOf = (n: CanvasNode): { title?: string; body: string } => {
      if (n.type === "note") {
        const note = byId.get(n.noteId);
        if (!note) return { body: "Notatka usunięta" };
        if (note.locked) return { body: "Notatka prywatna" };
        return { title: note.title || "Bez tytułu", body: note.content.slice(0, 600) };
      }
      if (n.type === "text") return { body: n.text };
      if (n.type === "link") return { body: n.url };
      return { body: n.label ?? "" };
    };
    const cv = drawCanvasImage(data, textOf);
    if (!cv) { toast("Kanwa jest pusta — nie ma czego zapisać."); return; }
    downloadBlob(canvasPngBlob(cv), `${safeFileName(current.name, "kanwa")}.png`);
    toast.success("Zapisano obraz kanwy");
  }
  async function importFile(file: File) {
    if (file.size > MAX_IMPORT_BYTES) { toast.error("Plik kanwy jest za duży", { description: "Najwyżej 5 MB." }); return; }
    const data = fromJsonCanvas(await file.text(), refs, () => crypto.randomUUID().replace(/-/g, "").slice(0, 16));
    if (!data.nodes.length) { toast.error("W tym pliku nie ma kart kanwy", { description: "Wybierz plik .canvas z Obsidiana albo z NOTKI." }); return; }
    pick(createCanvas(yjsStore.doc, file.name.replace(/\.canvas$/i, ""), data));
    const linked = data.nodes.filter((n) => n.type === "note").length;
    toast.success(`Wczytano kanwę: ${data.nodes.length} kart`, { description: linked ? `${linked} połączonych z notatkami po tytule.` : "Żadna karta nie pasuje tytułem do notatki — pliki są kartami z tekstem." });
  }

  return (
    <Tabs value={current?.id ?? ""} onValueChange={pick} className="flex min-h-[calc(100dvh-14rem)] flex-col gap-3" data-testid="canvas-view">
      <div className="flex flex-wrap items-center gap-2">
        <TabsList variant="plain" aria-label="Kanwy" className="flex min-w-0 flex-wrap gap-1">
          {list.map((c) => (
            <TabsTrigger key={c.id} value={c.id} variant="plain"
              className={cn("rounded-field border px-3 py-1.5 text-sm coarse:min-h-11", c.id === current?.id ? "border-primary/40 bg-card font-semibold text-primary-ink shadow-elevation-1" : "border-transparent text-muted-foreground hover:text-foreground")}>
              {c.name}
            </TabsTrigger>
          ))}
        </TabsList>
        {list.length > 0 && <Button size="sm" variant="outline" onClick={create}><Plus aria-hidden />Nowa kanwa</Button>}
        <Button size="sm" variant="ghost" onClick={() => fileRef.current?.click()}><Upload aria-hidden />Wczytaj .canvas</Button>
        <input ref={fileRef} type="file" accept=".canvas,application/json" className="hidden" aria-hidden tabIndex={-1}
          onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void importFile(f); }} />
      </div>

      {current ? (
        <TabsContent value={current.id} className="mt-0 flex min-h-0 flex-1 flex-col gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {renaming ? (
              <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); const v = new FormData(e.currentTarget).get("name"); renameCanvas(yjsStore.doc, current.id, String(v ?? "")); setRenaming(false); }}>
                <Input name="name" autoFocus defaultValue={current.name} aria-label="Nazwa kanwy" className="h-9 w-56" />
                <Button size="sm" type="submit">Zapisz nazwę</Button>
              </form>
            ) : null}
            {!renaming && <Button size="sm" variant="ghost" onClick={() => setRenaming(true)}><Pencil aria-hidden />Zmień nazwę</Button>}
            <Button size="sm" variant="ghost" onClick={exportCurrent}><Download aria-hidden />Zapisz .canvas</Button>
            <Button size="sm" variant="ghost" onClick={exportPng}><ImageIcon aria-hidden />Zapisz PNG</Button>
            {confirmDelete ? (
              <>
                <Button size="sm" variant="destructive" onClick={() => { deleteCanvas(yjsStore.doc, current.id); setConfirmDelete(false); setChosen(null); toast("Kanwa usunięta. Notatki zostały nietknięte."); }}>Usuń kanwę „{current.name}”</Button>
                <Button size="sm" variant="ghost" onClick={() => setConfirmDelete(false)}>Zostaw</Button>
              </>
            ) : (
              <Button size="sm" variant="ghost" onClick={() => setConfirmDelete(true)}><Trash2 aria-hidden />Usuń</Button>
            )}
          </div>
          <CanvasBoard key={current.id} canvasId={current.id} notes={notes} onOpenNote={onOpenNote} />
        </TabsContent>
      ) : (
        <div className="grid flex-1 place-items-center rounded-card border border-dashed border-border p-8 text-center">
          <div className="max-w-sm space-y-3">
            <p className="font-display text-lg font-semibold">Kanwa to kartka na układanie myśli</p>
            <p className="ui-hint">Rozłóż notatki obok siebie, połącz je strzałkami, zbierz w grupy — np. kolejność prac na budowie albo plan wyjazdu. Plik .canvas otworzysz też w Obsidianie.</p>
            <Button onClick={create}><Plus aria-hidden />Nowa kanwa</Button>
          </div>
        </div>
      )}
    </Tabs>
  );
}
