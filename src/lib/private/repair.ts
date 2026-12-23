import type { SnapshotEnv } from "@/lib/dailySnapshot";
import type { YjsStore } from "@/lib/yjsStore";
import { logDiag, logSecurity } from "@/lib/diagnostics";
import { docFormatStatus } from "@/lib/docFormat";
import { VAULT_LOCK, withExclusiveLock } from "@/lib/tabLock";
import { VaultError, vaultHeaderState, type VaultHeaderState } from "@/lib/vault";
import { readPrevHeaders, readVaultPin } from "@/lib/vaultPin";
import type { RepairCandidate, RepairPlan, RepairSecret } from "@/lib/private/repairPlan";
import type { VaultSession } from "@/lib/private/session";

export interface RepairDeps {
  minIterations: number;
  snapshotEnv?: SnapshotEnv;
  checkThrottle: () => void;
  recordFailure: (kind?: "vault-unlock-failed" | "vault-recovery-failed") => void;
}

/** `busy` — sesja skarbca otwarta, zmiana hasła albo import w toku; `changed` — nagłówek zmienił się od podglądu. */
type RepairRefusal = "not-corrupt" | "newer" | "busy" | "changed";

export type RepairPreview =
  | { ok: true; plan: RepairPlan }
  | { ok: false; reason: RepairRefusal | "no-candidates" | "no-recovery" | "opens-nothing" };

export type RepairResult =
  | { ok: true; opened: number; total: number }
  /** `copy-failed` — nie udało się zapisać kopii dokumentu z uszkodzonym nagłówkiem, więc nic nie zmieniono. */
  | { ok: false; reason: RepairRefusal | "copy-failed" };

const errorName = (err: unknown) => (err instanceof Error ? err.name : "error");

/**
 * SK2: naprawa skarbca z uszkodzonym nagłówkiem. Trzy kroki: kandydaci → podgląd (hasło albo kod, nic nie zapisuje) →
 * zapis planu. Zapis to jedna synchroniczna zmiana klucza `meta`, po kopii całego dokumentu w OPFS
 * (`kopie-przed-przywroceniem/`) — uszkodzony nagłówek jest w tej kopii, a przerwanie wcześniej zostawia go na miejscu.
 * Szyfrogramy, łańcuch `retired:*` i pin zostają bez zmian; po naprawie skarbiec otwiera zwykłe odblokowanie.
 */
export function createRepair(s: VaultSession, store: YjsStore, deps: RepairDeps) {
  const { minIterations, snapshotEnv, checkThrottle, recordFailure } = deps;

  /** Nieczytelny nagłówek w dokumencie, który wymaga nowszej aplikacji (`docFormat`), też jest `newer`. */
  function headerState(): VaultHeaderState {
    const state = vaultHeaderState(store.getVaultMeta());
    if (state !== "corrupt") return state;
    const format = docFormatStatus(store.doc);
    return format.tooNew.length > 0 && !format.ignored ? "newer" : "corrupt";
  }

  function refusal(): RepairRefusal | null {
    const state = headerState();
    if (state === "newer") return "newer";
    if (state !== "corrupt") return "not-corrupt";
    return s.key || s.locking || s.rekeying || store.isBulkWriting() ? "busy" : null;
  }

  /** Nagłówki z kopii dziennych i sprzed wymiany dokumentu. Nieczytelna kopia nie przerywa szukania. */
  async function snapshotHeaders(): Promise<{ at: number; meta: unknown }[]> {
    const [{ listDailySnapshots, readSnapshotFile }, { readDocVaultMeta }] = await Promise.all([import("@/lib/dailySnapshot"), import("@/lib/yjs/docFile")]);
    const out: { at: number; meta: unknown }[] = [];
    for (const e of (await listDailySnapshots(snapshotEnv)) ?? []) {
      if (e.state !== "ok") continue;
      try {
        out.push({ at: e.createdAt, meta: readDocVaultMeta((await readSnapshotFile(e.ref, snapshotEnv)).body) });
      } catch (err) {
        logDiag("warn", "vault", `naprawa skarbca: kopia ${e.file} pominięta (${errorName(err)})`);
      }
    }
    return out;
  }

  /** Nagłówki, z których można próbować. Czyta wszystkie kopie dzienne — wołać raz na otwarcie kreatora. */
  async function repairCandidates(): Promise<RepairCandidate[]> {
    if (headerState() !== "corrupt") return [];
    const { buildRepairCandidates } = await import("@/lib/private/repairPlan");
    const snapshots = await snapshotHeaders();
    return buildRepairCandidates({ pin: readVaultPin(), prev: readPrevHeaders(), snapshots, minIterations });
  }

  /**
   * Podgląd naprawy; niczego nie zapisuje w dokumencie. Złe hasło lub kod: `VaultError` i jedna próba do głównego licznika,
   * za szybko: `VaultThrottledError`. Udany podgląd NIE zeruje licznika: kandydatem bywa nagłówek ze starym hasłem, więc
   * znający je zerowałby licznik przy zgadywaniu bieżącego. Zeruje go odblokowanie po naprawie.
   */
  function previewRepair(candidates: readonly RepairCandidate[], secret: RepairSecret): Promise<RepairPreview> {
    return withExclusiveLock(VAULT_LOCK, async (): Promise<RepairPreview> => {
      const refused = refusal();
      if (refused) return { ok: false, reason: refused };
      if (!candidates.length) return { ok: false, reason: "no-candidates" };
      const byCode = "recoveryCode" in secret;
      const usable = byCode ? candidates.filter((c) => c.meta.recovery) : candidates;
      if (!usable.length) return { ok: false, reason: "no-recovery" };
      checkThrottle();
      const damaged = store.getVaultMeta();
      const notes = store.lockedNoteIds().map((id) => [id, store.getVault(id) ?? ""] as const);
      const { chooseRepair } = await import("@/lib/private/repairPlan");
      const choice = await chooseRepair(usable, secret, notes, minIterations);
      if (choice.ok === false) {
        if (choice.reason === "opens-nothing") return { ok: false, reason: "opens-nothing" };
        if (choice.reason === "unusable") return { ok: false, reason: "no-candidates" };
        recordFailure(byCode ? "vault-recovery-failed" : "vault-unlock-failed");
        throw new VaultError(byCode ? "bad-recovery" : "bad-password");
      }
      if (store.getVaultMeta() !== damaged) return { ok: false, reason: "changed" };
      return { ok: true, plan: { ...choice.best, opened: choice.opened, total: notes.length, damaged } };
    });
  }

  /** Zapis planu z `previewRepair`. Ponowne wywołanie po udanej naprawie: `not-corrupt`. */
  function applyRepair(plan: RepairPlan): Promise<RepairResult> {
    return withExclusiveLock(VAULT_LOCK, async (): Promise<RepairResult> => {
      const refused = () => refusal() ?? (store.getVaultMeta() !== plan.damaged ? "changed" as const : null);
      const before = refused();
      if (before) return { ok: false, reason: before };
      try {
        const { saveBeforeReplace } = await import("@/lib/dailySnapshot");
        await saveBeforeReplace({
          encode: () => store.encodeSyncState(),
          stateVector: () => store.encodeStateVector(),
          notes: () => store.notesMap.size,
          // Bez usuwania starszych kopii: któraś może mieć nagłówek notatek, których ta naprawa nie otworzy.
        }, snapshotEnv, { prune: false });
      } catch (err) {
        logDiag("warn", "vault", `naprawa skarbca: brak kopii dokumentu (${errorName(err)})`);
        return { ok: false, reason: "copy-failed" };
      }
      // Sprawdzenie i zapis bez `await` między nimi: poprawny nagłówek z synchronizacji nie zostanie nadpisany.
      const after = refused();
      if (after) return { ok: false, reason: after };
      store.setVaultMeta(plan.meta);
      logSecurity("vault-header-repaired", `źródło: ${plan.source}, notatki: ${plan.opened} z ${plan.total}`);
      return { ok: true, opened: plan.opened, total: plan.total };
    });
  }

  return { headerState, repairCandidates, previewRepair, applyRepair };
}
