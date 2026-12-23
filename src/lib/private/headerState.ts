import type { YjsStore } from "@/lib/yjsStore";
import { docFormatStatus } from "@/lib/docFormat";
import { vaultHeaderState, type VaultHeaderState } from "@/lib/vault";

/**
 * Stan nagłówka skarbca w dokumencie. Nieczytelny nagłówek w dokumencie, który wymaga nowszej aplikacji (`docFormat`),
 * też jest `newer`. Osobno od `repair.ts`, bo pytają o to kafle notatek, a sama naprawa ładuje się dopiero przy użyciu.
 */
export function storeHeaderState(store: YjsStore): VaultHeaderState {
  const state = vaultHeaderState(store.getVaultMeta());
  if (state !== "corrupt") return state;
  const format = docFormatStatus(store.doc);
  return format.tooNew.length > 0 && !format.ignored ? "newer" : "corrupt";
}
