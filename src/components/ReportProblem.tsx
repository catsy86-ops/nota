import { useId, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { reportFile, sendReport } from "@/lib/problemReport";

/**
 * „Zgłoś problem” w „O aplikacji” (krok 4.9): opis własnymi słowami i raport diagnostyczny w jednym pliku.
 * Aplikacja niczego nie wysyła sama: pokazuje całą treść, a odbiorcę wybiera się w arkuszu udostępniania telefonu.
 */
export function ReportProblem() {
  const id = useId();
  const [diag, setDiag] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [text, setText] = useState("");

  async function start() {
    setBusy(true);
    try {
      setDiag(await import("@/lib/diagnosticsReport").then((m) => m.collectDiagReport()));
    } catch {
      toast.error("Nie udało się przygotować raportu");
    } finally {
      setBusy(false);
    }
  }

  async function send() {
    if (diag === null) return;
    setBusy(true);
    const result = await sendReport(reportFile(text, diag));
    setBusy(false);
    if (result === "failed") toast.error("Nie udało się zapisać raportu");
    else if (result === "saved") toast.success("Raport zapisany", { description: "Znajdziesz go w pobranych plikach. Wyślij go autorowi aplikacji." });
  }

  if (diag === null) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="ui-hint min-w-0 flex-1 basis-48">Coś nie działa? Opisz to, a aplikacja dołączy raport bez treści notatek.</p>
        <Button size="sm" variant="outline" disabled={busy} onClick={() => void start()} className="coarse:h-11">Zgłoś problem</Button>
      </div>
    );
  }
  return (
    <div className="space-y-3" data-testid="report-problem">
      <div className="space-y-1.5">
        <label htmlFor={id} className="ui-hint">Co się stało?</label>
        <textarea id={id} autoFocus rows={3} value={text} onChange={(e) => setText(e.target.value)} placeholder="Np. po zapisaniu wpisu zniknęło zdjęcie"
          className="block w-full rounded-field border border-input bg-background px-3 py-2 text-sm outline-hidden focus-visible:ring-2 focus-visible:ring-ring" />
      </div>
      <details className="rounded-field border border-border/60 px-3">
        <summary className="cursor-pointer py-2.5 text-sm outline-hidden focus-visible:ring-2 focus-visible:ring-ring coarse:min-h-11">Zobacz, co jest w raporcie</summary>
        <pre tabIndex={0} aria-label="Treść raportu" className="mb-3 max-h-48 overflow-auto whitespace-pre-wrap break-words text-xs text-muted-foreground outline-hidden focus-visible:ring-2 focus-visible:ring-ring">{diag}</pre>
      </details>
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" disabled={busy || !text.trim()} onClick={() => void send()} className="coarse:h-11">Wyślij raport</Button>
        <Button size="sm" variant="ghost" onClick={() => { setDiag(null); setText(""); }} className="coarse:h-11">Anuluj</Button>
      </div>
      <p className="ui-hint">Nic nie wysyła się samo. Na telefonie wybierzesz odbiorcę, na komputerze zapisze się plik.</p>
    </div>
  );
}
