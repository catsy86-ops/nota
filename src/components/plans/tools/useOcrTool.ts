import { useEffect, useState } from "react";
import { toast } from "sonner";
import { imageStore } from "@/lib/imageStore";
import { interpretOcrText, OCR_SURE } from "@/lib/plans/diameters";
import { checkStoredPlanImage } from "@/lib/plans/imageSniff";
import type { AnalysisProject, DetectedText } from "@/lib/plans/model";
import { newPlanId, savePlanEntity, stopPlansCapture } from "@/lib/plans/plansStore";
import { overlapRatio } from "@/lib/plans/tiles";
import type { OcrProposal, OcrRun } from "../OcrPanel";
import { removeWithUndo } from "./removeWithUndo";

const rect = (b: readonly [number, number, number, number]) => ({ x: b[0], y: b[1], w: b[2], h: b[3] });
const LABEL = { download: "Pobieram silnik OCR…", start: "Uruchamiam silnik OCR…", recognize: "Odczytuję opisy" } as const;

/**
 * Opisy z planu (faza 4): rozpoznawanie na urządzeniu, propozycje do sprawdzenia (żyją tylko tutaj) i zatwierdzone
 * opisy w analizie (`t␁`). Wyjście z edytora przerywa rozpoznawanie.
 */
export function useOcrTool(project: AnalysisProject, texts: readonly DetectedText[]) {
  const pid = project.id;
  const [proposals, setProposals] = useState<OcrProposal[]>([]);
  const [run, setRun] = useState<OcrRun>({ state: "idle" });
  /** Czy silnik jest już pobrany (do komunikatu o pierwszym pobraniu); `null` — jeszcze nie wiadomo. */
  const [engineCached, setEngineCached] = useState<boolean | null>(null);

  useEffect(() => {
    let on = true;
    void import("@/lib/plans/ocr/ocrClient").then((m) => m.engineReady()).then((r) => { if (on) setEngineCached(r); }).catch(() => {});
    return () => {
      on = false;
      void import("@/lib/plans/ocr/ocrClient").then((m) => m.cancelOcr()).catch(() => {});
    };
  }, []);

  async function start() {
    setRun({ state: "running", label: "Przygotowuję…", value: 0 });
    try {
      // Kopia robocza (lżejsza), a bez niej (albo z bajtami niezgodnymi z analizą) oryginał — zawsze po sprawdzeniu (W2).
      const work = project.work && await imageStore.get(project.work.ref);
      const rec = work && checkStoredPlanImage(work.bytes, project.work) ? work : await imageStore.get(project.image.ref);
      if (!rec) throw new Error("Obrazu planu nie ma na tym urządzeniu.");
      if (!checkStoredPlanImage(rec.bytes, rec === work ? project.work : project.image)) throw new Error("Obraz planu na tym urządzeniu jest uszkodzony albo niezgodny z analizą.");
      const { recognizePlan } = await import("@/lib/plans/ocr/ocrClient");
      const lines = await recognizePlan(new Blob([rec.bytes], { type: rec.type }), project.image.w, (p) =>
        setRun({ state: "running", label: p.detail ? `${LABEL[p.stage]} — ${p.detail}` : LABEL[p.stage], value: p.value }));
      setEngineCached(true);
      // Tylko napisy, które coś znaczą dla zestawienia, i nie te już zatwierdzone w tym samym miejscu.
      const next = lines
        .filter((l) => interpretOcrText(l.raw))
        .map((l): OcrProposal => ({ id: newPlanId("text"), raw: l.raw, text: l.raw, box: [l.box.x, l.box.y, l.box.w, l.box.h], confidence: l.confidence }))
        .filter((p) => !texts.some((t) => overlapRatio(rect(t.box), rect(p.box)) > 0.5));
      setProposals(next);
      setRun({ state: "idle" });
      toast.success(next.length ? `Odczytano ${next.length} opisów do sprawdzenia` : "Nie znaleziono średnic ani oznaczeń — sprawdź, czy plan jest wyraźny");
    } catch (e) {
      if ((e as Error).name === "OcrCancelled" || (e as Error).message.startsWith("Przerwano")) { setRun({ state: "idle" }); return; }
      setRun({ state: "error", message: (e as Error).message || "Rozpoznawanie się nie udało." });
    }
  }

  const cancel = () => { void import("@/lib/plans/ocr/ocrClient").then((m) => m.cancelOcr()); setRun({ state: "idle" }); };

  const toText = (p: OcrProposal): DetectedText => ({ id: p.id, raw: p.raw, text: p.text.trim(), box: p.box, confidence: p.confidence, verified: true, at: Date.now() });
  const accept = (p: OcrProposal) => {
    stopPlansCapture();
    if (savePlanEntity("t", pid, toText(p))) setProposals((list) => list.filter((x) => x.id !== p.id));
  };
  const acceptSure = () => {
    stopPlansCapture();
    const sure = proposals.filter((p) => p.confidence >= OCR_SURE && interpretOcrText(p.text));
    for (const p of sure) savePlanEntity("t", pid, toText(p));
    setProposals((list) => list.filter((x) => !sure.includes(x)));
  };
  const edit = (id: string, text: string) => setProposals((l) => l.map((p) => (p.id === id ? { ...p, text } : p)));
  const reject = (id: string) => setProposals((l) => l.filter((p) => p.id !== id));
  const removeText = (id: string) => removeWithUndo("t", pid, id, "Usunięto opis");

  return { run, engineCached, proposals, start, cancel, accept, acceptSure, edit, reject, removeText };
}
