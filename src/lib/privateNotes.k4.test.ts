/**
 * K4 planu Skarbca krypto (§3.5 pkt 3, test 3 z §6): dwa skarbce założone offline (oba z epoką 1). Wygrywa nagłówek
 * drugiego urządzenia; to urządzenie ma swój poprzedni nagłówek w `pin.prev` i odzyskuje nim swoje notatki — hasłem
 * albo kodem awaryjnym, na osobnym liczniku prób.
 */
import { describe, it, expect, beforeEach } from "vitest";
import { createYjsStore } from "@/lib/yjsStore";
import { createPrivateNotes } from "@/lib/privateNotes";
import { createVersionsStore } from "@/lib/versionsStore";
import { readPrevHeaders } from "@/lib/vaultPin";
import type { VaultMeta } from "@/lib/vault";

const IT = 1000;
const PW_HERE = "hasło-tego-urządzenia-1";
const PW_THERE = "hasło-drugiego-urządzenia-2";

function make(store = createYjsStore(`vault-k4-${crypto.randomUUID()}`)) {
  const versions = createVersionsStore(`vault.k4.${crypto.randomUUID()}.`);
  return { store, pn: createPrivateNotes(store, { iterations: IT, minIterations: IT, writeDelayMs: 5, versions }) };
}

/**
 * Urządzenie z własnym skarbcem i notatką; potem przychodzi nagłówek skarbca z drugiego urządzenia (wygrał scalanie)
 * i użytkownik odblokowuje hasłem tamtego skarbca. Zwraca id notatki tego urządzenia i jego kod awaryjny.
 */
async function lostVault() {
  const there = make();
  await there.pn.setup(PW_THERE);
  const thereMeta = there.store.getVaultMeta() as VaultMeta;
  localStorage.clear();
  const here = make();
  const { recoveryCode } = await here.pn.setup(PW_HERE);
  const id = (await here.pn.createNote({ title: "Moja", content: "z tego urządzenia", checklist: [], labels: [] }))!;
  await here.pn.lock();
  here.store.setVaultMeta(thereMeta);
  await here.pn.unlock(PW_THERE);
  return { ...here, id, recoveryCode: recoveryCode! };
}

beforeEach(() => { localStorage.clear(); });

describe("K4 — dwa skarbce offline", () => {
  it("przed odzyskiem: notatka nieczytelna, poprzedni nagłówek zapamiętany, propozycja widoczna", async () => {
    const d = await lostVault();
    expect(d.pn.isUndecryptable(d.id)).toBe(true);
    expect(readPrevHeaders()).toHaveLength(1);
    expect(await d.pn.foreignOffer()).toMatchObject({ notes: 1, withRecovery: true });
  });

  it("hasło drugiego skarbca: wpis foreign, notatka czytelna i oznaczona, propozycja znika", async () => {
    const d = await lostVault();
    expect(await d.pn.recoverForeign({ password: PW_HERE })).toEqual({ recovered: 1 });
    expect(d.pn.peek(d.id)?.content).toBe("z tego urządzenia");
    expect(d.pn.recoveredInfo(d.id)).toBeDefined();
    const chain = d.store.getRetiredEntries();
    expect(chain).toHaveLength(1);
    expect((chain[0][1] as { src: string }).src).toBe("foreign");
    expect(await d.pn.foreignOffer()).toBeNull();
    // Na innej instancji (np. drugim urządzeniu po synchronizacji) notatka też jest czytelna — szyfrogram przeszyfrowany.
    await d.pn.flush();
    await d.pn.lock();
    const other = make(d.store);
    await other.pn.unlock(PW_THERE);
    expect(other.pn.peek(d.id)?.content).toBe("z tego urządzenia");
  });

  it("kod awaryjny drugiego skarbca też działa", async () => {
    const d = await lostVault();
    expect(await d.pn.recoverForeign({ recoveryCode: d.recoveryCode })).toEqual({ recovered: 1 });
    expect(d.pn.isUndecryptable(d.id)).toBe(false);
  });

  it("złe hasło: osobny licznik prób, zwykłe odblokowanie nie jest dławione", async () => {
    const d = await lostVault();
    for (let i = 0; i < 3; i++) await expect(d.pn.recoverForeign({ password: "zle-haslo-123456" })).rejects.toMatchObject({ code: "bad-password" });
    expect(localStorage.getItem("kaczy.vault.foreignAttempts.v1")).toContain("fails");
    expect(localStorage.getItem("kaczy.vault.attempts.v1")).toBeNull();
    await expect(d.pn.recoverForeign({ password: PW_HERE })).rejects.toThrow(/prób|Spróbuj|throttl/i);
    await d.pn.lock();
    await d.pn.unlock(PW_THERE);
    expect(d.pn.phase()).toBe("unlocked");
  });

  it("nagłówek z pinu sprzed K1 (bez iter) — KDF ze stałej, nigdy z dokumentu", async () => {
    const d = await lostVault();
    const prev = JSON.parse(localStorage.getItem("kaczy.vault.pin.prev.v1")!) as Record<string, unknown>[];
    delete prev[0].iter;
    localStorage.setItem("kaczy.vault.pin.prev.v1", JSON.stringify(prev));
    // Skarbiec testowy ma IT iteracji, więc stała produkcyjna (600 000) daje inny klucz — hasło „nie pasuje”, nic nie pęka.
    await expect(d.pn.recoverForeign({ password: PW_HERE })).rejects.toMatchObject({ code: "bad-password" });
    expect(d.pn.isUndecryptable(d.id)).toBe(true);
  });

  it("bez poprzedniego nagłówka nie ma propozycji ani odzysku", async () => {
    const d = await lostVault();
    localStorage.removeItem("kaczy.vault.pin.prev.v1");
    expect(await d.pn.foreignOffer()).toBeNull();
    await expect(d.pn.recoverForeign({ password: PW_HERE })).rejects.toThrow(/innego skarbca/);
  });

  it("przegląd M-1: retiredAt wpisu foreign z zegara, nie z podrzuconych wpisów dokumentu", async () => {
    const d = await lostVault();
    d.store.doc.getMap<unknown>("vault").set("retired:1:smiec", { retiredAt: 4e15 });
    const t0 = Date.now();
    await d.pn.recoverForeign({ password: PW_HERE });
    const foreign = d.store.getRetiredEntries().map(([, v]) => v as { src?: string; retiredAt: number }).find((v) => v.src === "foreign")!;
    expect(foreign.retiredAt).toBeGreaterThanOrEqual(t0);
    expect(foreign.retiredAt).toBeLessThan(t0 + 60_000);
  });

  it("przegląd M-2c: klucz, który nie otwiera żadnej nieczytelnej notatki, nie jest zapisywany", async () => {
    const d = await lostVault();
    d.store.setVault(d.id, "v2.AAAAAAAAAAAAAAAA.BBBBBBBBBBBBBBBBBBBBBBBB");
    await d.pn.lock();
    await d.pn.unlock(PW_THERE);
    await expect(d.pn.recoverForeign({ password: PW_HERE })).rejects.toThrow(/żadna z nieczytelnych/);
    expect(d.store.getRetiredEntries()).toHaveLength(0);
  });

  it("przegląd L-3: nagłówek ze zbyt słabym KDF nie zasłania właściwego; sukces zeruje licznik prób", async () => {
    const d = await lostVault();
    await expect(d.pn.recoverForeign({ password: "zle-haslo-123456" })).rejects.toMatchObject({ code: "bad-password" });
    const prev = JSON.parse(localStorage.getItem("kaczy.vault.pin.prev.v1")!) as Record<string, unknown>[];
    localStorage.setItem("kaczy.vault.pin.prev.v1", JSON.stringify([{ ...prev[0], salt: "x".repeat(22), iter: 10, at: (prev[0].at as number) + 1 }, prev[0]]));
    expect(await d.pn.recoverForeign({ password: PW_HERE })).toEqual({ recovered: 1 });
    expect(localStorage.getItem("kaczy.vault.foreignAttempts.v1")).toBeNull();
  });
});

describe("K4 — decyzja 2026-11-29: zwykła zmiana hasła usuwa wpis foreign", () => {
  it("po odzysku drugiego skarbca zwykła zmiana hasła nie zachowuje jego klucza; notatka zostaje czytelna (przeszyfrowana)", async () => {
    const d = await lostVault();
    await d.pn.recoverForeign({ password: PW_HERE });
    await d.pn.flush();
    expect(d.store.getRetiredEntries()).toHaveLength(1);
    await d.pn.changePassword(PW_THERE, "nowe-hasło-po-odzysku-9");
    expect(d.store.getRetiredEntries()).toHaveLength(0);
    expect(d.pn.peek(d.id)?.content).toBe("z tego urządzenia");
  });
});
