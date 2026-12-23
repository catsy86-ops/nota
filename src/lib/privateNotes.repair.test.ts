/**
 * SK2: naprawa skarbca z uszkodzonym nagłówkiem — kandydaci z urządzenia i kopii dziennych, podgląd hasłem albo kodem
 * awaryjnym, zapis dopiero po kopii dokumentu z uszkodzonym nagłówkiem.
 */
import { describe, it, expect, beforeEach } from "vitest";
import { createYjsStore } from "@/lib/yjsStore";
import { createPrivateNotes, type RepairSecret } from "@/lib/privateNotes";
import { createVersionsStore } from "@/lib/versionsStore";
import { BEFORE_DIR, readSnapshotFile, takeDailySnapshot, type SnapshotEnv } from "@/lib/dailySnapshot";
import { readDocVaultMeta } from "@/lib/yjs/docFile";
import { requireFeature, resetDocFormatForTests } from "@/lib/docFormat";
import { SCHEMA_VERSION } from "@/lib/formatSchema";
import { clearSecurityForTests, getSecurityEvents } from "@/lib/diagnostics";
import { FakeDir } from "@/test/fakeOpfs";
import type { VaultMeta } from "@/lib/vault";

const IT = 1000;
const PW = "hasło-tego-urządzenia-1";
const PW2 = "hasło-po-zmianie-12345";
const PIN = "kaczy.vault.pin.v1";
const ATTEMPTS = "kaczy.vault.attempts.v1";

function device() {
  const root = new FakeDir();
  const at = { now: new Date(2026, 11, 20, 9) };
  const io: { failWrites: boolean; onWrite?: () => void } = { failWrites: false };
  const env: SnapshotEnv = {
    root: async () => root as unknown as FileSystemDirectoryHandle,
    now: () => at.now,
    write: async (dir, name, bytes) => {
      if (io.failWrites) throw new DOMException("pełno", "QuotaExceededError");
      (dir as unknown as FakeDir).files.set(name, bytes.slice());
      io.onWrite?.();
    },
    lock: (fn) => fn(),
    lockWait: (fn) => fn(),
  };
  const store = createYjsStore(`vault-repair-${crypto.randomUUID()}`);
  const open = () => createPrivateNotes(store, { iterations: IT, minIterations: IT, writeDelayMs: 5, versions: createVersionsStore(`vault.repair.${crypto.randomUUID()}.`), snapshotEnv: env });
  const pn = open();
  return {
    root, at, io, env, store, pn, open,
    note: async (content: string) => (await pn.createNote({ title: "", content, checklist: [], labels: [] }))!,
    snapshot: () => takeDailySnapshot({ encode: () => store.encodeSyncState(), stateVector: () => store.encodeStateVector(), notes: () => store.notesMap.size }, env),
    meta: () => store.getVaultMeta() as VaultMeta,
    corrupt: (value: unknown = { ...(store.getVaultMeta() as VaultMeta), epoch: 1.5 }) => { store.setVaultMeta(value); return value; },
    tokens: () => store.lockedNoteIds().sort().map((id) => [id, store.getVault(id)]),
    preview: async (secret: RepairSecret) => pn.previewRepair(await pn.repairCandidates(), secret),
    beforeFiles: () => [...(root.dirs.get(BEFORE_DIR)?.files.keys() ?? [])],
  };
}

/** Skarbiec z dwiema notatkami, zablokowany. */
async function vaultDevice() {
  const d = device();
  const { recoveryCode } = await d.pn.setup(PW);
  const ids = [await d.note("pierwsza"), await d.note("druga")];
  await d.pn.lock();
  return { ...d, ids, recoveryCode: recoveryCode! };
}

type Device = Awaited<ReturnType<typeof vaultDevice>>;
async function planOf(d: Device, secret: RepairSecret) {
  const r = await d.preview(secret);
  if (r.ok === false) throw new Error(r.reason);
  return r.plan;
}

beforeEach(() => { localStorage.clear(); clearSecurityForTests(); resetDocFormatForTests(); });

describe("SK2 — naprawa uszkodzonego skarbca", () => {
  it("pin: podgląd niczego nie zapisuje, naprawa przywraca nagłówek, notatki otwierają się hasłem", async () => {
    const d = await vaultDevice();
    const good = d.meta();
    const damaged = d.corrupt("śmieć");
    const tokens = d.tokens();
    const plan = await planOf(d, { password: PW });
    expect(plan).toMatchObject({ source: "pin", opened: 2, total: 2, superseded: false });
    expect(d.store.getVaultMeta()).toBe(damaged);
    expect(d.beforeFiles()).toEqual([]);

    expect(await d.pn.applyRepair(plan)).toEqual({ ok: true, opened: 2, total: 2 });
    expect(d.meta()).toEqual(good);
    expect(d.tokens()).toEqual(tokens);
    expect(d.pn.headerState()).toBe("ok");
    await d.pn.unlock(PW);
    expect(d.pn.peek(d.ids[0])?.content).toBe("pierwsza");
  });

  it("uszkodzony nagłówek zostaje w kopii sprzed naprawy, a starsze kopie nie są usuwane", async () => {
    const d = await vaultDevice();
    const old = new FakeDir();
    old.files.set("przed-przywroceniem-2026-01-01-080000.nkopia", new Uint8Array([1]));
    d.root.dirs.set(BEFORE_DIR, old);
    const damaged = d.corrupt();
    await d.pn.applyRepair(await planOf(d, { password: PW }));
    const files = d.beforeFiles();
    expect(files).toHaveLength(2);
    const { body } = await readSnapshotFile(`${BEFORE_DIR}/${files.find((f) => f.includes("2026-12-20"))}`, d.env);
    expect(readDocVaultMeta(body)).toEqual(damaged);
  });

  it("kopia dzienna: urządzenie bez pinu", async () => {
    const d = await vaultDevice();
    await d.snapshot();
    d.corrupt({});
    localStorage.removeItem(PIN);
    const plan = await planOf(d, { password: PW });
    expect(plan).toMatchObject({ source: "snapshot", opened: 2, at: d.at.now.getTime() });
    expect((await d.pn.applyRepair(plan)).ok).toBe(true);
    await d.pn.unlock(PW);
    expect(d.pn.peek(d.ids[1])?.content).toBe("druga");
  });

  it("poprzedni nagłówek: pin wskazuje już drugi skarbiec, notatki są pod pierwszym", async () => {
    const there = device();
    await there.pn.setup(PW2);
    const thereMeta = there.meta();
    localStorage.clear();
    const d = await vaultDevice();
    d.store.setVaultMeta(thereMeta);
    await d.pn.unlock(PW2);
    await d.pn.lock();
    d.corrupt();
    const candidates = await d.pn.repairCandidates();
    expect(candidates.map((c) => c.source)).toEqual(["pin", "prev"]);
    // Hasło drugiego skarbca pasuje do pinu, ale nie otwiera żadnej notatki.
    expect(await d.pn.previewRepair(candidates, { password: PW2 })).toEqual({ ok: false, reason: "opens-nothing" });
    const plan = await planOf(d, { password: PW });
    expect(plan).toMatchObject({ source: "prev", opened: 2, total: 2 });
    await d.pn.applyRepair(plan);
    await d.pn.unlock(PW);
    expect(d.pn.peek(d.ids[0])?.content).toBe("pierwsza");
  });

  it("kod awaryjny: zły liczy się jako próba, dobry naprawia i odblokowuje", async () => {
    const d = await vaultDevice();
    d.corrupt();
    await expect(d.preview({ recoveryCode: "AAAA-AAAA" })).rejects.toMatchObject({ code: "bad-recovery" });
    expect(getSecurityEvents().some((e) => e.kind === "vault-recovery-failed")).toBe(true);
    await d.pn.applyRepair(await planOf(d, { recoveryCode: d.recoveryCode }));
    await d.pn.unlockWithRecoveryCode(d.recoveryCode);
    expect(d.pn.peek(d.ids[0])?.content).toBe("pierwsza");
  });

  it("kod awaryjny przy skarbcu bez kodu: odmowa bez nabijania licznika", async () => {
    const d = device();
    await d.pn.setup(PW, { withRecovery: false });
    await d.pn.lock();
    d.corrupt();
    expect(await d.preview({ recoveryCode: "AAAA" })).toEqual({ ok: false, reason: "no-recovery" });
    expect(localStorage.getItem(ATTEMPTS)).toBeNull();
  });

  it("złe hasło: wspólny limit prób, dziennik bez sekretów, nagłówek bez zmian", async () => {
    const d = await vaultDevice();
    const damaged = d.corrupt();
    const wrong = "złe hasło";
    for (let i = 0; i < 3; i++) await expect(d.preview({ password: wrong })).rejects.toMatchObject({ code: "bad-password" });
    await expect(d.preview({ password: PW })).rejects.toMatchObject({ name: "VaultThrottledError" });
    expect(d.pn.retryInMs()).toBeGreaterThan(0);
    expect(d.store.getVaultMeta()).toBe(damaged);
    const events = getSecurityEvents();
    expect(events.map((e) => e.kind)).toEqual(expect.arrayContaining(["vault-unlock-failed", "vault-throttled"]));
    expect(JSON.stringify(events)).not.toContain(wrong);
  });

  it("udany podgląd nie zeruje licznika prób — robi to dopiero odblokowanie", async () => {
    const d = await vaultDevice();
    d.corrupt();
    await expect(d.preview({ password: "złe hasło" })).rejects.toMatchObject({ code: "bad-password" });
    const plan = await planOf(d, { password: PW });
    expect(JSON.parse(localStorage.getItem(ATTEMPTS)!).fails).toBe(1);
    await d.pn.applyRepair(plan);
    await d.pn.unlock(PW);
    expect(localStorage.getItem(ATTEMPTS)).toBeNull();
  });

  it("nagłówek z nowszej wersji: bez kandydatów, podglądu i zapisu", async () => {
    const d = await vaultDevice();
    const good = d.meta();
    const damaged = d.corrupt();
    const candidates = await d.pn.repairCandidates();
    const plan = await planOf(d, { password: PW });
    for (const newer of [{ ...good, v: 2 }, { v: 7, coś: 1 }]) {
      d.store.setVaultMeta(newer);
      expect(d.pn.headerState()).toBe("newer");
      expect(await d.pn.repairCandidates()).toEqual([]);
      expect(await d.pn.previewRepair(candidates, { password: PW })).toEqual({ ok: false, reason: "newer" });
      expect(await d.pn.applyRepair({ ...plan, damaged })).toEqual({ ok: false, reason: "newer" });
      expect(d.store.getVaultMeta()).toBe(newer);
    }
  });

  it("nieczytelny nagłówek w dokumencie, który wymaga nowszej aplikacji, też jest „newer”", async () => {
    const d = await vaultDevice();
    d.corrupt();
    expect(d.pn.headerState()).toBe("corrupt");
    requireFeature(d.store.doc, "vault-header", SCHEMA_VERSION + 1);
    expect(d.pn.headerState()).toBe("newer");
    expect(await d.pn.repairCandidates()).toEqual([]);
  });

  it("sprawny skarbiec i brak skarbca: naprawa niedostępna", async () => {
    const d = await vaultDevice();
    expect(await d.preview({ password: PW })).toEqual({ ok: false, reason: "not-corrupt" });
    expect(device().pn.headerState()).toBe("none");
  });

  it("brak kandydatów: odmowa bez próby do licznika", async () => {
    const d = await vaultDevice();
    d.corrupt();
    localStorage.clear();
    expect(await d.pn.repairCandidates()).toEqual([]);
    expect(await d.preview({ password: PW })).toEqual({ ok: false, reason: "no-candidates" });
    expect(localStorage.getItem(ATTEMPTS)).toBeNull();
  });

  it("notatki otwieralne częściowo: plan podaje liczby, nieotwarta zostaje nietknięta", async () => {
    const d = await vaultDevice();
    const strange = "v1.AAAAAAAAAAAAAAAA.AAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";
    d.store.setVault(d.ids[1], strange);
    d.corrupt();
    const plan = await planOf(d, { password: PW });
    expect(plan).toMatchObject({ opened: 1, total: 2 });
    expect(await d.pn.applyRepair(plan)).toEqual({ ok: true, opened: 1, total: 2 });
    await d.pn.unlock(PW);
    expect(d.pn.isUndecryptable(d.ids[1])).toBe(true);
    expect(d.store.getVault(d.ids[1])).toBe(strange);
  });

  it("po zmianie hasła: stare hasło z kopii dziennej niczego nie przywraca, nowe naprawia", async () => {
    const d = await vaultDevice();
    await d.snapshot();
    await d.pn.unlock(PW);
    await d.pn.changePassword(PW, PW2);
    await d.pn.lock();
    d.corrupt();
    expect((await d.pn.repairCandidates()).map((c) => [c.source, c.superseded])).toEqual([["pin", false], ["snapshot", true]]);
    expect(await d.preview({ password: PW })).toEqual({ ok: false, reason: "opens-nothing" });
    expect(await planOf(d, { password: PW2 })).toMatchObject({ source: "pin", opened: 2 });
  });

  it("powtórne uruchomienie: ten sam plan po naprawie niczego nie zmienia, ponowne uszkodzenie da się naprawić", async () => {
    const d = await vaultDevice();
    d.corrupt();
    const plan = await planOf(d, { password: PW });
    expect((await d.pn.applyRepair(plan)).ok).toBe(true);
    const repaired = d.store.getVaultMeta();
    expect(await d.pn.applyRepair(plan)).toEqual({ ok: false, reason: "not-corrupt" });
    expect(d.store.getVaultMeta()).toBe(repaired);
    d.corrupt({ inne: "uszkodzenie" });
    expect(await d.pn.applyRepair(plan)).toEqual({ ok: false, reason: "changed" });
    d.at.now = new Date(2026, 11, 20, 10);
    expect((await d.pn.applyRepair(await planOf(d, { password: PW }))).ok).toBe(true);
    expect(d.beforeFiles()).toHaveLength(2);
  });

  it("bez kopii dokumentu nie ma zapisu; ponowienie po zwolnieniu miejsca naprawia", async () => {
    const d = await vaultDevice();
    const damaged = d.corrupt();
    const plan = await planOf(d, { password: PW });
    d.io.failWrites = true;
    expect(await d.pn.applyRepair(plan)).toEqual({ ok: false, reason: "copy-failed" });
    expect(d.store.getVaultMeta()).toBe(damaged);
    d.io.failWrites = false;
    // Przerwana naprawa i nowe otwarcie aplikacji: kreator zaczyna od nowa na tym samym dokumencie.
    const again = d.open();
    const r = await again.previewRepair(await again.repairCandidates(), { password: PW });
    expect(r.ok && (await again.applyRepair(r.plan)).ok).toBe(true);
  });

  it("poprawny nagłówek z synchronizacji w trakcie kopii nie zostaje nadpisany", async () => {
    const d = await vaultDevice();
    const good = d.meta();
    d.corrupt();
    const plan = await planOf(d, { password: PW });
    const synced = { ...good };
    d.io.onWrite = () => d.store.setVaultMeta(synced);
    expect(await d.pn.applyRepair(plan)).toEqual({ ok: false, reason: "not-corrupt" });
    expect(d.store.getVaultMeta()).toBe(synced);
  });

  it("uszkodzona kopia dzienna nie przerywa szukania", async () => {
    const d = await vaultDevice();
    await d.snapshot();
    d.root.dirs.get("kopie-dzienne")!.files.set("2026-12-19.nkopia", new Uint8Array([1, 2, 3]));
    d.corrupt();
    localStorage.removeItem(PIN);
    expect((await d.pn.repairCandidates()).map((c) => c.source)).toEqual(["snapshot"]);
  });

  it("dziennik bezpieczeństwa: źródło i liczby, bez kluczy", async () => {
    const d = await vaultDevice();
    const wrapped = d.meta().wrapped;
    d.corrupt();
    await d.pn.applyRepair(await planOf(d, { password: PW }));
    const e = getSecurityEvents().find((x) => x.kind === "vault-header-repaired");
    expect(e?.detail).toBe("źródło: pin, notatki: 2 z 2");
    expect(JSON.stringify(getSecurityEvents())).not.toContain(wrapped);
  });
});
