import { isImageRef, MAX_PEER_BLOB_BYTES } from "@/lib/imageStore";
import { meterPhotoRefsIn, signatureRefsIn } from "@/lib/study/journalRefs";
import { debtProofRefsIn } from "@/lib/debts/proofs";
import { vaultBlobRefsIn } from "@/lib/vaultBlobRefs";
import { cleanSource } from "./model";

type MapLike = { forEach(cb: (value: unknown, key: string) => void): void };

/** Mapa analiz planów w dokumencie Yjs notatek (`yPlans.ts`). */
export const PLANS_MAP = "plans";
/** Prefiks klucza projektu (`p␁<id>`) i źródła wektorowego (`x␁<id>`, PDF — P3 planu końcowego). */
const PROJECT_PREFIX = "p\u0001";
const SOURCE_PREFIX = "x\u0001";
/** Obraz do 2 MB jedzie do innego urządzenia (jak zdjęcia); większy oryginał zostaje lokalnie (D3). */
export const PLAN_SYNC_MAX_BYTES = 2 * 1024 * 1024;

/**
 * Klucze plików planów (oryginał, kopia robocza i źródło PDF z `x␁pid`) — dla sprzątania magazynu, kopii i synchronizacji
 * (`yjsStore.ts`). `syncable` pomija oryginały i źródła ponad 2 MB: na inne urządzenie jedzie kopia robocza.
 * Osobny, mały moduł bez `yjs` (typ strukturalny), żeby rdzeń synchronizacji nie ciągnął analizatora.
 */
export function planRefsIn(doc: { getMap(name: string): MapLike }, syncable = false): Set<string> {
  const refs = new Set<string>();
  const projects = new Set<string>();
  const sources: [string, unknown][] = [];
  doc.getMap(PLANS_MAP).forEach((v, key) => {
    if (key.startsWith(SOURCE_PREFIX)) { sources.push([key.slice(SOURCE_PREFIX.length), v]); return; }
    if (!key.startsWith(PROJECT_PREFIX)) return;
    projects.add(key.slice(PROJECT_PREFIX.length));
    const p = v as { image?: { ref?: unknown; size?: unknown }; work?: { ref?: unknown } } | null;
    const work = p?.work?.ref;
    if (typeof work === "string" && isImageRef(work)) refs.add(work);
    const image = p?.image?.ref;
    if (typeof image !== "string" || !isImageRef(image)) return;
    const size = p?.image?.size;
    if (syncable && !(typeof size === "number" && size <= PLAN_SYNC_MAX_BYTES)) return;
    refs.add(image);
  });
  // Plik źródłowy (PDF) tylko poprawnego źródła istniejącej analizy — osierocony albo obcy klucz `x` nie trzyma pliku
  // w magazynie ani nie wskazuje go do wysłania. Sprzątanie i kopia zawsze, do innych urządzeń tylko do 2 MB.
  for (const [pid, v] of sources) {
    const s = projects.has(pid) ? cleanSource(v) : null;
    // Rozmiar z danych, nie z `cleanSource` (ten zeruje zły rozmiar) — brak liczby to „duży”.
    const size = (v as { size?: unknown } | null)?.size;
    if (!s || (syncable && !(typeof size === "number" && size <= PLAN_SYNC_MAX_BYTES))) continue;
    refs.add(s.ref);
  }
  return refs;
}

/**
 * Klucze, które wychodzą z urządzenia tylko do 2 MB prawdziwego rozmiaru (`mayLeaveDevice`): obrazy planów
 * i podpisy klientów z kart budów (P2.4), a także zdjęcia dowodów długów (L4.3). Podpis nie ma rozmiaru w danych, więc obca karta mogłaby wskazać
 * hash dowolnego dużego pliku z magazynu i wymusić jego wysłanie — limit to zamyka.
 */
export function sizeCappedRefsIn(doc: { getMap(name: string): MapLike }): Set<string> {
  const refs = planRefsIn(doc);
  for (const r of signatureRefsIn(doc)) refs.add(r);
  // Zdjęcia miernika (E4): `prepareImage` zmniejsza je do 2 MB, więc większy plik pod tym kluczem jest cudzy.
  for (const r of meterPhotoRefsIn(doc)) refs.add(r);
  // Dowody długów (L4.3): ten sam powód — klucz w danych od innego urządzenia może wskazać dowolny plik.
  for (const r of debtProofRefsIn(doc)) refs.add(r);
  // Bloby plików skarbca (K6.2, KR-3): `vaultBlobs` jest jawne i niezaufane, a blob ponad 2 MB zostaje lokalnie.
  for (const r of vaultBlobRefsIn(doc)) refs.add(r);
  return refs;
}

/**
 * Czy bajty spod klucza mogą wyjść z urządzenia (P2P, przekaźnik, plik synchronizacji). Rozmiar w danych
 * planu deklaruje zapis — także obcy — więc decyduje PRAWDZIWY rozmiar bajtów: ponad limit peera nic,
 * a plik ponad 2 MB spod klucza z `sizeCappedRefsIn` (plan, podpis) zostaje lokalnie (D3; przegląd
 * bezpieczeństwa W1 — obcy projekt ani karta nie wymuszą wysłania dużego pliku przez wskazanie jego hasha).
 */
export function mayLeaveDevice(ref: string, size: number, cappedRefs: ReadonlySet<string>): boolean {
  return size <= MAX_PEER_BLOB_BYTES && !(size > PLAN_SYNC_MAX_BYTES && cappedRefs.has(ref));
}
