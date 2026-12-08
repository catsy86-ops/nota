import { toast } from "@/lib/notify";
import { sameOriginFetch } from "@/lib/net/endpoints";

/**
 * PDF-y Pracy bez sieci (plan Pracy 2026-12-08, P0.1). Kod PDF (jsPDF, `pdfWriter`, protokół, raport, wycena) i czcionki
 * `protokol-*.ttf` są poza precache (budżet), więc bez wyprzedzającego pobrania pierwszy PDF w piwnicy kończył się błędem.
 * Po wejściu do Pracy, w wolnej chwili i tylko z siecią, pobieramy je raz na sesję — Service Worker odkłada je do
 * `static-assets` i `pdf-fonts` (CacheFirst), więc następne użycie działa offline.
 */
let started = false;

export function prefetchPdfWhenIdle(): void {
  if (started || typeof window === "undefined") return;
  if (navigator.onLine === false) return;
  const saveData = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true;
  if (saveData) return;
  started = true;
  const run = () => {
    const parts: Promise<unknown>[] = [
      import("jspdf"),
      import("@/lib/study/pdfWriter"),
      import("@/lib/study/handoverPdf"),
      import("@/lib/study/reportPdf"),
      import("@/lib/study/jobPdf"),
      ...["regular", "bold"].map((w) => sameOriginFetch(`/fonts/protokol-${w}.ttf`)),
    ];
    // Nieudane pobranie (zerwana sieć) — następne wejście do Pracy w tej sesji spróbuje znowu.
    void Promise.all(parts).catch(() => { started = false; });
  };
  if (typeof window.requestIdleCallback === "function") window.requestIdleCallback(run, { timeout: 8000 });
  else window.setTimeout(run, 3000);
}

/** Błąd PDF z przyczyną: bez sieci mówi, co zrobić, zamiast ogólnego „nie udało się”. */
export function pdfFailed(title: string): void {
  toast.error(title, navigator.onLine === false
    ? { description: "Brak sieci, a tego PDF-u nie było jeszcze na telefonie. Połącz się raz z internetem i spróbuj ponownie — potem zadziała też bez sieci." }
    : { description: "Spróbuj ponownie za chwilę." });
}
