import { logDiag } from "@/lib/diagnostics";
import { parseContent } from "@/lib/private/content";
import { REMOTE_LIMITS } from "@/lib/safeProjection";
import { decryptNoteString, isValidMeta, unlockWithPassword, unlockWithRecovery, vaultIdOf, VaultError, type VaultMeta } from "@/lib/vault";
import { yieldToMain } from "@/lib/yieldToMain";
import { comparePin, pinHeaderMeta, prevHeaderMeta, withPinnedIter, type PrevHeader, type VaultPin } from "@/lib/vaultPin";

/**
 * SK2 — wybór nagłówka do naprawy uszkodzonego skarbca. Bez Yjs, localStorage i zapisu: dostaje odczytane źródła,
 * oddaje kandydatów i plan. Zapis planu — `repair.ts`. Dziennik dostaje tylko źródło i kod błędu.
 */

export type RepairSource = "pin" | "prev" | "snapshot";
export type RepairSecret = { password: string } | { recoveryCode: string };

export interface RepairCandidate {
  source: RepairSource;
  /** Chwila zapisu poprzedniego nagłówka albo kopii dziennej; pin jej nie ma. */
  at?: number;
  meta: VaultMeta;
  /** Znany jest nowszy nagłówek tego samego skarbca — to hasło sprzed zmiany. */
  superseded: boolean;
}

export interface RepairPlan extends RepairCandidate {
  /** Ile z `total` zamkniętych notatek (razem z koszem) otwiera klucz tego nagłówka. */
  opened: number;
  total: number;
  /** Uszkodzona wartość, dla której powstał plan — zapis odmawia, gdy w dokumencie jest już inna. */
  damaged: unknown;
}

interface RepairSources {
  pin: VaultPin | null;
  prev: readonly PrevHeader[];
  /** Surowe nagłówki z kopii dziennych (niezaufane). */
  snapshots: readonly { at: number; meta: unknown }[];
  minIterations: number;
}

/** Ten sam nagłówek z kilku źródeł to jeden kandydat; `iter` i kod awaryjny liczą się, bo decydują, czym da się otworzyć. */
const identityOf = (m: VaultMeta) => JSON.stringify([m.epoch, m.salt, m.wrapped, m.check, m.iter, m.recovery ?? null]);

const newestFirst = <T extends { at: number }>(list: readonly T[]) => [...list].sort((a, b) => b.at - a.at);

/**
 * Kandydaci w kolejności pierwszeństwa przy remisie: pin, poprzednie nagłówki, kopie dzienne (od najnowszych). Pin sprzed
 * pól `iter` i `extra` idzie na koniec — kopia z tym samym kluczem zna prawdziwe `iter` i kod awaryjny.
 */
export function buildRepairCandidates({ pin, prev, snapshots, minIterations }: RepairSources): RepairCandidate[] {
  const found: { source: RepairSource; at?: number; meta: VaultMeta; successor?: boolean }[] = [];
  for (const h of newestFirst(prev)) {
    const meta = prevHeaderMeta(h);
    if (meta) found.push({ source: "prev", at: h.at, meta, successor: h.successor });
  }
  for (const { at, meta } of newestFirst(snapshots)) {
    if (!isValidMeta(meta)) continue;
    // Bez biometrii: starsza kopia może mieć passkey, który użytkownik potem usunął (np. po kradzieży telefonu).
    const { passkeys: _passkeys, ...rest } = meta;
    found.push({ source: "snapshot", at, meta: rest });
  }
  const pinMeta = pin && pinHeaderMeta(pin);
  if (pin && pinMeta) {
    const complete = pin.iter !== undefined && pin.extra !== "";
    if (complete) found.unshift({ source: "pin", meta: pinMeta });
    else found.push({ source: "pin", meta: pinMeta });
  }

  const unique = new Map<string, (typeof found)[number]>();
  for (const c of found) {
    // Klucz z pinu pod inną epoką: odblokowanie i tak by go odrzuciło (`refuseEpochOnly`).
    if (comparePin(pin, c.meta) === "epoch-only") continue;
    const meta = withPinnedIter(c.meta, pin).meta;
    // Kod awaryjny nie sprawdza `iter`, a po naprawie zbyt niskie zablokowałoby odblokowanie hasłem.
    if (meta.iter < minIterations) continue;
    const key = identityOf(meta);
    if (!unique.has(key)) unique.set(key, { ...c, meta });
  }
  const kept = [...unique.values()];
  return kept.map(({ successor, ...c }) => ({
    ...c,
    superseded: c.source === "prev" ? successor === true : kept.some((o) => o.source !== "prev" && isLater(o.meta, c.meta)),
  }));
}

/** Reguła następcy jak w `rememberPrevHeader`: przy obu `vid` — ten sam skarbiec i wyższa epoka, inaczej sama epoka. */
function isLater(a: VaultMeta, b: VaultMeta): boolean {
  const [va, vb] = [vaultIdOf(a), vaultIdOf(b)];
  return a.epoch > b.epoch && (!va || !vb || va === vb);
}

/** Klucz danych kandydata; `wrong` — hasło albo kod nie pasuje, `damaged` — tym nagłówkiem nie da się nic otworzyć. */
async function openCandidate(c: RepairCandidate, secret: RepairSecret, minIterations: number): Promise<CryptoKey | "wrong" | "damaged"> {
  try {
    return "password" in secret
      ? await unlockWithPassword(c.meta, secret.password, minIterations)
      : await unlockWithRecovery(c.meta, secret.recoveryCode);
  } catch (err) {
    const code = err instanceof VaultError ? err.code : err instanceof Error ? err.name : "error";
    if (code === "bad-password" || code === "bad-recovery") return "wrong";
    logDiag("warn", "vault", `naprawa skarbca: nagłówek pominięty (${c.source}, ${code})`);
    return "damaged";
  }
}

const YIELD_EVERY = 20;

/** Ile notatek otwiera klucz — ten sam warunek co przy odblokowaniu (szyfrogram i kształt treści). Treść od razu odpada. */
async function countOpened(key: CryptoKey, epoch: number, notes: readonly (readonly [id: string, token: string])[]): Promise<number> {
  let opened = 0;
  let n = 0;
  for (const [id, token] of notes) {
    if (++n % YIELD_EVERY === 0) await yieldToMain();
    if (token.length > REMOTE_LIMITS.vault) continue;
    try { parseContent(await decryptNoteString(key, token, id, epoch)); opened++; } catch { /* inny klucz albo uszkodzona notatka */ }
  }
  return opened;
}

export type RepairChoice =
  | { ok: true; best: RepairCandidate; opened: number }
  /** `wrong-secret` — próba do licznika; `unusable` — żaden nagłówek nie nadaje się do otwarcia; `opens-nothing` — hasło pasuje, notatki są pod innym kluczem. */
  | { ok: false; reason: "wrong-secret" | "unusable" | "opens-nothing" };

/** Wygrywa nagłówek, który otwiera najwięcej notatek; przy remisie wcześniejszy na liście. */
export async function chooseRepair(
  candidates: readonly RepairCandidate[], secret: RepairSecret, notes: readonly (readonly [id: string, token: string])[], minIterations: number,
): Promise<RepairChoice> {
  let best: RepairCandidate | null = null;
  let opened = -1;
  let wrong = false;
  for (const c of candidates) {
    const key = await openCandidate(c, secret, minIterations);
    if (key === "wrong") { wrong = true; continue; }
    if (key === "damaged") continue;
    const n = await countOpened(key, c.meta.epoch, notes);
    if (n > opened) { best = c; opened = n; }
  }
  if (!best) return { ok: false, reason: wrong ? "wrong-secret" : "unusable" };
  if (notes.length > 0 && opened === 0) return { ok: false, reason: "opens-nothing" };
  return { ok: true, best, opened };
}
