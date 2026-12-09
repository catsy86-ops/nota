import * as Y from "yjs";
import type { WebrtcProvider } from "y-webrtc";
import { chunkProvider } from "@/lib/sync/peerChunks";
import { IMAGE_LIMITS } from "@/lib/sync/peerGuard";
import { mayLeaveDevice, sizeCappedRefsIn } from "@/lib/plans/planRefs";
import { yjsStore } from "@/lib/yjsStore";
import { p2pPaused, peerGuardHooks, providerOptions, reportPeerViolation, roomNamesFor } from "@/lib/yjsSync";
import { logDiag, logSecurity } from "@/lib/diagnostics";
import { isVaultRecord } from "@/lib/vaultBlobRefs";

/**
 * P2P image sync (follow-up to yjsSync.ts's Phase 2 text/metadata sync — see
 * docs-zrobione/roadmap-historia-2026-09-22-do-2026-12-09.md). Image bytes are deliberately kept OUT of the main Yjs doc (see
 * yjsStore.ts): that doc is persisted to disk via y-indexeddb for every user,
 * sync-enabled or not. Instead this module owns a SEPARATE, in-memory-only
 * Y.Doc used purely as a sync transport buffer — it exists only while P2P
 * sync is connected and is never written to IndexedDB.
 *
 * Each note's Y.Map (in the MAIN doc) carries `imageHashes` — the SHA-256
 * keys of its images, synced unconditionally with the note. That's the
 * manifest: it tells a device an image is expected even before the bytes
 * arrive. This module bridges the gap:
 *  - mirrors every referenced image this device has in `imageStore` into the
 *    transport doc's `blobs` map (hash -> {t: type, b: bytes}), so identical
 *    images already known to a peer are never resent.
 *  - watches `blobs` for hashes a manifest expects but `imageStore` lacks,
 *    verifies the bytes against the hash and stores them. The UI picks them up
 *    through `imageStore.onAdded` — notes themselves don't change.
 *
 * Room suffix `-img2`: the v1 transport carried base64 under FNV hashes; a
 * peer still running it must not read binary values it doesn't understand.
 *
 * Załączniki (`Note.attachments`) jadą tym samym torem, ale tylko do
 * `ATTACHMENT_SYNC_MAX_BYTES` — patrz `yjsStore.syncableRefs()`; większe są
 * lokalne dla urządzenia.
 *
 * Known limitation: only two devices online with sync connected AT THE SAME
 * TIME exchange images live — same requirement SyncSettings.tsx states for text.
 */

interface WireImage { t: string; b: Uint8Array }

let imagesDoc: Y.Doc | null = null;
let providers: WebrtcProvider[] = [];
let blobs: Y.Map<WireImage> | null = null;
let cleanups: (() => void)[] = [];
// Bumped on every startImageSync()/stopImageSync() so a dynamic
// import("y-webrtc") still in flight from a superseded call backs off.
let startToken = 0;
let activeCode: string | null = null;
/** Jeden przebieg naraz; zmiana w trakcie = jeszcze jeden przebieg po nim. */
let running: Promise<void> | null = null;
let rerun = false;

function isWireImage(v: unknown): v is WireImage {
  return !!v && typeof v === "object" && typeof (v as WireImage).t === "string" && (v as WireImage).b instanceof Uint8Array;
}

async function mirrorLocalImages(map: Y.Map<WireImage>, token: number): Promise<void> {
  const images = yjsStore.images;
  // Prawdziwy rozmiar bajtów, nie zadeklarowany w danych planu ani karty (przegląd W1, `mayLeaveDevice`).
  const cappedRefs = sizeCappedRefsIn(yjsStore.doc);
  const vaultOnly = yjsStore.vaultOnlyRefs();
  for (const ref of yjsStore.syncableRefs()) {
    if (token !== startToken) return;
    if (map.has(ref) || !images.has(ref)) continue;
    const rec = await images.get(ref);
    if (!rec || token !== startToken || map.has(ref)) continue;
    if (!mayLeaveDevice(ref, rec.bytes.byteLength, cappedRefs)) continue;
    if (vaultOnly.has(ref) && !isVaultRecord(rec)) continue;
    map.set(ref, { t: rec.type, b: new Uint8Array(rec.bytes) });
  }
}

/** Fills in images a manifest expects, this device lacks and a connected peer already sent. */
async function reconcileMissingImages(map: Y.Map<WireImage>, token: number): Promise<void> {
  const images = yjsStore.images;
  for (const ref of yjsStore.syncableRefs()) {
    if (token !== startToken) return;
    if (images.has(ref)) continue;
    const wire = map.get(ref);
    if (!isWireImage(wire)) continue;
    try { await images.putBytes(wire.b, wire.t, ref); }
    catch (err) {
      logDiag("warn", "imageSync", "rejected image from peer", err);
      logSecurity("rejected-peer-blob", err instanceof Error ? err.message : "odrzucony obraz od peera");
    }
  }
}

/**
 * Budżet pamięci dokumentu obrazów (§1.4). Rozmiaru pojedynczej wiadomości nie da się ograniczyć (pierwsza wymiana
 * to cały zestaw), więc liczymy bajty obrazów, których **nie wskazuje żadna notatka** — tylko takie są śmieciami;
 * obrazy z manifestu są uczciwe nawet przy dużej grupie i nowym urządzeniu. Po przekroczeniu dokument jest zakładany
 * od nowa (bufor w pamięci; obrazy w `imageStore` zostają), a naruszenie liczy się do wstrzymania połączeń.
 */
const IMAGE_BUDGET = 64 * 1024 * 1024;

function overImageBudget(map: Y.Map<WireImage>, referenced: Set<string>): boolean {
  let junk = 0;
  for (const [ref, v] of map) if (!referenced.has(ref) && isWireImage(v)) junk += v.b.byteLength;
  return junk > IMAGE_BUDGET;
}

function sync(): void {
  const map = blobs;
  if (!map) return;
  if (running) { rerun = true; return; }
  const token = startToken;
  running = (async () => {
    await mirrorLocalImages(map, token);
    await reconcileMissingImages(map, token);
  })().finally(() => {
    running = null;
    if (rerun) { rerun = false; sync(); }
  });
}

/** Starts the image transport for a pairing code; safe to call if already started (restarts). */
export function startImageSync(code: string): void {
  stopImageSync();
  activeCode = code;
  const token = ++startToken;
  const doc = new Y.Doc();
  imagesDoc = doc;
  const blobsMap = doc.getMap<WireImage>("blobs");
  blobs = blobsMap;

  const onChange = () => sync();
  const onBlobs = (e: Y.YMapEvent<WireImage>) => {
    if (e.transaction.local || token !== startToken) return;
    if (!overImageBudget(blobsMap, new Set(yjsStore.syncableRefs()))) return;
    reportPeerViolation("obrazy: przekroczony budżet pamięci — bufor założony od nowa");
    queueMicrotask(() => { if (token === startToken && activeCode && !p2pPaused()) startImageSync(activeCode); });
  };
  blobsMap.observe(onBlobs);
  blobsMap.observe(onChange);
  yjsStore.notesMap.observeDeep(onChange);
  const offAdded = yjsStore.images.onAdded(onChange);
  cleanups = [
    () => blobsMap.unobserve(onChange),
    () => blobsMap.unobserve(onBlobs),
    () => yjsStore.notesMap.unobserveDeep(onChange),
    offAdded,
  ];

  void yjsStore.images.load().then(() => { if (token === startToken) sync(); });

  // Same eager-bundle concern as yjsSync.ts's connect() — defer y-webrtc
  // itself until a sync session is actually starting.
  // Te same pokoje co tekst (nowy + stary w okresie przejściowym), z sufiksem „-img2”.
  Promise.all([import("y-webrtc"), roomNamesFor(code)]).then(([{ WebrtcProvider }, rooms]) => {
    if (token !== startToken) return; // superseded by a later start/stop
    providers = rooms.map((room) => {
      const p = new WebrtcProvider(`${room}-img2`, doc, providerOptions(code));
      // D-U1: pierwsza wymiana obrazów to jedna duża wiadomość — idzie ramkami; budżet złożenia 256 MiB.
      chunkProvider(p as never, { maxBytes: IMAGE_LIMITS.step2Max }, "img", peerGuardHooks(IMAGE_LIMITS, p.awareness as never, "img"));
      // A peer (re)joined — offer our images and check for ones we're missing.
      p.on("peers", onChange);
      return p;
    });
  });
}

export function stopImageSync(): void {
  startToken++;
  cleanups.forEach((c) => c());
  cleanups = [];
  providers.forEach((p) => p.destroy());
  providers = [];
  imagesDoc?.destroy();
  imagesDoc = null;
  activeCode = null;
  blobs = null;
}

/** Test-only: czeka na bieżący przebieg mirror/reconcile. */
export async function imageSyncSettledForTests(): Promise<void> {
  while (running) await running;
}
