import { fitWithin, hasTooManyPixels } from "@/lib/imagePrepare";
import { PAPER } from "@/lib/paint/colors";
import { createPersistedStore } from "@/lib/persistedStore";
import { PRACA } from "@/lib/storage/names";

/**
 * Logo firmy na górze dokumentów PDF. Trzymane na urządzeniu jak nazwa firmy i wchodzi do kopii wśród ustawień, dlatego
 * jest małe: zawsze JPEG na białym tle, przerysowany przez płótno, więc bez danych aparatu. Pusty napis = bez logo.
 */
const LOGO_MAX_PX = 600;
/** Limit zapisu w znakach: logo 600 px ma zwykle poniżej 100 tys., a cały `localStorage` ok. 5 mln. */
export const LOGO_MAX_CHARS = 300_000;
const LOGO_URL = /^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+={0,2}$/;

/** Zapis z kopii albo innej karty: tylko JPEG w limicie. JPEG trafia do PDF bajt w bajt, bez rozpakowywania. */
export const cleanLogo = (v: unknown): string => (typeof v === "string" && v.length <= LOGO_MAX_CHARS && LOGO_URL.test(v) ? v : "");

const logoStore = createPersistedStore<string>(PRACA.companyLogo, "", { merge: (_def, stored) => cleanLogo(stored) });

export const getCompanyLogo = () => logoStore.get();
export const useCompanyLogo = () => logoStore.use();

/** Zapisuje logo (pusty napis usuwa). `false` = nie weszło do pamięci urządzenia; zostaje poprzednie. */
export function setCompanyLogo(url: string): boolean {
  const prev = logoStore.get();
  const next = cleanLogo(url);
  if (url && !next) return false;
  logoStore.set(next);
  if (logoStore.saved() === next) return true;
  logoStore.set(prev);
  return false;
}

/** Plik z telefonu → małe logo. `null` = nie da się go otworzyć albo ma za dużo pikseli. */
export async function logoFromFile(file: Blob): Promise<string | null> {
  if (await hasTooManyPixels(file)) return null;
  let bitmap: ImageBitmap;
  try { bitmap = await createImageBitmap(file); } catch { return null; }
  try {
    const { width, height } = fitWithin(bitmap.width, bitmap.height, LOGO_MAX_PX);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    // Przezroczyste tło logo ma być białe jak kartka, nie czarne.
    ctx.fillStyle = PAPER;
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(bitmap, 0, 0, width, height);
    return cleanLogo(canvas.toDataURL("image/jpeg", 0.9)) || null;
  } finally {
    bitmap.close();
  }
}
