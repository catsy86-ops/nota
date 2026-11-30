import type { GcKeep } from "@/lib/imageStore";
import { SKARBIEC } from "@/lib/storage/names";
import { isVaultRecord } from "@/lib/vaultFiles";
import { VAULT_ORPHAN_HOLD_MS, readOrphans } from "@/lib/vaultBlobRefs";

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
export function planVaultGc(view: VaultGcView, prev: Readonly<Record<string, number>>, now: number, has: (hash: string) => boolean, onNewOrphan?: (orphans: Record<string, number>) => void): VaultGcPlan {
  if (!view.mayDelete) {
    // Przegląd K6.2, M-2: typ rekordu może zmienić peer albo import, więc przy nieznanych manifestach chroni też
    // jawna lista (najgorzej: pliki leżą dłużej) — i bloby skarbca nie zawyżają bezpiecznika odśmiecania.
    return { used: new Set([...view.manifestRefs, ...view.listedRefs]), keep: (_h, rec) => isVaultRecord(rec), orphans: { ...prev } };
  }
  const orphans: Record<string, number> = {};
  let count = 0; // liczba kluczy `orphans` — bez `Object.keys` przy każdym blobie
  const held = new Set<string>();
  // Sieroty z jawnej listy i te wykryte wcześniej poza nią (przegląd poprawek K7, L-3) — dopóki są w magazynie.
  for (const h of new Set([...view.listedRefs, ...Object.keys(prev)])) {
    if (view.manifestRefs.has(h) || !has(h)) continue;
    if (count >= MAX_ORPHANS) break;
    const first = Number.isSafeInteger(prev[h]) && prev[h] <= now ? prev[h] : now;
    orphans[h] = first;
    count++;
    if (now - first < VAULT_ORPHAN_HOLD_MS) held.add(h);
  }
  const keep = (h: string, rec: Parameters<typeof isVaultRecord>[0]): boolean => {
    if (!isVaultRecord(rec)) return false;
    if (held.has(h)) return true;
    if (h in orphans) return false;
    // Przegląd poprawek K7, L-3: blob skarbca bez wpisu w manifeście i bez jawnej listy (ktoś ją wyczyścił, podstawił
    // starszy żeton) — 30 dni od pierwszego wykrycia na tym urządzeniu, nie od dodania pliku.
    if (count >= MAX_ORPHANS) return true;
    orphans[h] = now;
    count++;
    held.add(h);
    onNewOrphan?.(orphans);
    return true;
  };
  return { used: new Set(view.manifestRefs), keep, orphans };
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
  // Nowe sieroty z przebiegu: jeden zapis po pętli odśmiecania, nie cała mapa przy każdej (przegląd 2026-11-30).
  // Utracony zapis (zamknięta karta) tylko przesuwa „pierwsze wykrycie” na następny przebieg — dłuższa ochrona.
  let pending = false;
  const writeLater = (o: Record<string, number>) => {
    if (pending) return;
    pending = true;
    setTimeout(() => { pending = false; writeOrphans(o); }, 0);
  };
  const plan = planVaultGc(privateNotes.vaultGcView(), readOrphans(), now, (h) => yjsStore.images.has(h), writeLater);
  writeOrphans(plan.orphans);
  return { used: plan.used, keep: plan.keep };
}
