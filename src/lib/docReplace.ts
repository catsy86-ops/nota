import { announceDocReplace, writeReplaceIntent, type ReplaceIntent } from "@/lib/docReplaceCore";
import { readSnapshotFile, saveBeforeReplace } from "@/lib/dailySnapshot";
import { compareSnapshot, exposedNotes } from "@/lib/snapshotRestore";
import { readSeenPrivate } from "@/lib/private/traces";
import { privateNotes } from "@/lib/privateNotes";
import { readDocState, yjsStore } from "@/lib/yjsStore";
import { mergeCurrentVault } from "@/lib/yjs/docFile";
import { forgetPairing, getSyncState } from "@/lib/yjsSync";
import { clearRelayState } from "@/lib/sync/relayRuntime";

/**
 * Zlecenie wymiany całego dokumentu — ścieżka awaryjna (Z-16.1B, `docs-zrobione/plan-dane-lokalne.md` §1.6), część przed
 * przeładowaniem. Sama wymiana dzieje się przy następnym starcie (`docReplaceCore.performDocReplace`).
 */

export interface ReplaceDeps {
  /** Czy kopia pokaże jawnie notatki, które dziś są w zablokowanym skarbcu — wtedy wymiana nie rusza. */
  exposesPrivate?: (file: string) => Promise<boolean>;
  /** Kopia z obecnym skarbcem i bez notatek, które stały się prywatne; zwraca `ref` nowego pliku. */
  withCurrentVault?: (file: string) => Promise<string>;
  /** Kopia bieżącego stanu poza rotacją; rzuca, gdy się nie udała. */
  saveBefore: () => Promise<string>;
  inGroup: () => boolean;
  leaveGroup: () => void;
  clearRelay: () => Promise<void>;
  writeIntent: (intent: ReplaceIntent) => boolean;
  announce: () => void;
  reload: () => void;
  now?: () => number;
}

type ReplaceRequest =
  /** `keepVault`: skarbiec i notatki prywatne zostają jak dziś, reszta dokumentu wraca z kopii. */
  | { kind: "snapshot"; file: string; createdAt: number; keepVault?: boolean }
  | { kind: "empty"; join: string; v3?: boolean };

/**
 * Kolejność (§1.6):
 * 1. kopia bieżącego stanu (`kopie-przed-przywroceniem/`, 30 dni) — bez niej nic dalej;
 * 2. zamiar w `localStorage` i nowe pokolenie dokumentu (karty ze starym pokoleniem nie wymieniają stanu) — przed
 *    wyjściem z grupy: nieudany zapis zamiaru nie zmienia niczego;
 * 3. wyjście z grupy i wyczyszczenie kolejek przekaźnika — inaczej pierwsze połączenie scaliłoby stan grupy
 *    i cofnęło wymianę (kolejki czyszczone też przy starcie, po przeładowaniu innych kart);
 * 4. sygnał do pozostałych kart, przeładowanie.
 */
export async function requestDocReplace(req: ReplaceRequest, deps: ReplaceDeps = browserDeps): Promise<{ before: string; leftGroup: boolean }> {
  if (req.kind === "snapshot" && !req.keepVault && await deps.exposesPrivate?.(req.file)) throw new Error("Najpierw odblokuj skarbiec. W tej kopii są jawne notatki, które dziś są prywatne");
  const before = await deps.saveBefore();
  const file = req.kind !== "snapshot" ? "" : req.keepVault && deps.withCurrentVault ? await deps.withCurrentVault(req.file) : req.file;
  const leftGroup = deps.inGroup();
  const startedAt = (deps.now ?? Date.now)();
  const intent: ReplaceIntent = req.kind === "snapshot"
    ? { kind: "snapshot", file, createdAt: req.createdAt, startedAt, leftGroup }
    : { kind: "empty", join: req.join, ...(req.v3 ? { v3: true } : {}), startedAt };
  if (!deps.writeIntent(intent)) throw new Error("Nie udało się zapisać zamiaru wymiany danych");
  if (leftGroup) {
    deps.leaveGroup();
    await deps.clearRelay().catch(() => undefined);
  }
  deps.announce();
  deps.reload();
  return { before, leftGroup };
}

/** Kopia bieżącego dokumentu w OPFS (`kopie-przed-przywroceniem/`, 30 dni) przed przywróceniem z pliku (Z-18.3). Rzuca bez OPFS albo przy błędzie. */
export const saveCurrentLocally = (): Promise<string> => browserDeps.saveBefore();

/** Czy urządzenie jest w grupie synchronizacji — przywrócenie dotknie też sparowanych urządzeń (D-A1). */
export const inSyncGroup = (): boolean => browserDeps.inGroup();

const browserDeps: ReplaceDeps = {
  exposesPrivate: async (file) => {
    if (privateNotes.isUnlocked()) return false;
    const { body } = await readSnapshotFile(file);
    return exposedNotes(compareSnapshot(readDocState(body), yjsStore.projectNotes(), yjsStore.getVaultMeta(), false, readSeenPrivate())).length > 0;
  },
  withCurrentVault: async (file) => {
    const { body } = await readSnapshotFile(file);
    await privateNotes.flush();
    const cmp = compareSnapshot(readDocState(body), yjsStore.projectNotes(), yjsStore.getVaultMeta(), false, readSeenPrivate());
    const merged = mergeCurrentVault(body, yjsStore.encodeSyncState(), new Set([...cmp.deleted, ...cmp.changed].filter((i) => i.sealed).map((i) => i.note.id)));
    return saveBeforeReplace({ encode: () => merged, stateVector: () => merged, notes: () => cmp.deleted.length + cmp.changed.length + cmp.unchanged.length }, undefined, { prune: false, tag: "-bez-prywatnych" });
  },
  saveBefore: () => saveBeforeReplace({
    encode: () => yjsStore.encodeSyncState(),
    stateVector: () => yjsStore.encodeStateVector(),
    notes: () => yjsStore.notesMap.size,
  }),
  inGroup: () => getSyncState().code !== null,
  leaveGroup: forgetPairing,
  clearRelay: clearRelayState,
  writeIntent: writeReplaceIntent,
  announce: announceDocReplace,
  reload: () => window.location.reload(),
};
