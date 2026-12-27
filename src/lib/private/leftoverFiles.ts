import type { YjsStore } from "@/lib/yjsStore";
import type { VaultSession } from "@/lib/private/session";
import type { AddVaultFilesResult, VaultFileInput } from "@/lib/private/types";
import type { isVaultRecord } from "@/lib/vaultBlobRefs";

/** Funkcje z paczki startowej przychodzą z zewnątrz: import stąd rozbiłby ją na więcej części i powiększył. */
interface LeftoverDeps {
  addVaultFiles: (id: string, inputs: readonly VaultFileInput[], touch?: boolean) => Promise<AddVaultFilesResult>;
  canAddVaultFiles: () => boolean;
  scheduleCompaction: () => void;
  othersSeenSince: (at: number) => boolean;
  isVaultRecord: typeof isVaultRecord;
  srcOf: (entry: unknown) => string | null;
}

/**
 * 2.4a: zdjęcie albo załącznik dodany na jednym urządzeniu, gdy drugie blokowało notatkę, zostaje w dokumencie jawnie
 * i niewidoczny w notatce. Dwa kroki, jak `sealLeftoverFields`: najpierw szyfrowana kopia w manifeście (`src` = klucz
 * jawnego pliku), a jawny wpis znika dopiero przy odblokowaniu, które widzi ją w szyfrogramie z dokumentu, gdy każde
 * inne urządzenie zgłosiło się po jej zapisaniu. Inaczej równoległa edycja offline (szyfrogram bez pliku) zgubiłaby go.
 * Jawny wpis zostaje też, dopóki zaszyfrowany plik nie dotarł na to urządzenie (dokument i pliki jadą osobno), a plik
 * bez bajtów czeka na urządzenie, które je ma. Idzie w tle po odblokowaniu, plik po pliku.
 */
export async function sealLeftoverFiles(s: VaultSession, store: YjsStore, deps: LeftoverDeps): Promise<void> {
  const { addVaultFiles, canAddVaultFiles, scheduleCompaction, othersSeenSince, isVaultRecord, srcOf } = deps;
  const k = s.key;
  for (const id of [...s.cache.keys()]) {
    const left = store.leftoverFiles(id);
    const entry = s.cache.get(id);
    if (!left || !entry || entry.dirty || store.getVault(id) !== entry.vault) continue;
    const files = Array.isArray(entry.content.files) ? entry.content.files : [];
    const sealed = new Set<string>();
    const done = new Set<string>();
    for (const f of files) {
      const src = srcOf(f);
      if (src === null) continue;
      sealed.add(src);
      const { srcAt, blob } = f as { srcAt?: unknown; blob?: unknown };
      const rec = typeof blob === "string" && othersSeenSince(Number(srcAt) || 0) ? await store.images.get(blob) : undefined;
      if (rec && isVaultRecord(rec)) done.add(src);
    }
    if (s.key !== k || s.locking) return;
    const known = left.attachments.map((a) => ({ hash: a.hash, name: a.name, type: a.type }));
    const all = [...left.images.map((hash, i) => ({ hash, name: `Zdjęcie ${i + 1}`, type: "" })), ...known];
    // Zwarcie zapisu lokalnego: bez niego jawna nazwa zostałaby w historii dokumentu na dysku.
    if (store.dropLeftoverFiles(id, done)) scheduleCompaction();
    if (!canAddVaultFiles()) continue;
    for (const f of all) {
      if (sealed.has(f.hash)) continue;
      const rec = await store.images.get(f.hash);
      if (!rec || isVaultRecord(rec)) continue;
      // Blokada w trakcie kończy przebieg; następne odblokowanie zacznie własny.
      if (s.key !== k || s.locking) return;
      await addVaultFiles(id, [{ name: f.name, type: f.type || rec.type, size: rec.bytes.byteLength, bytes: new Uint8Array(rec.bytes), src: f.hash }], false);
    }
  }
}
