import { imageStore } from "@/lib/imageStore";
import { checkStoredPlanImage } from "./imageSniff";
import type { AnalysisProject } from "./model";

/** To, czego dekoder potrzebuje z `PlanImage`: klucz bajtów i wymiary z analizy (do sprawdzenia przed dekodowaniem). */
export type PlanImageRef = { ref: string; w: number; h: number };

/**
 * Bitmapa obrazu planu — dopiero po sprawdzeniu bajtów (`checkStoredPlanImage`, W2: bez bomb dekompresji z bajtów od
 * innego urządzenia albo z kopii). `null` — bajtów nie ma na urządzeniu, `"bad"` — niezgodne z analizą albo nie dały się
 * zdekodować. Wspólne dla płótna edytora (P2) i wyszukiwania tras.
 */
export async function decodePlanImage(image: PlanImageRef): Promise<ImageBitmap | null | "bad"> {
  const rec = await imageStore.get(image.ref);
  if (!rec) return null;
  if (!checkStoredPlanImage(rec.bytes, image)) return "bad";
  try {
    return await createImageBitmap(new Blob([rec.bytes], { type: rec.type }));
  } catch {
    return "bad";
  }
}

/** Kopia robocza (lżejsza), a bez niej albo z jej bajtami brakującymi lub złymi — oryginał. */
export async function decodePlanBase(project: AnalysisProject): Promise<ImageBitmap | null | "bad"> {
  const work = project.work ? await decodePlanImage(project.work) : null;
  return work instanceof ImageBitmap ? work : decodePlanImage(project.image);
}
