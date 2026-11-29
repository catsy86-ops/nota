import type { GcKeep } from "@/lib/imageStore";
import { SKARBIEC } from "@/lib/storage/names";
import { VAULT_ORPHAN_HOLD_MS, isVaultRecord } from "@/lib/vaultFiles";

/**
 * Odśmiecanie zaszyfrowanych plików skarbca (plan Skarbca — krypto, §4.2, K6.2).
 *
 * `vaultBlobs` jest jawne i niezaufane, a o kasowaniu nie może decydować pole, które każdy z kodem synchronizacji
 * może wyczyścić albo zapchać. Dlatego blob skarbca (typ rekordu `VAULT_BLOB_MIME` i nagłówek `NV1`) jest usuwany
 * wyłącznie przy odblokowanym skarbcu, gdy wszystkie notatki prywatne są odszyfrowane, `failed` jest puste,
 * blob nie występuje w żadnym odszyfrowanym manifeście (także w koszu) i minęła zwykła karencja. Blob wymieniony
 * w `vaultBlobs`, ale nieobecny w manifeście („plik bez opisu”), jest trzymany 30 dni od pierwszego wykrycia na tym
 * urządzeniu. Zwykłe odwołania (`referencedImages`) chronią rekord niezależnie od nagłówka.
 */

/** Stan skarbca potrzebny odśmiecaniu (`privateNotes.vaultGcView()`). */
export interface VaultGcView {
  /** Odblokowane, bez blokady i zmiany hasła w toku, wszystkie notatki prywatne odszyfrowane, `failed` puste. */
  mayDelete: boolean;
  /** Bloby z surowych manifestów odszyfrowanych notatek — używane. */
  manifestRefs: Set<string>;
  /** Jawne `vaultBlobs` notatek prywatnych. */
  listedRefs: Set<string>;
}

export interface VaultGcPlan {
  /** Dołączyć do listy używanych. */
  used: Set<string>;
  keep: GcKeep;
  /** Nowa mapa „plik bez opisu” → data pierwszego wykrycia. */
  orphans: Record<string, number>;
}

const MAX_ORPHANS = 2000;

/**
 * Czysta reguła: `has` — czy blob jest w magazynie (sieroty spoza magazynu nie zajmują mapy, więc lista podrzuconych
 * identyfikatorów jej nie zapcha). Przy `mayDelete = false` mapa zostaje bez zmian, a każdy blob skarbca jest chroniony.
 */
export function planVaultGc(view: VaultGcView, prev: Readonly<Record<string, number>>, now: number, has: (hash: string) => boolean): VaultGcPlan {
  if (!view.mayDelete) {
    // Przegląd K6.2, M-2: typ rekordu może zmienić peer albo import, więc przy nieznanych manifestach chroni też
    // jawna lista (najgorzej: pliki leżą dłużej) — i bloby skarbca nie zawyżają bezpiecznika odśmiecania.
    return { used: new Set([...view.manifestRefs, ...view.listedRefs]), keep: (_h, rec) => isVaultRecord(rec), orphans: { ...prev } };
  }
  const orphans: Record<string, number> = {};
  const held = new Set<string>();
  for (const h of view.listedRefs) {
    if (view.manifestRefs.has(h) || !has(h)) continue;
    if (Object.keys(orphans).length >= MAX_ORPHANS) break;
    const first = Number.isSafeInteger(prev[h]) && prev[h] <= now ? prev[h] : now;
    orphans[h] = first;
    if (now - first < VAULT_ORPHAN_HOLD_MS) held.add(h);
  }
  return { used: new Set(view.manifestRefs), keep: (h, rec) => isVaultRecord(rec) && held.has(h), orphans };
}

function readOrphans(): Record<string, number> {
  try {
    const raw = JSON.parse(localStorage.getItem(SKARBIEC.orphanBlobs) ?? "{}") as unknown;
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(raw)) if (/^[0-9a-f]{64}$/.test(k) && Number.isSafeInteger(v)) out[k] = v as number;
    return out;
  } catch { return {}; }
}

function writeOrphans(o: Record<string, number>): void {
  try {
    if (Object.keys(o).length) localStorage.setItem(SKARBIEC.orphanBlobs, JSON.stringify(o));
    else localStorage.removeItem(SKARBIEC.orphanBlobs);
  } catch { /* bez miejsca: następny przebieg policzy od nowa (krócej chroni, nie kasuje używanych) */ }
}

/**
 * Plan dla bieżącego przebiegu odśmiecania: stan skarbca z `privateNotes`, mapa sierot z `localStorage` (zapisywana
 * od razu). Ładowane leniwie przez odśmiecanie, żeby nie ciągnąć skarbca do ścieżki startowej.
 */
export async function vaultGcForRun(now = Date.now()): Promise<Pick<VaultGcPlan, "used" | "keep">> {
  const [{ privateNotes }, { yjsStore }] = await Promise.all([import("@/lib/privateNotes"), import("@/lib/yjsStore")]);
  const plan = planVaultGc(privateNotes.vaultGcView(), readOrphans(), now, (h) => yjsStore.images.has(h));
  writeOrphans(plan.orphans);
  return { used: plan.used, keep: plan.keep };
}

/**
 * Sieroty, których 30 dni minęło — posiadacz klucza usuwa je z `vaultBlobs` przy zapisie (przegląd K6.2, M-1), żeby
 * lista nie rosła bez końca. Sam blob kasuje dopiero odśmiecanie.
 */
export function expiredOrphans(now = Date.now()): Set<string> {
  const out = new Set<string>();
  for (const [h, first] of Object.entries(readOrphans())) if (now - first >= VAULT_ORPHAN_HOLD_MS) out.add(h);
  return out;
}
