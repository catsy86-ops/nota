import type { FullBackup } from "@/lib/noteSchema";
import { pluralPl } from "@/lib/plural";
import { readSeenPrivate } from "@/lib/private/traces";
import { vaultDiffers } from "@/lib/snapshotRestore";
import { isValidMeta } from "@/lib/vault";
import { yjsStore } from "@/lib/yjsStore";

/**
 * Notatki prywatne przy przywracaniu kopii JSON (przegląd 2026-12-29, D2). Notatka zwykła w kopii, a dziś prywatna, nie
 * może wrócić jawnie: zostaje szyfrogram, który już jest. Tak samo jak `keepVault` przy kopii dziennej (`docReplace.ts`).
 */
export interface PrivatePlan {
  /** Notatki z kopii, które nie wejdą. */
  withheld: ReadonlySet<string>;
  /** Notatki prywatne z dokumentu, które przywracanie ma zostawić. */
  keep: ReadonlySet<string>;
  /** Nagłówek skarbca zostaje obecny, bo skarbiec z kopii ma inny klucz i zamknąłby zostawione notatki. */
  keepVault: boolean;
  /** Dziś prywatne, w kopii zwykłe: zostają w skarbcu. */
  stay: number;
  /** Prywatne i usunięte po dniu kopii, w kopii zwykłe: nie wracają. */
  gone: number;
  /** Prywatne w kopii pod innym kluczem, a dziś nieobecne: przy `keepVault` nie wracają. */
  unreadable: number;
}

export function privatePlan(backup: Pick<FullBackup, "notes" | "vault">): PrivatePlan {
  const meta = yjsStore.getVaultMeta();
  const seen = meta != null ? readSeenPrivate() : new Set<string>();
  const withheld = new Set<string>();
  const keep = new Set<string>();
  let stay = 0, gone = 0, unreadable = 0;
  for (const n of backup.notes) {
    if (n.locked) continue;
    if (yjsStore.isLocked(n.id)) { withheld.add(n.id); keep.add(n.id); stay++; }
    else if (seen.has(n.id) && !yjsStore.notesMap.has(n.id)) { withheld.add(n.id); gone++; }
  }
  const keepVault = stay > 0 && isValidMeta(backup.vault) && vaultDiffers(backup.vault, meta);
  if (keepVault) {
    for (const id of yjsStore.lockedNoteIds()) keep.add(id);
    for (const n of backup.notes) {
      if (!n.locked) continue;
      withheld.add(n.id);
      if (!keep.has(n.id)) unreadable++;
    }
  }
  return { withheld, keep, keepVault, stay, gone, unreadable };
}

/** Zdania do okna przywracania; pusta lista, gdy kopia niczego prywatnego nie odsłania. */
export function describePrivatePlan(p: PrivatePlan): string[] {
  const out: string[] = [];
  if (p.stay) out.push(`${p.stay} ${pluralPl(p.stay, ["notatka jest dziś prywatna, a w kopii zwykła. Zostanie", "notatki są dziś prywatne, a w kopii zwykłe. Zostaną", "notatek jest dziś prywatnych, a w kopii zwykłych. Zostaną"])} w skarbcu w obecnej wersji.`);
  if (p.gone) out.push(`${p.gone} ${pluralPl(p.gone, ["usunięta notatka prywatna nie wróci, bo w kopii jest", "usunięte notatki prywatne nie wrócą, bo w kopii są", "usuniętych notatek prywatnych nie wróci, bo w kopii są"])} bez szyfrowania.`);
  if (p.keepVault) out.push(`Skarbiec w kopii ma inne hasło, więc zostanie obecny, razem z notatkami prywatnymi.${p.unreadable ? ` ${p.unreadable} ${pluralPl(p.unreadable, ["notatka prywatna z kopii nie wróci", "notatki prywatne z kopii nie wrócą", "notatek prywatnych z kopii nie wróci"])}.` : ""}`);
  return out;
}
