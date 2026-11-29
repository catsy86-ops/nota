/** K6.2 planu Skarbca krypto (§4.2, §6 pkt 10 i 10a): odśmiecanie blobów plików skarbca. */
import { describe, expect, it } from "vitest";
import { createImageStore, GC_GRACE_MS, type StoredImage } from "./imageStore";
import { planVaultGc, type VaultGcView } from "./vaultBlobGc";
import { VAULT_BLOB_MIME, VAULT_ORPHAN_HOLD_MS, encryptVaultFile } from "./vaultFiles";

const A = "a".repeat(64);
const B = "b".repeat(64);
const C = "c".repeat(64);
const NOW = 1_000_000_000_000;
const DAY = 86_400_000;
const nv1 = new Uint8Array([0x4e, 0x56, 0x31, ...new Array(40).fill(7)]);
const vaultRec: StoredImage = { bytes: nv1.buffer, type: VAULT_BLOB_MIME, addedAt: 0 };
// Jawny załącznik, który przypadkiem zaczyna się od „NV1” (przegląd K6.1, M-2).
const plainNv1: StoredImage = { bytes: nv1.slice().buffer, type: "text/plain", addedAt: 0 };
const view = (over: Partial<VaultGcView> = {}): VaultGcView => ({ mayDelete: true, manifestRefs: new Set(), listedRefs: new Set(), ...over });
const all = () => true;

describe("reguła odśmiecania blobów skarbca (K6.2)", () => {
  it("skarbiec zablokowany albo niepełny: każdy blob skarbca chroniony, jawny NV1 nie; mapa sierot bez zmian", () => {
    const prev = { [A]: NOW - 40 * DAY };
    const plan = planVaultGc(view({ mayDelete: false, listedRefs: new Set([A]) }), prev, NOW, all);
    expect(plan.keep(B, vaultRec)).toBe(true);
    expect(plan.keep(B, plainNv1)).toBe(false);
    expect(plan.orphans).toEqual(prev);
    // Przegląd K6.2, M-2: przy nieznanych manifestach jawna lista też chroni (typ rekordu mógł zmienić peer).
    expect(plan.used.has(A)).toBe(true);
  });

  it("manifest trafia do używanych; blob skarbca spoza manifestu i listy — 30 dni od pierwszego wykrycia (przegląd poprawek K7, L-3)", () => {
    const seen: Record<string, number>[] = [];
    const plan = planVaultGc(view({ manifestRefs: new Set([A]) }), {}, NOW, all, (o) => seen.push({ ...o }));
    expect([...plan.used]).toEqual([A]);
    expect(plan.keep(B, vaultRec)).toBe(true);
    expect(plan.orphans).toEqual({ [B]: NOW });
    expect(seen).toEqual([{ [B]: NOW }]);
    // Jawny plik z nagłówkiem NV1 nie dostaje ochrony skarbca.
    expect(plan.keep(C, plainNv1)).toBe(false);
    // Po 30 dniach od wykrycia — już nie chroniony.
    const later = planVaultGc(view({ manifestRefs: new Set([A]) }), plan.orphans, NOW + VAULT_ORPHAN_HOLD_MS, all);
    expect(later.keep(B, vaultRec)).toBe(false);
  });

  it("„plik bez opisu”: chroniony 30 dni od pierwszego wykrycia, potem nie", () => {
    const first = planVaultGc(view({ listedRefs: new Set([A]) }), {}, NOW, all);
    expect(first.orphans).toEqual({ [A]: NOW });
    expect(first.keep(A, vaultRec)).toBe(true);
    const later = planVaultGc(view({ listedRefs: new Set([A]) }), first.orphans, NOW + VAULT_ORPHAN_HOLD_MS, all);
    expect(later.orphans).toEqual({ [A]: NOW });
    expect(later.keep(A, vaultRec)).toBe(false);
    // Rekord innego typu pod tym samym kluczem nie dostaje ochrony skarbca.
    expect(first.keep(A, plainNv1)).toBe(false);
  });

  it("sierota wraca do manifestu albo znika z magazynu — wypada z mapy; data z przyszłości liczona od teraz", () => {
    const plan = planVaultGc(view({ manifestRefs: new Set([A]), listedRefs: new Set([A, B, C]) }), { [A]: NOW - DAY, [B]: NOW + 99 * DAY }, NOW, (h) => h !== C);
    expect(plan.orphans).toEqual({ [B]: NOW });
  });

  it("w magazynie: blob skarbca zostaje przy zablokowanym skarbcu, jawny plik z nagłówkiem NV1 jest sprzątany", async () => {
    const store = createImageStore(`vault-gc-${crypto.randomUUID()}`);
    const enc = await encryptVaultFile(new TextEncoder().encode("tajne"));
    const vaultRef = await store.putBytes(enc.bytes, VAULT_BLOB_MIME);
    const plainRef = await store.putBytes(new TextEncoder().encode("NV1 to nie jest skarbiec, tylko tekst"), "text/plain");
    const later = Date.now() + GC_GRACE_MS + 1;
    const locked = planVaultGc(view({ mayDelete: false }), {}, later, store.has);
    expect(await store.unusedFiles(new Set(), later, undefined, locked.keep)).toMatchObject({ count: 1 });
    expect(await store.collectGarbage(new Set(), later, undefined, { force: true, keep: locked.keep })).toBe(1);
    expect(store.has(vaultRef)).toBe(true);
    expect(store.has(plainRef)).toBe(false);
    // Odblokowany, kompletny, blob poza manifestem i poza vaultBlobs — najpierw 30 dni od wykrycia, potem sprzątany.
    const open = planVaultGc(view(), {}, later, store.has);
    expect(await store.collectGarbage(new Set(), later, undefined, { force: true, keep: open.keep })).toBe(0);
    expect(open.orphans).toHaveProperty(vaultRef);
    const after = later + VAULT_ORPHAN_HOLD_MS;
    const expired = planVaultGc(view(), open.orphans, after, store.has);
    expect(await store.collectGarbage(new Set(), after, undefined, { force: true, keep: expired.keep })).toBe(1);
    expect(store.has(vaultRef)).toBe(false);
  });
});
