/**
 * Przegląd końcowy K7 planu Skarbca krypto (§5a): styki etapów — przepełniony łańcuch przy zmianie hasła (M-1), nagłówek
 * sprzed zwykłej zmiany hasła to nie „inny skarbiec” (M-2), notatka dodana w trakcie zmiany hasła (M-3), poprzedni
 * nagłówek przy zmianie bez odblokowania (M-4), blokada w trakcie zmiany (L-1), reset z ekranu blokady czyta łańcuch
 * (L-2), karencja plików, które wypadły z manifestu (L-6), łańcuch w kopii JSON (L-7).
 */
import { describe, it, expect, beforeEach, vi } from "vitest";
import { createYjsStore } from "@/lib/yjsStore";
import { createPrivateNotes } from "@/lib/privateNotes";
import { createVersionsStore } from "@/lib/versionsStore";
import { createImageStore } from "@/lib/imageStore";
import { comparePin, readPrevHeaders, readVaultPin, rememberPrevHeader, writeVaultPin } from "@/lib/vaultPin";
import { SKARBIEC } from "@/lib/storage/names";
import { createVault, importDataKey, randomBytes, retiredMapKey, wrapRetired, type VaultMeta } from "@/lib/vault";
import { VaultUnreadableError } from "@/lib/privateNotes";
import type { Note } from "@/lib/types/note";
import { clearSecurityForTests, getSecurityEvents } from "@/lib/diagnostics";
import { toast } from "@/lib/notify";

const IT = 1000;
const PW = "hasło-do-testów-12345";
const PW2 = "nowe-hasło-98765-abc";
const PW3 = "trzecie-hasło-55555-x";
const BASE = { title: "T", content: "treść", checklist: [], labels: [] };
const CEK = "B".repeat(43);
const A = "a".repeat(64);

function makeNote(over: Partial<Note> = {}): Note {
  return {
    id: "n1", title: "Tytuł", content: "Treść", color: "default", pinned: false, archived: false, trashed: false,
    trashedAt: null, labels: [], reminder: null, priority: "none", images: [], checklist: [], folderId: null,
    order: 0, createdAt: 1_000, updatedAt: 1_000, ...over,
  };
}

function fresh(store = createYjsStore(`vault-k7-${crypto.randomUUID()}`, createImageStore(`vault-k7-img-${crypto.randomUUID()}`))) {
  const versions = createVersionsStore(`vault.k7.${crypto.randomUUID()}.`);
  const make = () => createPrivateNotes(store, { iterations: IT, minIterations: IT, writeDelayMs: 5, versions });
  return { store, pn: make(), make };
}

const junk = (n: number) => new Map(Array.from({ length: n }, (_, i) => [`retired:9:śmieć${i}`, { zły: i }] as [string, unknown]));

beforeEach(() => { localStorage.clear(); clearSecurityForTests(); });

describe("K7 — styki etapów skarbca", () => {
  it("M-1: śmieci w łańcuchu nie kasują wpisów przy resecie kodem — w dokumencie i w kopii lokalnej", async () => {
    const d = fresh();
    const { recoveryCode } = await d.pn.setup(PW);
    await d.pn.createNote(BASE);
    const r1 = await d.pn.resetPasswordWithRecovery(recoveryCode!, PW2);
    const realKey = d.store.getRetiredEntries()[0][0];
    d.store.updateRetired(new Map(), junk(20));
    expect(d.store.getRetiredEntries()).toHaveLength(21);
    await d.pn.resetPasswordWithRecovery(r1.recoveryCode!, PW3);
    const keys = d.store.getRetiredEntries().map(([k]) => k);
    expect(keys).toContain(realKey);
    expect(keys.filter((k) => k.includes("śmieć"))).toHaveLength(0);
    expect(keys).toHaveLength(2);
    const local = JSON.parse(localStorage.getItem(SKARBIEC.retired) ?? "[]") as { epoch: number; fp: string }[];
    expect(local.map((e) => retiredMapKey(e.epoch, e.fp))).toContain(realKey);
  });

  it("M-1: wpis usunięty z dokumentu wraca z kopii lokalnej przy kolejnym resecie", async () => {
    const d = fresh();
    const { recoveryCode } = await d.pn.setup(PW);
    await d.pn.createNote(BASE);
    const r1 = await d.pn.resetPasswordWithRecovery(recoveryCode!, PW2);
    const [realKey, realValue] = d.store.getRetiredEntries()[0];
    // Ktoś z kodem synchronizacji usuwa wpis z dokumentu.
    d.store.updateRetired(new Map([[realKey, realValue]]), new Map());
    expect(d.store.getRetiredEntries()).toHaveLength(0);
    await d.pn.resetPasswordWithRecovery(r1.recoveryCode!, PW3);
    const keys = d.store.getRetiredEntries().map(([k]) => k);
    expect(keys).toContain(realKey);
    expect(keys).toHaveLength(2);
  });

  it("M-2: nagłówek sprzed zwykłej zmiany hasła na innym urządzeniu nie jest proponowany jako „inny skarbiec”", async () => {
    const d = fresh();
    await d.pn.setup(PW);
    const id = (await d.pn.createNote(BASE))!;
    const staleToken = d.store.getVault(id)!;
    const pinHere = localStorage.getItem(SKARBIEC.pin);
    await d.pn.lock();
    // Drugie urządzenie zmienia hasło (wspólny `localStorage` w teście — pin tego urządzenia przywracamy ręcznie).
    const other = d.make();
    await other.unlock(PW);
    await other.changePassword(PW, PW2);
    await other.lock();
    localStorage.setItem(SKARBIEC.pin, pinHere!);
    localStorage.removeItem(SKARBIEC.pinPrev);
    // Spóźniony zapis starym kluczem (P1) — notatka w `failed`.
    d.store.setVault(id, staleToken);
    const here = d.make();
    await here.unlock(PW2);
    expect(here.isUndecryptable(id)).toBe(true);
    const prev = readPrevHeaders();
    expect(prev).toHaveLength(1);
    expect(prev[0].successor).toBe(true);
    expect(await here.foreignOffer()).toBeNull();
    await expect(here.recoverForeign({ password: PW })).rejects.toThrow(/nie ma innego skarbca/);
  });

  it("M-3: zmiana hasła odmawia zapisu, gdy w dokumencie jest notatka prywatna, której nie zna", async () => {
    const d = fresh();
    await d.pn.setup(PW);
    const id = (await d.pn.createNote(BASE))!;
    d.store.upsertNote(makeNote({ id: "z-drugiej-karty", title: "", content: "", locked: true, vault: d.store.getVault(id)! }));
    const meta = d.store.getVaultMeta();
    expect(d.store.rekeyVault(meta, new Map(), undefined, undefined, undefined, new Set([id]))).toBe(false);
    expect(d.store.rekeyVault(meta, new Map(), undefined, undefined, undefined, new Set([id, "z-drugiej-karty"]))).toBe(true);
  });

  it("M-4: reset kodem z ekranu blokady przy innym skarbcu w dokumencie zachowuje nagłówek tego urządzenia", async () => {
    const there = fresh();
    const { recoveryCode: thereCode } = await there.pn.setup(PW2);
    const thereMeta = there.store.getVaultMeta() as VaultMeta;
    localStorage.clear();
    const here = fresh();
    await here.pn.setup(PW);
    await here.pn.createNote(BASE);
    await here.pn.lock();
    here.store.setVaultMeta(thereMeta);
    await here.pn.resetPasswordWithRecovery(thereCode!, PW3, { dropUnreadable: true });
    const prev = readPrevHeaders();
    expect(prev).toHaveLength(1);
    expect(prev[0].successor).toBeUndefined();
  });

  it("L-1: blokada w trakcie zmiany hasła wygrywa — hasło zmienione, skarbiec zostaje zablokowany", async () => {
    const d = fresh();
    await d.pn.setup(PW);
    const id = (await d.pn.createNote(BASE))!;
    const change = d.pn.changePassword(PW, PW2);
    await d.pn.lock();
    await change;
    expect(d.pn.isUnlocked()).toBe(false);
    expect(d.pn.peek(id)).toBeUndefined();
    await d.pn.unlock(PW2);
    expect(d.pn.peek(id)?.content).toBe("treść");
  });

  it("L-2: reset z ekranu blokady czyta spóźniony zapis kluczem z łańcucha, zamiast żądać kosza", async () => {
    const d = fresh();
    const { recoveryCode } = await d.pn.setup(PW);
    const id = (await d.pn.createNote({ ...BASE, content: "przed resetem" }))!;
    const oldToken = d.store.getVault(id)!;
    const r1 = await d.pn.resetPasswordWithRecovery(recoveryCode!, PW2);
    await d.pn.flush();
    d.store.setVault(id, oldToken);
    await d.pn.lock();
    const r2 = await d.pn.resetPasswordWithRecovery(r1.recoveryCode!, PW3);
    expect(r2.skipped).toEqual([]);
    expect(d.pn.peek(id)?.content).toBe("przed resetem");
    expect(d.pn.recoveredInfo(id)).toBeDefined();
  });

  it("L-6: pliki, które wypadły z manifestu, dostają świeżą karencję", async () => {
    const d = fresh();
    await d.pn.setup(PW);
    const id = (await d.pn.createNote(BASE))!;
    d.pn.adoptCopy(id, d.store.getVault(id)!, { ...BASE, files: [{ blob: A, cek: CEK, name: "a", mime: "", size: 1 }] });
    d.store.patchNote(id, { content: "z plikiem" });
    await d.pn.flush();
    // Inne urządzenie zapisuje wersję bez pliku.
    const other = d.make();
    await other.unlock(PW);
    other.adoptCopy(id, d.store.getVault(id)!, { ...BASE, files: [] });
    d.store.patchNote(id, { content: "bez pliku" });
    await other.flush();
    const touch = vi.spyOn(d.store.images, "touch");
    await d.pn.ensureDecrypted({ id, vault: d.store.getVault(id)! });
    expect(touch).toHaveBeenCalledWith([A]);
  });

  it("L-7: w kopii JSON łańcuch ma tylko wpisy, które odpakowuje bieżący klucz", async () => {
    const d = fresh();
    const { recoveryCode } = await d.pn.setup(PW);
    await d.pn.createNote(BASE);
    await d.pn.resetPasswordWithRecovery(recoveryCode!, PW2);
    const [realKey] = d.store.getRetiredEntries()[0];
    const stranger = await importDataKey(randomBytes(32));
    const add = new Map<string, unknown>();
    for (let i = 0; i < 16; i++) {
      const fp = String.fromCharCode(65 + i).repeat(22);
      add.set(retiredMapKey(1, fp), await wrapRetired(stranger, randomBytes(32), { epoch: 1, fp, src: "rekey", retiredAt: Date.now() + 1000 }));
    }
    d.store.updateRetired(new Map(), add);
    const out = await d.pn.backupRetired(d.store.getVaultMeta(), d.store.getRetiredEntries());
    expect(Object.keys(out ?? {})).toEqual([realKey]);
  });

  it("poprawki H-1: 260 podrzuconych wpisów o poprawnym kształcie nie blokuje zmiany hasła; odblokowanie je sprząta", async () => {
    const d = fresh();
    const { recoveryCode } = await d.pn.setup(PW);
    await d.pn.createNote(BASE);
    await d.pn.resetPasswordWithRecovery(recoveryCode!, PW2);
    const [realKey] = d.store.getRetiredEntries()[0];
    const stranger = await importDataKey(randomBytes(32));
    const add = new Map<string, unknown>();
    for (let i = 0; i < 260; i++) {
      const fp = i.toString(36).padStart(22, "Z");
      add.set(retiredMapKey(1, fp), await wrapRetired(stranger, randomBytes(32), { epoch: 1, fp, src: "rekey", retiredAt: Date.now() }));
    }
    d.store.updateRetired(new Map(), add);
    await d.pn.lock();
    const next = d.make();
    await next.unlock(PW2);
    // Sprzątanie po odblokowaniu: wszystkie dowodnie cudze wpisy znikają, prawdziwy zostaje.
    await vi.waitFor(() => expect(d.store.getRetiredEntries().map(([k]) => k)).toEqual([realKey]), { timeout: 5000 });
    d.store.updateRetired(new Map(), add);
    // Zmiana hasła też działa i przy okazji czyści łańcuch (zwykła zmiana nie zachowuje starych kluczy).
    await next.changePassword(PW2, PW3);
    expect(d.store.getRetiredEntries()).toHaveLength(0);
    // 260 owinięć kluczy trwa sam ok. 0,6 s; w pełnym `vitest run` przekraczało domyślne 5 s.
  }, 20_000);

  it("poprawki M-2: zapis rozpoczęty starym kluczem nie trafia do dokumentu po zmianie nagłówka", async () => {
    const warn = vi.spyOn(toast, "warning");
    const d = fresh();
    await d.pn.setup(PW);
    const versions = createVersionsStore(`vault.k7.slow.${crypto.randomUUID()}.`);
    const slow = createPrivateNotes(d.store, { iterations: IT, minIterations: IT, writeDelayMs: 60_000, versions });
    await slow.unlock(PW);
    const id = (await slow.createNote(BASE))!;
    d.store.patchNote(id, { content: "niezapisana edycja starym kluczem" });
    // Inna instancja (urządzenie) zmienia hasło; obserwator nagłówka blokuje `slow`, a jej `flush` nie może już pisać.
    await d.pn.changePassword(PW, PW2);
    await new Promise((r) => setTimeout(r, 150));
    expect(slow.isUnlocked()).toBe(false);
    // Przegląd K8 (L): utrata nie jest cicha — wpis w dzienniku bezpieczeństwa (sama liczba) i komunikat.
    expect(getSecurityEvents().some((e) => e.kind === "vault-lost-edits" && e.detail === "1")).toBe(true);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("1 niezapisana zmiana przepadła"), expect.anything());
    const check = d.make();
    await check.unlock(PW2);
    expect(check.isUndecryptable(id)).toBe(false);
    expect(check.peek(id)?.content).toBe("treść");
  });

  it("regresja M-2: blokada skarbca zapisuje oczekującą edycję (flush w trakcie blokady nie jest odrzucany)", async () => {
    const d = fresh();
    await d.pn.setup(PW);
    const versions = createVersionsStore(`vault.k7.lock.${crypto.randomUUID()}.`);
    const slow = createPrivateNotes(d.store, { iterations: IT, minIterations: IT, writeDelayMs: 60_000, versions });
    await slow.unlock(PW);
    const id = (await slow.createNote(BASE))!;
    d.store.patchNote(id, { content: "edycja przed blokadą" });
    await slow.lock();
    expect(getSecurityEvents().some((e) => e.kind === "vault-lost-edits")).toBe(false);
    const check = d.make();
    await check.unlock(PW);
    expect(check.isUndecryptable(id)).toBe(false);
    expect(check.peek(id)?.content).toBe("edycja przed blokadą");
  });

  it("poprawki L-1: reset z ekranu blokady nie używa wpisu łańcucha po terminie 180 dni", async () => {
    const clock = { t: Date.now() };
    const store = createYjsStore(`vault-k7-ttl-${crypto.randomUUID()}`, createImageStore(`vault-k7-ttl-img-${crypto.randomUUID()}`));
    const versions = createVersionsStore(`vault.k7.ttl.${crypto.randomUUID()}.`);
    const pn = createPrivateNotes(store, { iterations: IT, minIterations: IT, writeDelayMs: 5, versions, now: () => clock.t });
    const { recoveryCode } = await pn.setup(PW);
    const id = (await pn.createNote(BASE))!;
    const oldToken = store.getVault(id)!;
    const r1 = await pn.resetPasswordWithRecovery(recoveryCode!, PW2);
    await pn.flush();
    store.setVault(id, oldToken);
    await pn.lock();
    clock.t += 181 * 86_400_000;
    await expect(pn.resetPasswordWithRecovery(r1.recoveryCode!, PW3)).rejects.toBeInstanceOf(VaultUnreadableError);
  });

  it("poprawki L-2: istniejący poprzedni nagłówek dostaje flagę następcy, gdy epoka w dokumencie jest wyższa", async () => {
    const { meta } = await createVault(PW, { iterations: IT });
    writeVaultPin(meta);
    const pin = readVaultPin()!;
    // Ten sam skarbiec po zmianie hasła: ten sam `vid` (K8), nowy klucz.
    const other = (await createVault(PW2, { iterations: IT, epoch: 1, vid: meta.vid })).meta;
    expect(rememberPrevHeader(pin, other)).toBe(true);
    expect(readPrevHeaders()[0].successor).toBeUndefined();
    const successor = { ...other, epoch: 2 };
    expect(rememberPrevHeader(pin, successor)).toBe(true);
    expect(readPrevHeaders()).toHaveLength(1);
    expect(readPrevHeaders()[0].successor).toBe(true);
  });

  it("K8: inny skarbiec z wyższą epoką nie jest następcą — odzysk drugiego skarbca zostaje proponowany", async () => {
    const { meta } = await createVault(PW, { iterations: IT });
    writeVaultPin(meta);
    const pin = readVaultPin()!;
    expect(pin.vid).toBe(meta.vid);
    const otherVault = (await createVault(PW2, { iterations: IT, epoch: 3 })).meta;
    expect(otherVault.vid).not.toBe(meta.vid);
    expect(rememberPrevHeader(pin, otherVault)).toBe(true);
    expect(readPrevHeaders()[0].successor).toBeUndefined();
  });

  it("K8: ten sam `vid` przy równej albo niższej epoce nie jest następcą; zły `vid` w pinie jest pomijany", async () => {
    const { meta } = await createVault(PW, { iterations: IT, epoch: 3 });
    writeVaultPin(meta);
    const pin = readVaultPin()!;
    const same = (await createVault(PW2, { iterations: IT, epoch: 3, vid: meta.vid })).meta;
    expect(rememberPrevHeader(pin, same)).toBe(true);
    const lower = (await createVault(PW3, { iterations: IT, epoch: 2, vid: meta.vid })).meta;
    expect(rememberPrevHeader(pin, lower)).toBe(true);
    expect(readPrevHeaders().every((h) => !h.successor)).toBe(true);
    localStorage.setItem(SKARBIEC.pin, JSON.stringify({ ...JSON.parse(localStorage.getItem(SKARBIEC.pin)!), vid: "zły" }));
    expect(readVaultPin()!.vid).toBeUndefined();
  });

  it("K8: zmiana samego `vid` w dokumencie nie blokuje sesji ani nie zmienia werdyktu pinu; reset kodem zachowuje `vid`", async () => {
    const d = fresh();
    const { recoveryCode } = await d.pn.setup(PW);
    const m0 = d.store.getVaultMeta() as VaultMeta;
    d.store.setVaultMeta({ ...m0, vid: "A".repeat(22) });
    await new Promise((r) => setTimeout(r, 50));
    expect(d.pn.isUnlocked()).toBe(true);
    expect(comparePin(readVaultPin(), d.store.getVaultMeta() as VaultMeta)).toBe("same");
    await d.pn.resetPasswordWithRecovery(recoveryCode!, PW2);
    expect((d.store.getVaultMeta() as VaultMeta).vid).toBe("A".repeat(22));
  });

  it("K8: bez `vid` po którejś stronie (skarbiec sprzed K8) — dawna reguła z epoki", async () => {
    const { meta } = await createVault(PW, { iterations: IT });
    const { vid: _drop, ...old } = meta;
    writeVaultPin(old);
    const pin = readVaultPin()!;
    expect(pin.vid).toBeUndefined();
    const next = (await createVault(PW2, { iterations: IT, epoch: 2 })).meta;
    expect(rememberPrevHeader(pin, next)).toBe(true);
    expect(readPrevHeaders()[0].successor).toBe(true);
  });

  it("K8: zmiana hasła zachowuje `vid`; skarbiec sprzed K8 dostaje go przy zmianie; zły `vid` w dokumencie nie psuje odblokowania", async () => {
    const d = fresh();
    await d.pn.setup(PW);
    const vid0 = (d.store.getVaultMeta() as VaultMeta).vid;
    expect(vid0).toMatch(/^[A-Za-z0-9_-]{22}$/);
    await d.pn.changePassword(PW, PW2);
    expect((d.store.getVaultMeta() as VaultMeta).vid).toBe(vid0);
    // Skarbiec sprzed K8: bez `vid` w dokumencie.
    const { vid: _v, ...noVid } = d.store.getVaultMeta() as VaultMeta;
    d.store.setVaultMeta(noVid);
    const fresh2 = d.make();
    await fresh2.unlock(PW2);
    await fresh2.changePassword(PW2, PW3);
    const vid1 = (d.store.getVaultMeta() as VaultMeta).vid;
    expect(vid1).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(vid1).not.toBe(vid0);
    // Zły kształt `vid` (insider) — metadane dalej poprawne, odblokowanie działa.
    d.store.setVaultMeta({ ...(d.store.getVaultMeta() as VaultMeta), vid: 42 });
    const fresh3 = d.make();
    await fresh3.unlock(PW3);
    expect(fresh3.isUnlocked()).toBe(true);
  });
});
