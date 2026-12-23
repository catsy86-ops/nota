/** SK2: wybór nagłówka do naprawy skarbca — czysta logika, bez dokumentu i zapisu. */
import { describe, it, expect, beforeAll } from "vitest";
import { buildRepairCandidates, chooseRepair, type RepairCandidate } from "@/lib/private/repairPlan";
import { createVault, encryptNoteStringV2, encryptString, noteAad, vaultHeaderState, type VaultMeta } from "@/lib/vault";
import type { PrevHeader, VaultPin } from "@/lib/vaultPin";

const IT = 1000;
const PW = "hasło-do-testów-12345";
type Vault = Awaited<ReturnType<typeof createVault>>;
let a: Vault;
let b: Vault;

const extra = (m: VaultMeta) => JSON.stringify({ passkeys: m.passkeys ?? null, recovery: m.recovery ?? null });
const pinOf = (m: VaultMeta, over: Partial<VaultPin> = {}): VaultPin =>
  ({ epoch: m.epoch, salt: m.salt, wrapped: m.wrapped, check: m.check, extra: extra(m), iter: m.iter, vid: m.vid, ...over });
const prevOf = (m: VaultMeta, at: number, over: Partial<PrevHeader> = {}): PrevHeader =>
  ({ epoch: m.epoch, salt: m.salt, wrapped: m.wrapped, check: m.check, extra: extra(m), iter: m.iter, at, ...over });
const build = (src: Partial<Parameters<typeof buildRepairCandidates>[0]>) => buildRepairCandidates({ pin: null, prev: [], snapshots: [], minIterations: IT, ...src });
const cand = (meta: VaultMeta): RepairCandidate => ({ source: "snapshot", meta, superseded: false });
const json = (content: string) => JSON.stringify({ title: "", content, checklist: [], labels: [] });

beforeAll(async () => {
  a = await createVault(PW, { iterations: IT });
  b = await createVault(PW, { iterations: IT });
});

describe("vaultHeaderState", () => {
  it("brak, poprawny, uszkodzony i z nowszej wersji", () => {
    expect(vaultHeaderState(undefined)).toBe("none");
    expect(vaultHeaderState(null)).toBe("none");
    expect(vaultHeaderState(a.meta)).toBe("ok");
    for (const bad of ["śmieć", 7, [], {}, { ...a.meta, epoch: 1.5 }, { ...a.meta, v: 0 }, { ...a.meta, salt: undefined }]) expect(vaultHeaderState(bad)).toBe("corrupt");
    expect(vaultHeaderState({ v: 2 })).toBe("newer");
    expect(vaultHeaderState({ ...a.meta, v: 3 })).toBe("newer");
  });
});

describe("buildRepairCandidates", () => {
  it("bez źródeł i z samych zepsutych kopii — pusto", () => {
    expect(build({})).toEqual([]);
    expect(build({ snapshots: [{ at: 1, meta: undefined }, { at: 2, meta: { ...a.meta, epoch: 0 } }, { at: 3, meta: { v: 2 } }] })).toEqual([]);
  });

  it("pin, potem poprzedni nagłówek, potem kopie; ten sam nagłówek z kilku źródeł raz", () => {
    const list = build({ pin: pinOf(a.meta), prev: [prevOf(b.meta, 5)], snapshots: [{ at: 1, meta: a.meta }, { at: 9, meta: b.meta }] });
    expect(list.map((c) => c.source)).toEqual(["pin", "prev"]);
    expect(list[0].meta).toEqual(a.meta);
  });

  it("biometria wraca tylko z pinu, nie z kopii", () => {
    const passkeys = { salt: "c29s", entries: [{ id: "x", wrapped: "v1.a.b" }] };
    const withKeys = { ...a.meta, passkeys };
    expect(build({ pin: pinOf(withKeys) })[0].meta.passkeys).toEqual(passkeys);
    expect(build({ snapshots: [{ at: 1, meta: withKeys }] })[0].meta.passkeys).toBeUndefined();
  });

  it("stary pin bez kodu awaryjnego ustępuje kopii z tym samym kluczem", () => {
    const list = build({ pin: pinOf(a.meta, { extra: "" }), snapshots: [{ at: 1, meta: a.meta }] });
    expect(list.map((c) => c.source)).toEqual(["snapshot", "pin"]);
    expect(list[0].meta.recovery).toBe(a.meta.recovery);
  });

  it("klucz z pinu pod inną epoką odpada, podmienione iter wraca do wartości z pinu, zbyt niskie odpada", () => {
    expect(build({ pin: pinOf(a.meta), snapshots: [{ at: 1, meta: { ...a.meta, epoch: 9 } }] })).toHaveLength(1);
    expect(build({ pin: pinOf(a.meta), snapshots: [{ at: 1, meta: { ...a.meta, iter: IT + 1 } }] })).toHaveLength(1);
    expect(build({ snapshots: [{ at: 1, meta: { ...a.meta, iter: IT - 1 } }] })).toEqual([]);
  });

  it("nagłówek sprzed zmiany hasła jest oznaczony; inny skarbiec (vid) — nie", () => {
    const next = { ...b.meta, vid: a.meta.vid, epoch: 2 };
    expect(build({ pin: pinOf(next), snapshots: [{ at: 1, meta: a.meta }] }).map((c) => c.superseded)).toEqual([false, true]);
    expect(build({ pin: pinOf({ ...b.meta, epoch: 2 }), snapshots: [{ at: 1, meta: a.meta }] }).map((c) => c.superseded)).toEqual([false, false]);
    expect(build({ pin: pinOf(next), prev: [prevOf(a.meta, 1, { successor: true })] }).map((c) => c.superseded)).toEqual([false, true]);
  });
});

describe("chooseRepair", () => {
  it("to samo hasło w dwóch nagłówkach: wygrywa ten, który otwiera więcej notatek", async () => {
    const notes = [
      ["n1", await encryptString(a.dataKey, json("1"), noteAad("n1"))],
      ["n2", await encryptNoteStringV2(b.dataKey, json("2"), "n2", b.meta.epoch)],
      ["n3", await encryptString(b.dataKey, json("3"), noteAad("n3"))],
    ] as const;
    const r = await chooseRepair([cand(a.meta), cand(b.meta)], { password: PW }, notes, IT);
    expect(r).toMatchObject({ ok: true, opened: 2, best: { meta: { salt: b.meta.salt } } });
  });

  it("remis i brak notatek: pierwszy na liście", async () => {
    expect(await chooseRepair([cand(b.meta), cand(a.meta)], { password: PW }, [], IT)).toMatchObject({ ok: true, opened: 0, best: { meta: { salt: b.meta.salt } } });
  });

  it("notatka przeniesiona pod inne id i treść, która nie jest obiektem, nie liczą się jako otwarte", async () => {
    const notes = [
      ["n1", await encryptString(a.dataKey, json("1"), noteAad("inna"))],
      ["n2", await encryptString(a.dataKey, "7", noteAad("n2"))],
    ] as const;
    expect(await chooseRepair([cand(a.meta)], { password: PW }, notes, IT)).toEqual({ ok: false, reason: "opens-nothing" });
  });

  it("zepsuty nagłówek nie zasłania dobrego; same zepsute to nie złe hasło", async () => {
    const badSalt = cand({ ...a.meta, salt: "A" });
    const badCheck = cand({ ...a.meta, check: b.meta.check });
    expect(await chooseRepair([badSalt, badCheck, cand(a.meta)], { password: PW }, [], IT)).toMatchObject({ ok: true });
    expect(await chooseRepair([badSalt, badCheck], { password: PW }, [], IT)).toEqual({ ok: false, reason: "unusable" });
    expect(await chooseRepair([badSalt, cand(a.meta)], { password: "złe hasło" }, [], IT)).toEqual({ ok: false, reason: "wrong-secret" });
  });
});
