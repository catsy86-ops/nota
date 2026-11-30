/**
 * K3 planu Skarbca krypto: odczyt notatki zapisanej wycofanym kluczem (§3.4), znacznik `recovered`, przeszyfrowanie
 * z CAS bez `updatedAt`, ponowienie po zmianie `retired:*`, wygaszanie i sprzątanie łańcucha (§3.6), kopia lokalna.
 */
import { describe, it, expect, beforeEach, vi } from "vitest";
import { createYjsStore } from "@/lib/yjsStore";
import { createPrivateNotes } from "@/lib/privateNotes";
import { createVersionsStore } from "@/lib/versionsStore";
import { getSecurityEvents } from "@/lib/diagnostics";

const IT = 1000;
const PW = "hasło-do-testów-12345";
const PW2 = "nowe-hasło-98765-abc";
const PW3 = "trzecie-hasło-55555-x";
const DAY = 86_400_000;

function fresh(clock?: { t: number }) {
  const store = createYjsStore(`vault-k3-${crypto.randomUUID()}`);
  const versions = createVersionsStore(`vault.k3.${crypto.randomUUID()}.`);
  const make = () => createPrivateNotes(store, { iterations: IT, minIterations: IT, writeDelayMs: 5, versions, ...(clock ? { now: () => clock.t } : {}) });
  return { store, pn: make(), make };
}

const updatedAt = (store: ReturnType<typeof createYjsStore>, id: string) => store.doc.getMap<import("yjs").Map<unknown>>("notes").get(id)!.get("updatedAt");

/** Skarbiec z jedną notatką; zwraca żeton sprzed resetu kodem (pod kluczem, który reset wycofa). */
async function withRetiredNote(d: ReturnType<typeof fresh>) {
  const { recoveryCode } = await d.pn.setup(PW);
  const id = (await d.pn.createNote({ title: "Stara", content: "przed resetem", checklist: [], labels: [] }))!;
  const oldToken = d.store.getVault(id)!;
  const r = await d.pn.resetPasswordWithRecovery(recoveryCode!, PW2);
  return { id, oldToken, recoveryCode: r.recoveryCode };
}

beforeEach(() => { localStorage.clear(); });

describe("K3 — odzysk spóźnionego zapisu", () => {
  it("żeton pod wycofanym kluczem: czytelny, oznaczony, w dzienniku i przeszyfrowany bez zmiany updatedAt", async () => {
    const d = fresh();
    const { id, oldToken } = await withRetiredNote(d);
    d.store.setVault(id, oldToken);
    const before = updatedAt(d.store, id);
    await d.pn.ensureDecrypted({ id, vault: oldToken });
    expect(d.pn.peek(id)?.content).toBe("przed resetem");
    expect(d.pn.isUndecryptable(id)).toBe(false);
    expect(d.pn.recoveredInfo(id)).toMatchObject({ epoch: 1 });
    expect(getSecurityEvents().some((e) => e.kind === "vault-late-write-recovered" && e.detail?.includes(id))).toBe(true);
    await d.pn.flush();
    expect(d.store.getVault(id)).not.toBe(oldToken);
    expect(updatedAt(d.store, id)).toBe(before);
    // Widok karty nie dostaje znacznika (karta składa `{ ...note, ...content }`).
    expect(d.pn.peek(id)).not.toHaveProperty("recovered");
  });

  it("znacznik jest w zaszyfrowanej treści: inna instancja go widzi, potwierdzenie go zdejmuje", async () => {
    const d = fresh();
    const { id, oldToken } = await withRetiredNote(d);
    d.store.setVault(id, oldToken);
    await d.pn.ensureDecrypted({ id, vault: oldToken });
    await d.pn.flush();
    await d.pn.lock();
    const other = d.make();
    await other.unlock(PW2);
    expect(other.recoveredInfo(id)).toBeDefined();
    other.confirmRecovered(id);
    expect(other.recoveredInfo(id)).toBeUndefined();
    await other.flush();
    await other.lock();
    const third = d.make();
    await third.unlock(PW2);
    expect(third.recoveredInfo(id)).toBeUndefined();
    expect(third.peek(id)?.content).toBe("przed resetem");
  });

  it("edycja w trakcie odzysku wygrywa — przeszyfrowanie z CAS nic nie nadpisuje", async () => {
    const d = fresh();
    const { id, oldToken } = await withRetiredNote(d);
    d.store.setVault(id, oldToken);
    await d.pn.ensureDecrypted({ id, vault: oldToken });
    d.store.patchNote(id, { content: "edycja użytkownika" });
    await d.pn.flush();
    await d.pn.lock();
    const other = d.make();
    await other.unlock(PW2);
    expect(other.peek(id)?.content).toBe("edycja użytkownika");
    // Edycja nie zdejmuje znacznika — robi to tylko potwierdzenie.
    expect(other.recoveredInfo(id)).toBeDefined();
  });

  it("zwykła zmiana hasła („hasło mogło wyciec”): żeton pod starym kluczem zostaje nieczytelny", async () => {
    const d = fresh();
    await d.pn.setup(PW);
    const id = (await d.pn.createNote({ title: "", content: "x", checklist: [], labels: [] }))!;
    const oldToken = d.store.getVault(id)!;
    await d.pn.changePassword(PW, PW2);
    d.store.setVault(id, oldToken);
    await d.pn.ensureDecrypted({ id, vault: oldToken });
    expect(d.pn.isUndecryptable(id)).toBe(true);
    expect(localStorage.getItem("kaczy.vault.retired.v1")).toBeNull();
  });

  it("wpis retired:* pojawia się później (synchronizacja) — notatka z `failed` odczytana ponownie", async () => {
    const d = fresh();
    const { id, oldToken } = await withRetiredNote(d);
    const vaultMap = d.store.doc.getMap<unknown>("vault");
    const [[mk, entry]] = d.store.getRetiredEntries();
    vaultMap.delete(mk);
    await d.pn.lock();
    localStorage.removeItem("kaczy.vault.retired.v1");
    d.store.setVault(id, oldToken);
    await d.pn.unlock(PW2);
    expect(d.pn.isUndecryptable(id)).toBe(true);
    vaultMap.set(mk, entry);
    await vi.waitFor(() => expect(d.pn.isUndecryptable(id)).toBe(false));
    expect(d.pn.recoveredInfo(id)).toBeDefined();
  });

  it("zmiana hasła po odzysku w sesji: notatka czytelna starym kluczem przechodzi do nowego (bez VaultUnreadableError)", async () => {
    const d = fresh();
    const { id, oldToken } = await withRetiredNote(d);
    await d.pn.flush();
    d.store.setVault(id, oldToken);
    await d.pn.changePassword(PW2, PW3);
    await d.pn.lock();
    const other = d.make();
    await other.unlock(PW3);
    expect(other.peek(id)?.content).toBe("przed resetem");
    expect(other.recoveredInfo(id)).toBeDefined();
  });
});

describe("K3 — wygaszanie, sprzątanie, kopia lokalna (§3.6)", () => {
  it("wpis po 90 dniach usunięty z dokumentu i z kopii lokalnej przy odblokowaniu", async () => {
    const clock = { t: Date.now() };
    const d = fresh(clock);
    await withRetiredNote(d);
    expect(d.store.getRetiredEntries()).toHaveLength(1);
    await d.pn.lock();
    clock.t += 91 * DAY;
    await d.pn.unlock(PW2);
    expect(d.store.getRetiredEntries()).toHaveLength(0);
    expect(localStorage.getItem("kaczy.vault.retired.v1")).toBeNull();
  });

  it("niepuste `failed` trzyma wpis do 180 dni, potem i tak usunięty", async () => {
    const clock = { t: Date.now() };
    const d = fresh(clock);
    const { id } = await withRetiredNote(d);
    await d.pn.lock();
    d.store.setVault(id, "v2.AAAAAAAAAAAAAAAA.BBBBBBBBBBBBBBBBBBBBBBBB");
    clock.t += 100 * DAY;
    await d.pn.unlock(PW2);
    expect(d.pn.isUndecryptable(id)).toBe(true);
    expect(d.store.getRetiredEntries()).toHaveLength(1);
    await d.pn.lock();
    clock.t += 81 * DAY;
    await d.pn.unlock(PW2);
    expect(d.store.getRetiredEntries()).toHaveLength(0);
  });

  it("śmieci w łańcuchu usuwane przy odblokowaniu (także ponad próg 16), poprawny wpis zostaje", async () => {
    const d = fresh();
    await withRetiredNote(d);
    await d.pn.lock();
    const vaultMap = d.store.doc.getMap<unknown>("vault");
    for (let i = 0; i < 20; i++) vaultMap.set(`retired:${i + 1}:smiec${i}`, { v: 1 });
    await d.pn.unlock(PW2);
    // Najwyżej 16 na odblokowanie — po dwóch odblokowaniach zostaje sam poprawny wpis.
    await d.pn.lock();
    await d.pn.unlock(PW2);
    expect(d.store.getRetiredEntries()).toHaveLength(1);
  });

  it("wpis zniknął z dokumentu — wraca z kopii lokalnej, gdy odpakowuje się bieżącym kluczem", async () => {
    const d = fresh();
    const { id, oldToken } = await withRetiredNote(d);
    const [[mk]] = d.store.getRetiredEntries();
    await d.pn.lock();
    d.store.doc.getMap<unknown>("vault").delete(mk);
    d.store.setVault(id, oldToken);
    await d.pn.unlock(PW2);
    expect(d.store.getRetiredEntries().map(([k]) => k)).toEqual([mk]);
    await vi.waitFor(() => expect(d.pn.isUndecryptable(id)).toBe(false));
  });

  it("kopia lokalna po terminie nie odtwarza wpisu (C-26)", async () => {
    const clock = { t: Date.now() };
    const d = fresh(clock);
    await withRetiredNote(d);
    const [[mk]] = d.store.getRetiredEntries();
    await d.pn.lock();
    d.store.doc.getMap<unknown>("vault").delete(mk);
    clock.t += 91 * DAY;
    await d.pn.unlock(PW2);
    expect(d.store.getRetiredEntries()).toHaveLength(0);
  });
});

describe("K3 — limit prób (C-6)", () => {
  it("zalew śmieciowych szyfrogramów: najwyżej 200 prób starymi kluczami na odblokowanie, odblokowanie kończy się", async () => {
    const d = fresh();
    await withRetiredNote(d);
    await d.pn.lock();
    const notes = d.store.doc.getMap<import("yjs").Map<unknown>>("notes");
    const [first] = d.store.lockedNoteIds();
    const tpl = notes.get(first)!;
    const Y = await import("yjs");
    d.store.doc.transact(() => {
      for (let i = 0; i < 210; i++) {
        const y = new Y.Map<unknown>();
        for (const [k, v] of tpl.entries()) if (!(v instanceof Y.AbstractType)) y.set(k, v);
        y.set("vault", `v2.${"A".repeat(16)}.${String(i).padStart(24, "B")}`);
        notes.set(`smiec-${i}`, y);
      }
    });
    await d.pn.unlock(PW2);
    expect(d.pn.stats().undecryptable).toBe(210);
    expect(getSecurityEvents().some((e) => e.kind === "vault-retired-rejected" && e.detail.includes("200"))).toBe(true);
  });
});

describe("K3 — poprawki po przeglądzie", () => {
  it("M-1: usunięcie i ponowne dopisanie tego samego wpisu nie odnawia limitu prób", async () => {
    const d = fresh();
    await withRetiredNote(d);
    await d.pn.lock();
    const notes = d.store.doc.getMap<import("yjs").Map<unknown>>("notes");
    const Y = await import("yjs");
    const tpl = notes.get(d.store.lockedNoteIds()[0])!;
    d.store.doc.transact(() => {
      for (let i = 0; i < 205; i++) {
        const y = new Y.Map<unknown>();
        for (const [k, v] of tpl.entries()) if (!(v instanceof Y.AbstractType)) y.set(k, v);
        y.set("vault", `v2.${"A".repeat(16)}.${String(i).padStart(24, "B")}`);
        notes.set(`smiec-${i}`, y);
      }
    });
    await d.pn.unlock(PW2);
    const vaultMap = d.store.doc.getMap<unknown>("vault");
    const [[mk, entry]] = d.store.getRetiredEntries();
    let emits = 0;
    const off = d.pn.subscribe(() => { emits++; });
    const spy = vi.spyOn(crypto.subtle, "digest");
    vaultMap.delete(mk);
    vaultMap.set(mk, entry);
    await vi.waitFor(() => expect(emits).toBeGreaterThan(2), { timeout: 5000 }); // pod obciążeniem (pełny vitest + e2e) domyślna 1 s nie starcza
    await new Promise((r) => setTimeout(r, 200));
    // Ponowienie przeszło po `failed`, ale limit jest wyczerpany: żadnego skrótu żetonu ani próby starym kluczem
    // (przed poprawką: nowe 200 prób i 205 skrótów). Zostają skróty odcisku nagłówka przy wczytaniu łańcucha.
    expect(spy.mock.calls.length).toBeLessThan(10);
    expect(d.pn.stats().undecryptable).toBe(205);
    spy.mockRestore();
    off();
  });

  it("M-2: śmieci przed poprawnym wpisem nie czyszczą kopii lokalnej; usunięty wpis wraca", async () => {
    const d = fresh();
    await withRetiredNote(d);
    const [[mk]] = d.store.getRetiredEntries();
    await d.pn.lock();
    const vaultMap = d.store.doc.getMap<unknown>("vault");
    for (let i = 0; i < 70; i++) vaultMap.set(`retired:!${String(i).padStart(3, "0")}`, { v: 1 });
    await d.pn.unlock(PW2);
    expect(JSON.parse(localStorage.getItem("kaczy.vault.retired.v1") ?? "[]")).toHaveLength(1);
    await d.pn.lock();
    vaultMap.delete(mk);
    await d.pn.unlock(PW2);
    expect(d.store.getRetiredEntries().map(([k]) => k)).toContain(mk);
  });

  it("L-1: odzysk starego żetonu, gdy dokument ma już nowszy — stary nie trafia do pamięci", async () => {
    const d = fresh();
    const { id, oldToken } = await withRetiredNote(d);
    const current = d.store.getVault(id)!;
    await d.pn.ensureDecrypted({ id, vault: oldToken });
    expect(d.pn.recoveredInfo(id)).toBeUndefined();
    expect(d.store.getVault(id)).toBe(current);
  });

  it("L-3: zdjęcie blokady odmawia, dopóki odzyskana notatka nie jest sprawdzona", async () => {
    const d = fresh();
    const { id, oldToken } = await withRetiredNote(d);
    d.store.setVault(id, oldToken);
    await d.pn.ensureDecrypted({ id, vault: oldToken });
    expect(await d.pn.removeLock(id)).toBe(false);
    d.pn.confirmRecovered(id);
    expect(await d.pn.removeLock(id)).toBe(true);
  });
});
