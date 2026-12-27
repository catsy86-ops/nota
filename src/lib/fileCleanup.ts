import { yjsStore } from "@/lib/yjsStore";
import { GC_LOCK, withExclusiveLock } from "@/lib/tabLock";
import { logDiag } from "@/lib/diagnostics";
import type { GcKeep } from "@/lib/imageStore";

/**
 * Z-6.6: ręczne sprzątanie plików bez odwołania (Ustawienia → Kopia i dane). Automatyczne odśmiecanie po starcie
 * (`useNotes`) ma bezpiecznik: gdy większość magazynu wygląda na nieużywaną, nie usuwa nic — śmieci zostawały wtedy
 * na stałe. Tu użytkownik widzi liczbę i rozmiar, potwierdza, a bezpiecznik jest pomijany. Karencja (7 dni) zostaje.
 * Lista używanych — ta sama co w odśmiecaniu: obrazy i załączniki notatek, zdjęcia dziennika, plany, dowody długów,
 * a bloby plików skarbca według reguły z `vaultBlobGc.ts` (K6.2).
 * Rzuca, gdy baza nie wczytała się z dysku: lista używanych z pustego dokumentu skazałaby wszystkie zdjęcia.
 */
export async function gcInputs(now = Date.now()): Promise<{ used: Set<string>; keep: GcKeep }> {
  const [{ journalImageRefs }, { vaultGcForRun }] = await Promise.all([import("@/lib/study/images"), import("@/lib/vaultBlobGc")]);
  const vault = await vaultGcForRun(now);
  await yjsStore.ready();
  if (!yjsStore.loadedFromDisk()) throw new Error("Dane nie wczytały się z dysku");
  return { used: new Set<string>([...yjsStore.referencedImages(), ...journalImageRefs(), ...vault.used]), keep: vault.keep };
}

/**
 * Wpisy z budowy leżące w koszu ponad 30 dni znikają na dobre (automatyczne sprzątanie po starcie, `useNotes`).
 * Błąd nie wstrzymuje odśmiecania: wpis zostaje w koszu razem ze zdjęciami do następnego razu.
 */
export async function purgeWorkTrash(now: number): Promise<void> {
  try {
    await (await import("@/lib/study/journalTrash")).purgeJournalTrash(now);
  } catch (err) { logDiag("warn", "fileCleanup", "journal trash purge failed", err); }
}

export async function scanUnusedFiles(): Promise<{ count: number; bytes: number }> {
  await yjsStore.ready();
  const { used, keep } = await gcInputs();
  return yjsStore.images.unusedFiles(used, Date.now(), undefined, keep);
}

/** Usuwa nieużywane pliki starsze niż karencja; zwraca liczbę usuniętych. Jedna karta naraz (`GC_LOCK`). */
export async function removeUnusedFiles(): Promise<number> {
  await yjsStore.ready();
  return withExclusiveLock(GC_LOCK, async () => {
    const { used, keep } = await gcInputs();
    return yjsStore.images.collectGarbage(used, Date.now(), undefined, { force: true, keep });
  });
}
