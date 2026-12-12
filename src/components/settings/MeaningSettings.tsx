import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { BrainCircuit } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { cardVariant } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { pluralPl } from "@/lib/plural";
import { MODEL_TOTAL_BYTES } from "@/lib/ai/model";
import { deleteEmbeddings, deleteModel, downloadModel, isModelReady, type DownloadProgress } from "@/lib/ai/modelCache";
import { AI_MODEL_EVENT } from "@/lib/ai/modelEvents";
import { setFeature } from "@/lib/featureFlags";
import { meaningStatus, SLOW_MS_PER_PASSAGE, stopMeaning, subscribeMeaning, type MeaningStatus } from "@/lib/ai/meaningIndex";

const mb = (b: number) => `${Math.round(b / 1_000_000)} MB`;

/** Jedno zdanie o stanie indeksu. */
function phaseLabel(s: MeaningStatus): string {
  switch (s.phase) {
    case "loading": return "Wczytuję model…";
    case "indexing": return `Indeksuję notatki: ${s.done} z ${s.total}. Działa w tle, możesz korzystać z aplikacji.`;
    case "ready": return `Gotowe: ${s.total} ${pluralPl(s.total, ["notatka", "notatki", "notatek"])} w indeksie.`;
    case "error": return `Nie działa: ${s.error ?? "nieznany błąd"}`;
    default: return "Model pobrany.";
  }
}

/**
 * Faza 9: pobranie, stan indeksu i usunięcie modelu. Przy wyłączonej fladze (`enabled` = false) zostaje tylko
 * „Usuń model”, gdy model leży na urządzeniu — wyłączenie funkcji nie może zostawić 150 MB bez sposobu na usunięcie.
 */
export function MeaningSettings({ enabled = true }: { enabled?: boolean }) {
  const [ready, setReady] = useState<boolean | null>(null);
  const [progress, setProgress] = useState<DownloadProgress | null>(null);
  const abort = useRef<AbortController | null>(null);
  const status = useSyncExternalStore(subscribeMeaning, meaningStatus, meaningStatus);

  useEffect(() => {
    let alive = true;
    const check = () => void isModelReady().then((r) => { if (alive) setReady(r); });
    check();
    window.addEventListener(AI_MODEL_EVENT, check);
    return () => { alive = false; window.removeEventListener(AI_MODEL_EVENT, check); abort.current?.abort(); };
  }, []);

  async function handleDownload() {
    const ctl = new AbortController();
    abort.current = ctl;
    setProgress({ loaded: 0, total: MODEL_TOTAL_BYTES });
    try {
      await downloadModel(setProgress, ctl.signal);
      toast.success("Model pobrany — notatki indeksują się w tle");
      window.dispatchEvent(new Event(AI_MODEL_EVENT));
    } catch (e) {
      if (!ctl.signal.aborted) toast.error("Nie udało się pobrać modelu", { description: e instanceof Error ? e.message : String(e) });
    } finally {
      abort.current = null;
      setProgress(null);
    }
  }

  async function handleDelete() {
    stopMeaning();
    await deleteModel();
    await deleteEmbeddings();
    window.dispatchEvent(new Event(AI_MODEL_EVENT));
    toast("Model usunięty z tego urządzenia");
  }

  if (!enabled) {
    if (!ready) return null;
    return (
      <div className={cn(cardVariant("inset"), "p-3 text-xs space-y-2")} data-testid="meaning-model">
        <p className="text-foreground">Model szukania po znaczeniu (ok. {mb(MODEL_TOTAL_BYTES)}) nadal leży na tym urządzeniu.</p>
        <Button size="sm" variant="ghost" onClick={() => void handleDelete()} className="w-full">Usuń model z urządzenia</Button>
      </div>
    );
  }

  const slow = status.msPerPassage !== null && status.msPerPassage > SLOW_MS_PER_PASSAGE;
  const pct = progress ? Math.round((progress.loaded / progress.total) * 100) : 0;

  return (
    <div className={cn(cardVariant("inset"), "p-3 text-xs space-y-2")} data-testid="meaning-model">
      <div className="flex items-start gap-2">
        <BrainCircuit className="size-4 text-muted-foreground shrink-0 mt-0.5" aria-hidden />
        <p className="text-foreground">
          Model językowy liczy się na tym urządzeniu. Treść notatek nie wychodzi do internetu, a notatki prywatne są pomijane.
          {ready === false && !progress && ` Model pobierasz raz z serwisu huggingface.co (widzi on tylko adres IP, nie notatki): ok. ${mb(MODEL_TOTAL_BYTES)}, najlepiej przez Wi-Fi.`}
        </p>
      </div>
      {ready === false && !progress && (
        <Button size="sm" onClick={() => void handleDownload()} className="w-full">Pobierz model ({mb(MODEL_TOTAL_BYTES)})</Button>
      )}
      {progress && (
        <div className="space-y-1.5">
          <Progress value={pct} aria-label="Pobieranie modelu" />
          <div className="flex items-center justify-between gap-2">
            <span className="text-muted-foreground" role="status">Pobieram… {mb(progress.loaded)} z {mb(progress.total)} ({pct}%)</span>
            <Button size="sm" variant="ghost" onClick={() => abort.current?.abort()}>Przerwij</Button>
          </div>
        </div>
      )}
      {ready && (
        <>
          <p className="text-muted-foreground" role="status">
            {phaseLabel(status)}
          </p>
          {slow && (
            <div className="rounded-field bg-warning/10 p-2 text-foreground" data-testid="meaning-slow">
              To urządzenie liczy wolno (ok. {Math.round(status.msPerPassage! / 100) / 10} s na fragment notatki). Indeks dużej liczby notatek może trwać długo i zużywać baterię.
              <Button size="sm" variant="outline" className="mt-2 w-full" onClick={() => setFeature("meaningSearch", false)}>Wyłącz szukanie po znaczeniu</Button>
            </div>
          )}
          <Button size="sm" variant="ghost" onClick={() => void handleDelete()} className="w-full">Usuń model z urządzenia</Button>
        </>
      )}
    </div>
  );
}
