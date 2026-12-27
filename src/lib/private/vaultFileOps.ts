import type { YjsStore } from "@/lib/yjsStore";
import { logDiag } from "@/lib/diagnostics";
import { VAULT_FILES_SCHEMA, writeFormatAllowed } from "@/lib/formatSchema";
import { docWritable, requireFeature, VAULT_FILES_FEATURE } from "@/lib/docFormat";
import { safeMime } from "@/lib/imageStore";
import { isVaultRecord, manifestRawRefs, MAX_VAULT_FILES_PER_NOTE, RAW_MAX, VAULT_BLOB_MIME } from "@/lib/vaultBlobRefs";
import type { VaultGcView } from "@/lib/vaultBlobGc";
import type { VaultSession } from "@/lib/private/session";
import type { AddVaultFilesResult, VaultFileInput, VaultFileReject } from "@/lib/private/types";

/** Klucz jawnego pliku, z którego powstał wpis manifestu. */
export function srcOf(entry: unknown): string | null {
  const src = (entry as { src?: unknown } | null)?.src;
  return typeof src === "string" ? src : null;
}

/** K6.3 (§4.2–§4.6): pliki skarbca — dodanie, usunięcie, cofnięcie, odczyt i stan dla odśmiecania (O-1, krok 4). */
export function createVaultFileOps(s: VaultSession, store: YjsStore, deps: { writeNow: (id: string, touch?: boolean) => Promise<void>; scheduleCompaction: () => void }) {
  const { writeNow, scheduleCompaction } = deps;

  /**
   * Dodaje pliki do notatki prywatnej: każdy szyfrowany własnym CEK, blob `NV1` do `imageStore`, wpis do manifestu
   * w szyfrogramie. Bramki (§4.5): wszystkie widziane urządzenia znają format 3 i dokument nie wymaga nowszego.
   * Bloby zapisane przed nieudanym dokończeniem (blokada w trakcie) sprząta odśmiecanie po karencji.
   */
  async function addVaultFiles(id: string, inputs: readonly VaultFileInput[], touch = true): Promise<AddVaultFilesResult> {
    const k = s.key;
    if (!k || s.locking || s.rekeying) return { ok: false, reason: "session-locked" };
    const entry = s.cache.get(id);
    if (!entry || !store.isLocked(id)) return { ok: false, reason: "missing" };
    if (!writeFormatAllowed(VAULT_FILES_SCHEMA)) return { ok: false, reason: "old-devices" };
    if (!docWritable(store.doc, VAULT_FILES_FEATURE)) return { ok: false, reason: "doc-format" };
    // Manifest w nieznanym (nowszym) kształcie — dopisanie tablicy zgubiłoby jego klucze.
    if (entry.content.files !== undefined && !Array.isArray(entry.content.files)) return { ok: false, reason: "unknown-manifest" };
    const [vf, { MAX_ATTACHMENTS_TOTAL_BYTES }] = await Promise.all([import("@/lib/vaultFiles"), import("@/lib/attachments")]);
    // Przegląd K6.3, M-2: wspólny limit z jawnymi załącznikami, liczony po wszystkich notatkach.
    const all = usedFileBytes(vf);
    if (all === null) return { ok: false, reason: "vault-incomplete" };
    // Jawny plik, który właśnie szyfrujemy, jest już w sumie — nie liczymy go drugi raz.
    const plain = store.referencedAttachments();
    const used = inputs.reduce((sum, i) => sum - (i.src ? plain.get(i.src)?.size ?? 0 : 0), all);
    const parsed = vf.parseVaultManifest(entry.content.files);
    // N-5: wpisy za `RAW_MAX` surowymi są poza ochroną odśmiecania — nie dopisujemy ponad tę granicę.
    let count = Math.max(parsed.files.length, Array.isArray(entry.content.files) && entry.content.files.length >= RAW_MAX ? MAX_VAULT_FILES_PER_NOTE : 0);
    let total = used;
    const added: Record<string, unknown>[] = [];
    const rejected: VaultFileReject[] = [];
    for (const input of inputs) {
      const name = vf.cleanVaultFileName(input.name) ?? "plik";
      const size = input.bytes ? input.bytes.length : input.size;
      if (count >= MAX_VAULT_FILES_PER_NOTE) { rejected.push({ name, reason: "too-many" }); continue; }
      if (!size) { rejected.push({ name, reason: "empty" }); continue; }
      if (size > vf.MAX_VAULT_FILE_BYTES) { rejected.push({ name, reason: "too-big" }); continue; }
      if (total + size > MAX_ATTACHMENTS_TOTAL_BYTES) { rejected.push({ name, reason: "total-limit" }); continue; }
      if (!input.bytes) { rejected.push({ name, reason: "storage" }); continue; }
      try {
        const file = await vf.encryptVaultFile(input.bytes);
        await store.images.putBytes(file.bytes, VAULT_BLOB_MIME, file.ref);
        const e: Record<string, unknown> = { blob: file.ref, cek: file.cek, name, mime: safeMime(input.type), size: input.bytes.length, ...(input.src ? { src: input.src, srcAt: Date.now() } : {}) };
        if (input.thumb?.length) {
          try {
            const t = await vf.encryptVaultFile(input.thumb);
            await store.images.putBytes(t.bytes, VAULT_BLOB_MIME, t.ref);
            e.thumb = { blob: t.ref, cek: t.cek };
          } catch { /* plik bez miniatury */ }
        }
        added.push(e);
        count++;
        total += input.bytes.length;
      } catch (err) {
        logDiag("warn", "privateNotes", `vault file not stored: ${err instanceof Error ? err.name : "error"}`);
        rejected.push({ name, reason: "storage" });
      }
    }
    if (!added.length) return { ok: true, added: 0, rejected };
    const current = s.cache.get(id);
    if (s.key !== k || s.locking || s.rekeying || !current || !store.isLocked(id)) return { ok: false, reason: "changed" };
    const base = current.content.files;
    if (base !== undefined && !Array.isArray(base)) return { ok: false, reason: "unknown-manifest" };
    requireFeature(store.doc, VAULT_FILES_FEATURE, VAULT_FILES_SCHEMA);
    s.cache.set(id, { ...current, content: { ...current.content, files: [...(base ?? []), ...added] }, dirty: true });
    s.emit();
    await writeNow(id, touch);
    return { ok: true, added: added.length, rejected };
  }

  /**
   * Usuwa plik z manifestu (§4.6). Blobu nie kasuje — robi to odśmiecanie (ten sam blob może być w duplikacie);
   * z jawnego `vaultBlobs` wypada przy zapisie. Usuwa wszystkie surowe wpisy z tym `blob`, także pominięte w widoku.
   */
  async function removeVaultFile(id: string, blob: string): Promise<boolean> {
    if (!s.key || s.locking || s.rekeying) return false;
    const entry = s.cache.get(id);
    const files = entry?.content.files;
    if (!entry || !store.isLocked(id) || !Array.isArray(files)) return false;
    if (!docWritable(store.doc, VAULT_FILES_FEATURE)) return false;
    const keep = files.filter((x) => !(x && typeof x === "object" && (x as Record<string, unknown>).blob === blob));
    if (keep.length === files.length) return false;
    // Usunięty plik nie może wrócić ze swojego jawnego wpisu przy następnym odblokowaniu.
    const plain = new Set(files.filter((x) => !keep.includes(x)).map(srcOf).filter((h) => h !== null));
    if (store.dropLeftoverFiles(id, plain)) scheduleCompaction();
    const left = new Set(manifestRawRefs(keep));
    const gone = s.removedBlobs.get(id) ?? new Set<string>();
    for (const r of manifestRawRefs(files)) if (!left.has(r)) gone.add(r);
    s.removedBlobs.set(id, gone);
    s.cache.set(id, { ...entry, content: { ...entry.content, files: keep }, dirty: true });
    s.emit();
    await writeNow(id);
    return true;
  }

  /**
   * „Cofnij” po usunięciu pliku: wpis wraca do manifestu z pamięci interfejsu (CEK jest tylko tam). Blob został
   * w `imageStore` — odśmiecanie kasuje go dopiero po karencji. Nic nie robi, gdy wpis z tym `blob` już jest.
   */
  async function restoreVaultFile(id: string, entry: unknown): Promise<boolean> {
    if (!s.key || s.locking || s.rekeying || !entry || typeof entry !== "object" || Array.isArray(entry)) return false;
    const current = s.cache.get(id);
    const files = current?.content.files;
    if (!current || !store.isLocked(id) || (files !== undefined && !Array.isArray(files))) return false;
    if (!docWritable(store.doc, VAULT_FILES_FEATURE)) return false;
    // Przegląd K6.3, L-5: te same reguły co przy dodaniu — poprawny wpis, limit liczby i łączny limit.
    const vf = await import("@/lib/vaultFiles");
    const [restored] = vf.parseVaultManifest([entry]).files;
    if (!restored) return false;
    if (vf.parseVaultManifest(files).files.length >= MAX_VAULT_FILES_PER_NOTE || (files?.length ?? 0) >= RAW_MAX) return false;
    const used = usedFileBytes(vf);
    const { MAX_ATTACHMENTS_TOTAL_BYTES } = await import("@/lib/attachments");
    if (used === null || used + (restored.size ?? vf.MAX_VAULT_FILE_BYTES) > MAX_ATTACHMENTS_TOTAL_BYTES) return false;
    if (s.cache.get(id) !== current || s.key === null) return false;
    const refs = manifestRawRefs([entry]);
    if (!refs.length || manifestRawRefs(files).includes(refs[0])) return false;
    const gone = s.removedBlobs.get(id);
    if (gone) for (const r of refs) gone.delete(r);
    s.cache.set(id, { ...current, content: { ...current.content, files: [...(files ?? []), entry] }, dirty: true });
    s.emit();
    await writeNow(id);
    return true;
  }

  /**
   * Odszyfrowany plik albo miniatura jako `Blob` — wyłącznie przez `vaultFileToBlob`/`vaultThumbToBlob` (typ z listy
   * dozwolonej i zgodny z sygnaturą, §4.3). `null`: skarbiec zablokowany, brak wpisu, blob jeszcze nie dotarł
   * z innego urządzenia albo się nie odszyfrował. Treść nie trafia do żadnego magazynu.
   */
  async function readVaultFile(id: string, blob: string, part: "file" | "thumb" = "file"): Promise<Blob | null> {
    const k = s.key;
    const entry = s.cache.get(id);
    if (!k || s.locking || !entry) return null;
    const vf = await import("@/lib/vaultFiles");
    const f = vf.parseVaultManifest(entry.content.files).files.find((x) => x.blob === blob);
    const target = part === "thumb" ? f?.thumb : f;
    if (!f || !target) return null;
    const rec = await store.images.get(target.blob);
    if (!rec || !isVaultRecord(rec)) return null;
    try {
      const plain = await vf.decryptVaultFile(new Uint8Array(rec.bytes), target.cek, { ref: target.blob, size: part === "file" ? f.size : undefined });
      if (s.key !== k || s.locking) return null;
      return part === "thumb" ? vf.vaultThumbToBlob(plain) : vf.vaultFileToBlob(f, plain);
    } catch (err) {
      logDiag("warn", "privateNotes", `vault file unreadable: ${err instanceof Error ? err.name : "error"}`);
      return null;
    }
  }

  /**
   * Bloby z jawnego `vaultBlobs` notatki, których nie ma w jej manifeście („plik bez opisu”, §4.2) — tylko do
   * informacji; usuwa je wyłącznie reguła odśmiecania (przegląd K6.2, L-7). Interfejs liczy tylko rekordy skarbca.
   */
  async function vaultOrphans(id: string): Promise<string[]> {
    const entry = s.cache.get(id);
    if (!s.key || s.locking || !entry || entry.vault !== store.getVault(id)) return [];
    const inManifest = new Set(manifestRawRefs(entry.content.files));
    const out: string[] = [];
    // Przegląd K6.3, L-3: tylko lokalne rekordy skarbca — jawne `vaultBlobs` nie może podsunąć komunikatu o cudzym pliku.
    for (const r of store.getVaultBlobs(id)) {
      if (inManifest.has(r)) continue;
      const rec = await store.images.get(r);
      if (rec && isVaultRecord(rec)) out.push(r);
    }
    return out;
  }

  /**
   * Bajty plików do łącznego limitu (przegląd K6.3, M-2): jawne załączniki wszystkich notatek i wpisy manifestów
   * wszystkich notatek prywatnych. `null`, gdy któraś notatka prywatna jest nieodszyfrowana — sumy nie da się policzyć.
   */
  function usedFileBytes(vf: typeof import("@/lib/vaultFiles")): number | null {
    if (s.failed.size || s.decrypting.size) return null;
    let sum = 0;
    store.referencedAttachments().forEach((a) => { sum += a.size; });
    for (const id of store.lockedNoteIds()) {
      const e = s.cache.get(id);
      if (!e) return null;
      sum += vf.vaultFilesTotalBytes(vf.parseVaultManifest(e.content.files).files);
    }
    return sum;
  }

  /** Przegląd K6.2, L-5: ile plików skarbca czeka z odśmiecaniem, bo część notatek jest nieczytelna. */
  function vaultFilesWaiting(): { files: number; notes: number } | null {
    if (!s.key || s.locking || !s.failed.size) return null;
    const refs = new Set<string>();
    for (const id of s.failed) for (const r of store.getVaultBlobs(id)) refs.add(r);
    return refs.size ? { files: refs.size, notes: s.failed.size } : null;
  }

  /**
   * K6.2 (§4.2): stan dla odśmiecania blobów skarbca. Kasować wolno tylko, gdy skarbiec jest odblokowany (bez
   * blokady i zmiany hasła w toku), `failed` jest puste, a każda notatka prywatna (też w koszu) ma w pamięci
   * odszyfrowany bieżący żeton albo niezapisaną edycję — inaczej manifest jakiejś notatki jest nieznany.
   */
  function vaultGcView(): VaultGcView {
    const manifestRefs = new Set<string>();
    const listedRefs = new Set<string>();
    let complete = Boolean(s.key) && !s.locking && !s.rekeying && s.failed.size === 0 && s.decrypting.size === 0;
    for (const id of store.lockedNoteIds()) {
      for (const r of store.getVaultBlobs(id)) listedRefs.add(r);
      const e = s.cache.get(id);
      // Inny żeton w dokumencie niż w pamięci = jego manifest nieznany (także przy niezapisanej edycji, M-3); notatka
      // „sprawdź treść” (K3) mogła stracić manifest przez kogoś ze starym kluczem — do potwierdzenia nic nie kasujemy.
      if (!e || e.vault !== store.getVault(id) || e.content.recovered) { complete = false; continue; }
      for (const r of manifestRawRefs(e.content.files)) manifestRefs.add(r);
    }
    // Niezapisane edycje i notatki usunięte z dokumentu, a wciąż w pamięci (zapis w drodze) — też używane.
    for (const e of s.cache.values()) for (const r of manifestRawRefs(e.content.files)) manifestRefs.add(r);
    return { mayDelete: complete, manifestRefs, listedRefs };
  }

  return { addVaultFiles, removeVaultFile, restoreVaultFile, readVaultFile, vaultOrphans, vaultFilesWaiting, vaultGcView };
}
