import { useSyncExternalStore } from "react";
import { get as idbGet, set as idbSet, del as idbDel } from "idb-keyval";
import { DANE } from "@/lib/storage/names";
import { yjsStore } from "@/lib/yjsStore";
import { logDiag } from "@/lib/diagnostics";
import { handleFs, type DirFs } from "./dirFs";
import { syncFolder, type FolderSyncReport } from "./run";
import { yjsFolderSyncStore } from "./yjsPort";

/**
 * Faza 7: stan i harmonogram synchronizacji folderu `.md`. Uchwyt folderu w IndexedDB (`kaczy.folderSyncHandle`,
 * per urządzenie, poza kopią). Po restarcie przeglądarki zgoda wraca do „zapytaj” — wtedy czekamy na stuknięcie
 * „Zezwól” (przeglądarka pyta tylko po geście). Przebieg: przy powrocie do okna, co 30 s i 3 s po zmianie notatek.
 */

declare global {
  interface Window {
    showDirectoryPicker?(options?: { id?: string; mode?: "read" | "readwrite" }): Promise<FileSystemDirectoryHandle>;
  }
}

export type FolderSyncPhase = "unsupported" | "off" | "needs-permission" | "idle" | "syncing" | "error";

export interface FolderSyncState {
  phase: FolderSyncPhase;
  folderName: string | null;
  lastAt: number | null;
  last: FolderSyncReport | null;
  error: string | null;
}

const HANDLE_KEY = DANE.folderSyncHandle;
const INTERVAL_MS = 30_000;
const AFTER_CHANGE_MS = 3_000;

const isFolderSyncSupported = () => typeof window !== "undefined" && typeof window.showDirectoryPicker === "function";

let state: FolderSyncState = { phase: isFolderSyncSupported() ? "off" : "unsupported", folderName: null, lastAt: null, last: null, error: null };
const listeners = new Set<() => void>();
const set = (patch: Partial<FolderSyncState>) => { state = { ...state, ...patch }; listeners.forEach((l) => l()); };
const subscribe = (l: () => void) => { listeners.add(l); return () => listeners.delete(l); };
export const useFolderSyncState = () => useSyncExternalStore(subscribe, () => state, () => state);

let handle: FileSystemDirectoryHandle | null = null;
/** Jeden adapter na folder — jego pamięć przeczytanych plików przeżywa między przebiegami. */
let dirFs: { for: FileSystemDirectoryHandle; fs: DirFs } | null = null;
const fsOf = (h: FileSystemDirectoryHandle) => (dirFs?.for === h ? dirFs.fs : (dirFs = { for: h, fs: handleFs(h) }).fs);
let running: Promise<void> | null = null;
let again = false;

async function permission(h: FileSystemDirectoryHandle, ask: boolean): Promise<boolean> {
  const q = (await h.queryPermission?.({ mode: "readwrite" })) ?? "granted";
  if (q === "granted") return true;
  if (!ask) return false;
  return (await h.requestPermission?.({ mode: "readwrite" })) === "granted";
}

/** Jeden przebieg naraz; zmiana w trakcie przebiegu zamawia następny zaraz po nim. */
export function syncNow(): Promise<void> {
  if (running) { again = true; return running; }
  running = (async () => {
    const h = handle;
    if (!h) return;
    if (!(await permission(h, false))) { set({ phase: "needs-permission" }); return; }
    set({ phase: "syncing", error: null });
    try {
      await yjsStore.ready();
      // Pusty dokument przy milczącej bazie wyglądałby jak usunięcie wszystkich notatek i skasowałby pliki.
      if (!yjsStore.loadedFromDisk()) throw new Error("Dane nie wczytały się z dysku");
      const report = await syncFolder(fsOf(h), yjsFolderSyncStore);
      set({ phase: "idle", lastAt: Date.now(), last: report });
    } catch (err) {
      logDiag("warn", "folderSync", "sync failed", err);
      set({ phase: "error", error: err instanceof Error ? err.message : String(err) });
    }
  })().finally(() => {
    running = null;
    if (again) { again = false; void syncNow(); }
  });
  return running;
}

/** Wybór folderu (gest użytkownika). Zwraca, czy folder jest podłączony. */
export async function pickFolder(): Promise<boolean> {
  if (!isFolderSyncSupported()) return false;
  try {
    const h = await window.showDirectoryPicker!({ id: "notki-folder", mode: "readwrite" });
    if (!(await permission(h, true))) return false;
    await idbSet(HANDLE_KEY, h);
    handle = h;
    set({ folderName: h.name, phase: "idle", last: null, lastAt: null });
    await syncNow();
    return true;
  } catch {
    return false; // anulowany wybór
  }
}

/** „Zezwól” po restarcie przeglądarki — tylko z kliknięcia. */
export async function grantPermission(): Promise<boolean> {
  if (!handle || !(await permission(handle, true))) return false;
  set({ phase: "idle" });
  await syncNow();
  return true;
}

/** Odłącza folder. Pliki na dysku zostają nietknięte. */
export async function disconnectFolder(): Promise<void> {
  await idbDel(HANDLE_KEY);
  handle = null;
  set({ phase: isFolderSyncSupported() ? "off" : "unsupported", folderName: null, last: null, lastAt: null, error: null });
}

/** Wczytuje zapamiętany folder i włącza harmonogram. Zwraca funkcję zatrzymującą. */
export function startFolderSync(): () => void {
  if (!isFolderSyncSupported()) return () => {};
  let stopped = false;
  let changeTimer: ReturnType<typeof setTimeout> | undefined;
  const tick = () => { if (!stopped && handle && state.phase !== "needs-permission") void syncNow(); };
  const onFocus = () => tick();
  const onVisible = () => { if (document.visibilityState === "visible") tick(); };
  const onDocUpdate = (_u: Uint8Array, origin: unknown) => {
    if (yjsStore.isPersistenceOrigin(origin)) return;
    clearTimeout(changeTimer);
    changeTimer = setTimeout(tick, AFTER_CHANGE_MS);
  };
  void (async () => {
    const h = await idbGet<FileSystemDirectoryHandle>(HANDLE_KEY).catch(() => undefined);
    if (stopped || !h) return;
    handle = h;
    set({ folderName: h.name, phase: (await permission(h, false)) ? "idle" : "needs-permission" });
    tick();
  })();
  const interval = setInterval(tick, INTERVAL_MS);
  window.addEventListener("focus", onFocus);
  document.addEventListener("visibilitychange", onVisible);
  yjsStore.doc.on("update", onDocUpdate);
  return () => {
    stopped = true;
    clearInterval(interval);
    clearTimeout(changeTimer);
    window.removeEventListener("focus", onFocus);
    document.removeEventListener("visibilitychange", onVisible);
    yjsStore.doc.off("update", onDocUpdate);
  };
}
