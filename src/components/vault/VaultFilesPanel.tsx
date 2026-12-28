import { isNativeShell } from "@/lib/native/platform";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Camera, Download, ExternalLink, File as FileIcon, FileImage, FileText, Lock, Paperclip, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { privateNotes, type VaultFileReject } from "@/lib/privateNotes";
import { canPreviewVaultFile, MAX_VAULT_FILE_BYTES, MAX_VAULT_FILES_PER_NOTE, parseVaultManifest } from "@/lib/vaultFiles";
import { downloadBlob } from "@/lib/downloadBlob";
import { ATTACHMENT_SYNC_MAX_BYTES, formatFileSize, sanitizeFileName } from "@/lib/attachments";
import { pluralPl } from "@/lib/plural";

/**
 * K6.3: pliki skarbca w edytorze i czytniku notatki prywatnej (plan Skarbca — krypto, §4). Wygląd jak lista zwykłych
 * załączników; różni się kłódką przy rozmiarze. Odszyfrowane bajty żyją tylko jako `blob:` w pamięci — adresy są
 * odwoływane przy zamknięciu notatki i przy blokadzie skarbca (§4.3). Leniwy moduł: `vaultFiles.ts` poza paczką startową.
 */

type VaultEntry = ReturnType<typeof parseVaultManifest>["files"][number];

const THUMB_MAX = 256;
/** Większych obrazów nie dekodujemy na miniaturę — bomba dekompresyjna (przegląd K6.1). */
const THUMB_SOURCE_MAX = 8192;
const IMAGE_TYPES = new Set(["image/png", "image/jpeg", "image/webp", "image/gif"]);

const REJECT_TEXT: Record<VaultFileReject["reason"], string> = {
  "too-many": "ponad 20 plików w notatce",
  empty: "pusty plik",
  "too-big": `większy niż ${formatFileSize(MAX_VAULT_FILE_BYTES)}`,
  "total-limit": "przekroczony łączny limit plików",
  storage: "brak miejsca albo błąd zapisu",
};

const REFUSE_TEXT: Record<string, string> = {
  "old-devices": "Na innym urządzeniu w grupie jest starsza wersja aplikacji — zaktualizuj ją, żeby dodawać pliki.",
  "doc-format": "Dane wymagają nowszej wersji aplikacji — zaktualizuj ją.",
  "unknown-manifest": "Pliki tej notatki zapisała nowsza wersja aplikacji — zaktualizuj ją.",
  "session-locked": "Skarbiec jest zablokowany.",
  missing: "Notatki już nie ma.",
  changed: "Skarbiec zablokowano w trakcie dodawania — spróbuj jeszcze raz.",
  "vault-incomplete": "Część notatek prywatnych nie jest odszyfrowana, więc nie da się policzyć miejsca na pliki. Spróbuj za chwilę.",
};

/** Miniaturę robimy tylko z obrazów do tej wielkości — większe dekodowanie na telefonie kosztuje za dużo pamięci. */
const THUMB_FILE_MAX = 12 * 1024 * 1024;

/** Miniatura WebP z obrazu (przed szyfrowaniem, §4.2); `null`, gdy nie obraz, za duży albo przeglądarka nie umie. */
async function makeThumb(file: File): Promise<Uint8Array | null> {
  if (!IMAGE_TYPES.has(file.type) || file.size > THUMB_FILE_MAX || typeof createImageBitmap !== "function") return null;
  let bmp: ImageBitmap | null = null;
  try {
    // Pomniejszenie przy dekodowaniu i limit rozmiaru pliku (przegląd K6.3, L-4) zamiast pełnej bitmapy w pamięci.
    bmp = await createImageBitmap(file, { resizeWidth: THUMB_MAX, resizeQuality: "medium" });
    if (!bmp.width || !bmp.height || bmp.height > THUMB_SOURCE_MAX) return null;
    const scale = Math.min(1, THUMB_MAX / Math.max(bmp.width, bmp.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bmp.width * scale));
    canvas.height = Math.max(1, Math.round(bmp.height * scale));
    canvas.getContext("2d")?.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/webp", 0.8));
    return blob?.type === "image/webp" ? new Uint8Array(await blob.arrayBuffer()) : null;
  } catch {
    return null;
  } finally {
    bmp?.close();
  }
}

function iconFor(mime: string) {
  if (mime.startsWith("image/")) return FileImage;
  if (mime === "application/pdf" || mime.startsWith("text/")) return FileText;
  return FileIcon;
}

interface Props {
  noteId: string;
  /** Edytor: dodawanie i usuwanie. Czytnik: tylko podgląd i pobranie. */
  editable?: boolean;
}

export default function VaultFilesPanel({ noteId, editable = false }: Props) {
  const snap = useSyncExternalStore(privateNotes.subscribe, privateNotes.getSnapshot);
  // Manifest czytany przy każdym renderze (mały); render wywołuje zmiana migawki skarbca po zapisie i odszyfrowaniu.
  const raw = privateNotes.vaultFilesOf(noteId);
  const files = raw === undefined ? null : parseVaultManifest(raw).files;
  const unlocked = snap.phase === "unlocked";
  const [orphans, setOrphans] = useState(0);
  /** Bloby miniatur do odszyfrowania — napis, żeby efekt nie ruszał przy każdym renderze. */
  const thumbKey = (files ?? []).filter((f) => f.thumb).map((f) => f.blob).join(",");
  const fileRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<{ blob: string; url: string } | null>(null);
  const [thumbs, setThumbs] = useState<Record<string, string>>({});
  /** Odszyfrowane miniatury (blob → adres) — pisane tylko w efektach; stan `thumbs` to ich obraz do renderu. */
  const thumbMap = useRef(new Map<string, string>());
  const urls = useRef(new Set<string>());
  /** Karty z otwartym PDF-em — zamykane przy blokadzie skarbca (przegląd K6.3, L-2). */
  const windows = useRef(new Set<Window>());
  // Blokada skarbca: stan podglądu i miniatur zerowany w renderze (adresy odwołuje efekt niżej).
  const [wasUnlocked, setWasUnlocked] = useState(unlocked);
  if (wasUnlocked !== unlocked) {
    setWasUnlocked(unlocked);
    if (!unlocked) { setThumbs({}); setPreview(null); setOrphans(0); }
  }

  const track = useCallback((blob: Blob) => {
    const url = URL.createObjectURL(blob);
    urls.current.add(url);
    return url;
  }, []);
  const revokeAll = useCallback(() => {
    urls.current.forEach((u) => URL.revokeObjectURL(u));
    urls.current.clear();
    thumbMap.current.clear();
    windows.current.forEach((w) => { try { w.close(); } catch { /* już zamknięta */ } });
    windows.current.clear();
  }, []);

  // Blokada skarbca albo zamknięcie notatki: odszyfrowane adresy znikają (§4.3).
  useEffect(() => { if (!unlocked) revokeAll(); }, [unlocked, revokeAll]);
  useEffect(() => revokeAll, [revokeAll]);

  // „Pliki bez opisu” — tylko lokalne rekordy skarbca (sprawdzenie asynchroniczne, przegląd K6.3, L-3).
  useEffect(() => {
    if (!unlocked || raw === undefined) return;
    let alive = true;
    void privateNotes.vaultOrphans(noteId).then((list) => { if (alive) setOrphans(list.length); });
    return () => { alive = false; };
  }, [unlocked, raw, noteId, snap.version]);

  // Miniatury obrazów — odszyfrowywane po kolei, tylko te, których jeszcze nie ma.
  useEffect(() => {
    if (!thumbKey || !unlocked) return;
    let alive = true;
    void (async () => {
      for (const blob of thumbKey.split(",")) {
        if (thumbMap.current.has(blob)) continue;
        const b = await privateNotes.readVaultFile(noteId, blob, "thumb");
        if (!alive) return;
        if (b && b.type === "image/webp") {
          thumbMap.current.set(blob, track(b));
          setThumbs(Object.fromEntries(thumbMap.current));
        }
      }
    })();
    return () => { alive = false; };
  }, [thumbKey, unlocked, noteId, track]);

  const add = useCallback(async (list: File[]) => {
    if (!list.length) return;
    if (!privateNotes.canAddVaultFiles()) { toast.error("Nie dodano pliku", { description: REFUSE_TEXT["old-devices"] }); return; }
    setBusy(true);
    try {
      // Przegląd K6.3, L-4: czytamy tylko pliki, które mieszczą się w wolnych miejscach i w limicie pliku; resztę
      // odrzuca `addVaultFiles` po samym rozmiarze, bez wczytywania do pamięci.
      const current = privateNotes.vaultFilesOf(noteId);
      let free = MAX_VAULT_FILES_PER_NOTE - (current === undefined ? 0 : parseVaultManifest(current).files.length);
      const inputs = [];
      for (const file of list) {
        const read = free > 0 && file.size > 0 && file.size <= MAX_VAULT_FILE_BYTES;
        if (read) free--;
        inputs.push({
          name: file.name, type: file.type, size: file.size,
          bytes: read ? new Uint8Array(await file.arrayBuffer()) : null,
          thumb: read ? await makeThumb(file) : null,
        });
      }
      const res = await privateNotes.addVaultFiles(noteId, inputs);
      if (!res.ok) { toast.error("Nie dodano pliku", { description: REFUSE_TEXT[res.reason] }); return; }
      if (res.rejected.length) {
        const detail = res.rejected.map((r) => `„${r.name}”: ${REJECT_TEXT[r.reason]}`).join("; ");
        toast.error(res.added ? "Część plików nie została dodana" : "Nie dodano pliku", { description: detail, duration: 9000 });
      }
    } catch {
      toast.error("Nie udało się dodać pliku");
    } finally {
      setBusy(false);
    }
  }, [noteId]);

  // Wklejenie pliku (np. zrzutu ekranu) w edytorze notatki prywatnej.
  useEffect(() => {
    if (!editable) return;
    // Korzeń edytora (pole treści i panel są w nim obok siebie); karta jako zapas.
    const target = rootRef.current?.closest("[data-note-editor],[data-note-id]") ?? rootRef.current?.parentElement;
    if (!target) return;
    const onPaste = (e: Event) => {
      const items = Array.from((e as ClipboardEvent).clipboardData?.files ?? []);
      if (!items.length) return;
      e.preventDefault();
      e.stopPropagation();
      void add(items);
    };
    // Faza przechwytywania: przed obsługą wklejania edytora (CodeMirror, `useNoteImages`).
    target.addEventListener("paste", onPaste, true);
    return () => target.removeEventListener("paste", onPaste, true);
  }, [editable, add]);

  function missing(f: VaultEntry) {
    // KR-3: plik ponad próg synchronizacji zostaje na urządzeniu, na którym go dodano (przegląd K6.3, L-6).
    const local = (f.size ?? MAX_VAULT_FILE_BYTES) > ATTACHMENT_SYNC_MAX_BYTES;
    toast.error("Pliku nie ma na tym urządzeniu", {
      description: local ? "Jest tylko na urządzeniu, na którym go dodano — większe pliki się nie synchronizują." : "Dotrze z synchronizacją z urządzenia, na którym go dodano.",
    });
  }

  async function open(f: VaultEntry) {
    if (preview?.blob === f.blob) { setPreview(null); return; }
    const b = await privateNotes.readVaultFile(noteId, f.blob);
    // Przegląd K6.3, L-1: skarbiec mógł się zablokować w trakcie odszyfrowania.
    if (!privateNotes.isUnlocked()) return;
    if (!b) { missing(f); return; }
    // Obraz tylko w <img>, nigdy przez nawigację na `blob:` (§4.3). PDF — w nowej karcie, jak zwykły załącznik.
    if (b.type.startsWith("image/")) { setPreview({ blob: f.blob, url: track(b) }); return; }
    if (b.type !== "application/pdf") { download(f); return; }
    if (isNativeShell()) { await (await import("@/lib/native/fileShare")).openBlob(b, sanitizeFileName(f.name)); return; }
    // Jak `openAttachment`: najpierw puste okno (blokada wyskakujących okien = pobranie), potem adres.
    const win = window.open("", "_blank");
    if (!win) { downloadBlob(b, sanitizeFileName(f.name)); return; }
    win.opener = null;
    windows.current.add(win);
    win.location.href = track(b);
  }

  async function download(f: VaultEntry) {
    const b = await privateNotes.readVaultFile(noteId, f.blob);
    if (!privateNotes.isUnlocked()) return;
    if (!b) { missing(f); return; }
    // Do pobrania zawsze jako bajty — typ podglądu ma znaczenie tylko w aplikacji.
    downloadBlob(new Blob([b], { type: "application/octet-stream" }), sanitizeFileName(f.name));
  }

  async function remove(f: VaultEntry) {
    const entry = Array.isArray(raw) ? raw.find((x) => x && typeof x === "object" && (x as { blob?: unknown }).blob === f.blob) : undefined;
    if (!(await privateNotes.removeVaultFile(noteId, f.blob))) { toast.error("Nie usunięto pliku"); return; }
    if (preview?.blob === f.blob) setPreview(null);
    toast(`Usunięto plik „${f.name}”`, {
      duration: 7000,
      action: entry ? { label: "Cofnij", onClick: () => { void privateNotes.restoreVaultFile(noteId, entry); } } : undefined,
    });
  }

  if (!files || !unlocked) return null;
  const empty = files.length === 0;
  if (empty && !editable && !orphans) return null;

  return (
    <div ref={rootRef} data-testid="vault-files-panel" onClick={(e) => e.stopPropagation()} className="space-y-1.5">
      {!empty && (
        <ul className="space-y-1.5" aria-label="Pliki w skarbcu">
          {files.map((f) => {
            const Icon = iconFor(f.mime);
            const thumb = thumbs[f.blob];
            return (
              <li key={f.blob} data-testid="vault-file-row" data-vault-file-name={f.name} className="rounded-field border border-border/60 bg-background/50 px-2 py-1.5">
                <div className="flex items-center gap-2">
                  {thumb
                    ? <img src={thumb} alt="" className="size-8 shrink-0 rounded-control object-cover" />
                    : <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden />}
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-medium text-foreground" title={f.name}>{f.name}</p>
                    <p className="flex items-center gap-1 truncate text-2xs text-muted-foreground">
                      <Lock className="size-3.5 shrink-0" aria-hidden />
                      <span>zaszyfrowany</span>
                      {f.size !== null && <> · <span>{formatFileSize(f.size)}</span></>}
                      {(f.size ?? MAX_VAULT_FILE_BYTES) > ATTACHMENT_SYNC_MAX_BYTES && <> · <span>tylko na urządzeniu, na którym go dodano</span></>}
                    </p>
                  </div>
                  {canPreviewVaultFile(f.mime) && (
                    <IconButton size="sm" onClick={() => void open(f)} title={preview?.blob === f.blob ? "Zamknij podgląd" : "Otwórz"} aria-label={`Otwórz ${f.name}`} aria-expanded={f.mime.startsWith("image/") ? preview?.blob === f.blob : undefined}>
                      <ExternalLink className="size-3.5" />
                    </IconButton>
                  )}
                  <IconButton size="sm" onClick={() => void download(f)} title="Pobierz" aria-label={`Pobierz ${f.name}`}>
                    <Download className="size-3.5" />
                  </IconButton>
                  {editable && (
                    <IconButton size="sm" tone="destructive" onClick={() => void remove(f)} title="Usuń" aria-label={`Usuń ${f.name}`}>
                      <X className="size-3.5" />
                    </IconButton>
                  )}
                </div>
                {preview?.blob === f.blob && (
                  <img src={preview.url} alt={f.name} className="mt-2 max-h-96 w-full rounded-control object-contain" />
                )}
              </li>
            );
          })}
        </ul>
      )}
      {orphans > 0 && (
        <p className="text-2xs text-muted-foreground">
          {orphans} {pluralPl(orphans, ["plik", "pliki", "plików"])} bez opisu — pozostałość po starszej wersji aplikacji; zostaną usunięte po 30 dniach.
        </p>
      )}
      {editable && (
        <div className="flex flex-wrap items-center gap-2">
          <input ref={fileRef} data-testid="vault-file-input" type="file" multiple className="hidden" onChange={(e) => { void add(Array.from(e.target.files ?? [])); e.target.value = ""; }} />
          <input ref={cameraRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => { void add(Array.from(e.target.files ?? [])); e.target.value = ""; }} />
          <Button type="button" variant="chip-add" size="chip" disabled={busy} onClick={() => fileRef.current?.click()}
            title={`Szyfrowany w skarbcu, maks. ${formatFileSize(MAX_VAULT_FILE_BYTES)} na plik`}>
            <Paperclip aria-hidden />
            {busy ? "Szyfrowanie…" : "Dodaj plik"}
          </Button>
          <Button type="button" variant="chip-add" size="chip" disabled={busy} onClick={() => cameraRef.current?.click()}>
            <Camera aria-hidden />
            Zdjęcie
          </Button>
        </div>
      )}
    </div>
  );
}
