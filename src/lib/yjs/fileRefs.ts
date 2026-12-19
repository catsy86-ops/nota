import { isAttachmentSyncable, type Attachment } from "@/lib/attachments";
import { journalRefsIn } from "@/lib/study/journalRefs";
import { planRefsIn } from "@/lib/plans/planRefs";
import { debtProofRefsIn } from "@/lib/debts/proofs";
import { cleanVaultBlobs, vaultBlobRefsIn } from "@/lib/vaultBlobRefs";
import { plainAttachments } from "./codec";
import { inlineImageRefs } from "@/lib/imageEmbeds";
import type { StoreCtx } from "./context";

/**
 * Odwołania do bajtów w `imageStore` (F3): obrazy i załączniki notatek, zdjęcia dziennika budowy, plany i dowody
 * długów. Wejście dla GC (co jest używane) i synchronizacji plików (co wolno wysłać).
 */

/**
 * Obrazy notatki: `imageHashes` i obrazy osadzone w treści (B2.2). Linia w treści chroni bajty przed odśmiecaniem
 * i pozwala je dociągnąć z innego urządzenia także wtedy, gdy klucz wypadł z listy (przywrócona wersja, plik z dysku).
 */
function addNoteImages(y: { get(key: string): unknown }, refs: Set<string>): void {
  const list = y.get("imageHashes");
  if (Array.isArray(list)) for (const r of list) if (typeof r === "string") refs.add(r);
  const content = y.get("content");
  if (content != null) for (const r of inlineImageRefs(String(content))) refs.add(r);
}

export function createFileRefsApi(ctx: StoreCtx) {
  const { doc, notesMap } = ctx;

  /**
   * Wszystkie klucze bajtów w `imageStore`, do których odwołuje się jakakolwiek
   * notatka (także w Koszu) albo wpis dziennika z budowy: obrazy ORAZ załączniki. To wejście dla GC — blob
   * używany przez inną notatkę (ten sam hash) nigdy nie jest kandydatem.
   */
  function referencedImages(): Set<string> {
    const refs = new Set<string>();
    notesMap.forEach((y) => {
      addNoteImages(y, refs);
      for (const a of plainAttachments(y.get("attachments"))) refs.add(a.hash);
    });
    // Zdjęcia dziennika z budowy (Nauka) — te same bajty w `imageStore`.
    for (const r of journalRefsIn(doc)) refs.add(r);
    // Obrazy analiz planów (oryginał i kopia robocza).
    for (const r of planRefsIn(doc)) refs.add(r);
    // Zdjęcia dowodów długów (L4.3).
    for (const r of debtProofRefsIn(doc)) refs.add(r);
    return refs;
  }

  /** Obrazy i załączniki podanych notatek (Z-6.5: odnowienie karencji przy trwałym usunięciu). */
  function noteFileRefs(ids: readonly string[]): string[] {
    const refs = new Set<string>();
    for (const id of ids) {
      const y = notesMap.get(id);
      if (!y) continue;
      addNoteImages(y, refs);
      for (const a of plainAttachments(y.get("attachments"))) refs.add(a.hash);
      // K6.2: bloby plików skarbca też dostają świeżą karencję (ten sam blob może mieć duplikat notatki).
      if (y.get("locked") === true) for (const r of cleanVaultBlobs(y.get("vaultBlobs"))) refs.add(r);
    }
    return [...refs];
  }

  /** Załączniki wszystkich notatek: hash → manifest (rozmiar do limitu łącznego i backupu). */
  function referencedAttachments(): Map<string, Attachment> {
    const out = new Map<string, Attachment>();
    notesMap.forEach((y) => {
      for (const a of plainAttachments(y.get("attachments"))) if (!out.has(a.hash)) out.set(a.hash, a);
    });
    return out;
  }

  /**
   * Klucze, które wolno wysłać innemu urządzeniu (P2P, plik sync): wszystkie
   * obrazy (także zdjęcia dziennika z budowy) i załączniki do `ATTACHMENT_SYNC_MAX_BYTES`. Większe pliki są
   * lokalne dla urządzenia (UI mówi o tym wprost).
   */
  function plainSyncableRefs(): Set<string> {
    const refs = new Set<string>();
    notesMap.forEach((y) => addNoteImages(y, refs));
    referencedAttachments().forEach((a, hash) => { if (isAttachmentSyncable(a)) refs.add(hash); });
    for (const r of journalRefsIn(doc, true)) refs.add(r);
    // Plany: kopia robocza zawsze, oryginał tylko do 2 MB (D3).
    for (const r of planRefsIn(doc, true)) refs.add(r);
    // Dowody długów: po `prepareImage` (do 2 MB), więc jadą zawsze.
    for (const r of debtProofRefsIn(doc)) refs.add(r);
    return refs;
  }

  function syncableRefs(): Set<string> {
    const refs = plainSyncableRefs();
    // K6.2: zaszyfrowane pliki skarbca (bez klucza są nieczytelne) — do 2 MB prawdziwego rozmiaru (`sizeCappedRefsIn`).
    for (const r of vaultBlobRefsIn(doc)) refs.add(r);
    return refs;
  }

  /**
   * Klucze, które do wysyłki wskazuje wyłącznie jawne, niezaufane `vaultBlobs` (przegląd K6.2, L-4). Wysyłka tylko,
   * gdy rekord jest blobem skarbca (`isVaultRecord`) — inaczej wpis w `vaultBlobs` wyciągałby lokalny plik z urządzenia.
   */
  function vaultOnlyRefs(): Set<string> {
    const plain = plainSyncableRefs();
    return new Set([...vaultBlobRefsIn(doc)].filter((r) => !plain.has(r)));
  }

  return { referencedImages, noteFileRefs, referencedAttachments, syncableRefs, vaultOnlyRefs };
}
