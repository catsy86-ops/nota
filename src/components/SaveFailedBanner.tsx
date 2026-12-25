import { useState } from "react";
import { Download, RotateCcw, TriangleAlert, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { logDiag } from "@/lib/diagnostics";

/**
 * Zapis na dysk nie działa, więc zmiany są tylko w tej karcie. Kopia najpierw, bo odświeżenie je zgubi. „Zwiń” zostawia
 * pigułkę w tym samym miejscu: baner zasłaniałby przyciski arkuszy, a błąd bywa do końca pracy z kartą.
 */
export function SaveFailedBanner({ onCollapse }: { onCollapse: () => void }) {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  const backup = async () => {
    setBusy(true);
    setNote(null);
    try {
      setNote((await (await import("@/lib/emergencyBackup")).saveEmergencyBackup()).text);
    } catch (err) {
      logDiag("error", "backup", "kopia z banera zapisu", err);
      setNote("Nie udało się zrobić kopii. Nie zamykaj aplikacji i spróbuj jeszcze raz.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section
      aria-label="Zmiany się nie zapisują"
      data-testid="save-failed-banner"
      className="glass-strong fixed bottom-24 left-1/2 z-modal w-[min(92vw,26rem)] -translate-x-1/2 rounded-2xl border border-destructive/50 p-3 text-sm shadow-elevation-3 lg:bottom-6"
    >
      <div className="flex items-start gap-2">
        <TriangleAlert className="mt-0.5 size-4 shrink-0 text-destructive-ink" aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="font-semibold">Zmiany się nie zapisują</p>
          <p className="text-muted-foreground">Są tylko w otwartej aplikacji. Najpierw pobierz kopię, potem odśwież.</p>
        </div>
        <Button variant="ghost" size="icon" className="-mr-1 -mt-1 shrink-0" aria-label="Zwiń" onClick={onCollapse}><X className="size-4" aria-hidden /></Button>
      </div>
      <div className="mt-2 flex flex-wrap gap-2">
        <Button size="sm" className="coarse:min-h-11" disabled={busy} onClick={() => void backup()}>
          <Download className="size-4" aria-hidden /> {busy ? "Robię kopię…" : "Pobierz kopię"}
        </Button>
        <Button size="sm" variant="outline" className="coarse:min-h-11" onClick={() => window.location.reload()}>
          <RotateCcw className="size-4" aria-hidden /> Odśwież
        </Button>
      </div>
      <p role="status" className="mt-2 text-muted-foreground empty:hidden">{note}</p>
    </section>
  );
}
