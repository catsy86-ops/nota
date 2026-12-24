/**
 * O-1 (`docs-zrobione/plan-o1-privatenotes.md`, krok 0): testy charakteryzujące granice przed podziałem `privateNotes.ts`
 * na moduły. Opisują dzisiejsze zachowanie, którego przenoszenie kodu nie może zmienić: kolejność `emit`, sesja
 * kopii, jedno odszyfrowanie naraz, blokada wygrywająca z resetem hasła, odroczone zagęszczenie bazy po `lockNote`
 * i kopie robione w trakcie zmiany hasła.
 */
import { describe, it, expect, beforeEach, vi } from "vitest";
import { createYjsStore } from "@/lib/yjsStore";
import { createPrivateNotes } from "@/lib/privateNotes";
import { createVersionsStore } from "@/lib/versionsStore";
import type { Note } from "@/lib/types/note";

const IT = 1000;
const PW = "hasło-do-testów-12345";
const PW2 = "nowe-hasło-98765-abc";
const BASE = { title: "T", content: "treść", checklist: [], labels: [] };

function makeNote(over: Partial<Note> = {}): Note {
  return {
    id: "n1", title: "Tytuł", content: "Treść", color: "default", pinned: false, archived: false, trashed: false,
    trashedAt: null, labels: [], reminder: null, priority: "none", images: [], checklist: [], folderId: null,
    order: 0, createdAt: 1_000, updatedAt: 1_000, ...over,
  };
}

function fresh() {
  const store = createYjsStore(`vault-o1-${crypto.randomUUID()}`);
  const versions = createVersionsStore(`vault.o1.${crypto.randomUUID()}.`);
  const pn = createPrivateNotes(store, { iterations: IT, minIterations: IT, writeDelayMs: 5, versions });
  return { store, pn };
}

/** Fazy widziane przez słuchacza przy każdym `emit`. */
function phases(pn: ReturnType<typeof fresh>["pn"]): { seen: string[]; stop: () => void } {
  const seen: string[] = [];
  const stop = pn.subscribe(() => seen.push(pn.getSnapshot().phase));
  return { seen, stop };
}

beforeEach(() => { localStorage.clear(); });

describe("O-1: kolejność emit i stan sesji", () => {
  it("lock: słuchacz widzi najpierw „locking”, potem „locked”; unlock kończy się „unlocked”", async () => {
    const { pn } = fresh();
    await pn.setup(PW);
    const lockSeen = phases(pn);
    await pn.lock();
    lockSeen.stop();
    expect(lockSeen.seen[0]).toBe("locking");
    expect(lockSeen.seen.at(-1)).toBe("locked");
    expect(lockSeen.seen).not.toContain("unlocked");

    const unlockSeen = phases(pn);
    await pn.unlock(PW);
    unlockSeen.stop();
    expect(unlockSeen.seen.at(-1)).toBe("unlocked");
    expect(pn.getSnapshot().version).toBeGreaterThan(0);
  });

  it("copySession: prawda w tej sesji, fałsz po blokadzie i po zmianie hasła; nowa sesja daje nowe „prawda”", async () => {
    const { pn } = fresh();
    await pn.setup(PW);
    const first = pn.copySession();
    expect(first()).toBe(true);
    await pn.lock();
    expect(first()).toBe(false);

    await pn.unlock(PW);
    expect(first()).toBe(false);
    const second = pn.copySession();
    expect(second()).toBe(true);
    await pn.changePassword(PW, PW2);
    expect(second()).toBe(false);
    expect(pn.copySession()()).toBe(true);
  });

  it("ensureDecrypted: dwa wywołania naraz dla nowego szyfrogramu dzielą jedno odszyfrowanie", async () => {
    const { store, pn } = fresh();
    await pn.setup(PW);
    const id = (await pn.createNote({ ...BASE, content: "raz" }))!;
    await pn.flush();
    // Drugie urządzenie (ta sama baza) zapisuje nowy szyfrogram — tej sesji jeszcze nieznany.
    const other = createPrivateNotes(store, { iterations: IT, minIterations: IT, writeDelayMs: 5, versions: createVersionsStore(`vault.o1b.${crypto.randomUUID()}.`) });
    await other.unlock(PW);
    await other.ensureDecrypted({ id, vault: store.getVault(id)! });
    store.patchNote(id, { content: "dwa" });
    await other.flush();
    const note = { id, vault: store.getVault(id)! };
    const a = pn.ensureDecrypted(note);
    const b = pn.ensureDecrypted(note);
    expect(b).toBe(a);
    await Promise.all([a, b]);
    expect(pn.peek(id)?.content).toBe("dwa");
    // Odszyfrowana: kolejne wywołanie nie czeka na nic.
    await expect(pn.ensureDecrypted(note)).resolves.toBeUndefined();
  });
});

describe("O-1: wyścigi ze zmianą hasła", () => {
  it("blokada w trakcie resetu kodem awaryjnym wygrywa — hasło zmienione, skarbiec zablokowany", async () => {
    const { pn } = fresh();
    const { recoveryCode } = await pn.setup(PW);
    const id = (await pn.createNote(BASE))!;
    const reset = pn.resetPasswordWithRecovery(recoveryCode!, PW2);
    await pn.lock();
    await reset;
    expect(pn.isUnlocked()).toBe(false);
    expect(pn.peek(id)).toBeUndefined();
    await pn.unlock(PW2);
    expect(pn.peek(id)?.content).toBe("treść");
  });

  it("kopia notatki w trakcie zmiany hasła: albo jej nie ma, albo da się ją odczytać nowym hasłem", async () => {
    const { store, pn } = fresh();
    await pn.setup(PW);
    const src = (await pn.createNote({ ...BASE, content: "źródło" }))!;
    await pn.flush();
    let done = false;
    const change = pn.changePassword(PW, PW2).finally(() => { done = true; });
    const copies: string[] = [];
    let refused = 0;
    while (!done) {
      const copy = await pn.duplicate(src);
      if (copy) copies.push(copy); else refused++;
      await new Promise((r) => setTimeout(r, 0));
    }
    await change;
    expect(copies.length + refused).toBeGreaterThan(0);
    await pn.flush();
    await pn.lock();
    await pn.unlock(PW2);
    for (const id of copies) {
      await pn.ensureDecrypted({ id, vault: store.getVault(id)! });
      expect(pn.isUndecryptable(id)).toBe(false);
      expect(pn.peek(id)?.content).toBe("źródło");
    }
  });
});

describe("O-1: odroczone zagęszczenie bazy po lockNote", () => {
  it("dwie blokady notatek pod rząd dają jedno compactPersistence, dopiero po ok. 1,5 s", async () => {
    const { store, pn } = fresh();
    store.upsertNote(makeNote({ id: "a" }));
    store.upsertNote(makeNote({ id: "b" }));
    await pn.setup(PW);
    const compact = vi.spyOn(store, "compactPersistence").mockResolvedValue(undefined as never);
    expect(await pn.lockNote("a")).toEqual({ ok: true });
    expect(await pn.lockNote("b")).toEqual({ ok: true });
    expect(compact).not.toHaveBeenCalled();
    await new Promise((r) => setTimeout(r, 1700));
    expect(compact).toHaveBeenCalledTimes(1);
  });
});
