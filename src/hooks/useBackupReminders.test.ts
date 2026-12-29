import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import type { Note } from "@/hooks/useNotes";

// QL-2: z wybranym plikiem kopia zapisuje się sama raz dziennie — przy otwarciu i przy schowaniu aplikacji.
// (W e2e uchwyt pliku z OPFS zamyka stronę testową przy odczycie z IndexedDB — logika sprawdzana tutaj.)
const exportFullBackup = vi.fn();
const hasBackupFile = vi.fn();
vi.mock("@/lib/backup/download", () => ({ exportFullBackup: (...a: unknown[]) => exportFullBackup(...a), settleBackup: vi.fn() }));
vi.mock("@/lib/backup/build", () => ({ describeSkippedAttachments: () => null }));
vi.mock("@/lib/backup/parse", () => ({ BACKUP_OVERSIZE_NOTE: "" }));
const lastWrite = vi.fn();
const content = { total: 5, work: null as number | null, other: false, loaded: true };
vi.mock("@/lib/backupFileHandle", () => ({ hasBackupFile: () => hasBackupFile(), readLastFileWrite: () => lastWrite() }));
vi.mock("@/lib/yjsStore", () => ({ yjsStore: { doc: {}, loadedFromDisk: () => content.loaded } }));
vi.mock("@/lib/contentCount", async (real) => ({
  ...(await real<typeof import("@/lib/contentCount")>()),
  countContent: () => ({ notes: content.total, other: 0, total: content.total }),
  hasOtherContent: () => content.other,
  oldestWorkAt: () => content.work,
}));
vi.mock("@/lib/tabLock", () => ({ AUTO_BACKUP_LOCK: "x", withLockIfFree: (_: string, fn: () => Promise<unknown>) => fn() }));
vi.mock("@/hooks/useNotes", () => ({ whenNotesReady: () => Promise.resolve() }));
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), warning: vi.fn(), error: vi.fn() }) }));

const { useBackupReminders } = await import("./useBackupReminders");

const DAY = 24 * 60 * 60 * 1000;
const note = { id: "a", createdAt: Date.now() - 10 * DAY } as Note;
const prefs = { autoExportDays: 7, backupReminderDays: 0 };
const lastBackup = (agoMs: number) => localStorage.setItem("kaczy.lastAutoExport", String(Date.now() - agoMs));
const flush = async () => { await act(async () => { await vi.advanceTimersByTimeAsync(3000); }); };
const hide = async () => {
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
  await act(async () => { document.dispatchEvent(new Event("visibilitychange")); await Promise.resolve(); await Promise.resolve(); });
};

describe("useBackupReminders — dzienny zapis do pliku (QL-2)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
    sessionStorage.clear();
    exportFullBackup.mockReset().mockResolvedValue({ filename: "k.json", size: 2048, savedToFile: true, attachments: {}, oversize: false });
    hasBackupFile.mockReset().mockResolvedValue(true);
    lastWrite.mockReset().mockReturnValue(null);
    content.total = 5;
    content.work = null;
    content.other = false;
    content.loaded = true;
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "visible" });
  });
  afterEach(() => { vi.useRealTimers(); });

  it("plik wybrany, ostatnia kopia 2 dni temu (interwał 7 dni nie minął) — zapis przy otwarciu bez pytania", async () => {
    lastBackup(2 * DAY);
    renderHook(() => useBackupReminders(prefs, [note], []));
    await flush();
    expect(exportFullBackup).toHaveBeenCalledTimes(1);
    expect(exportFullBackup.mock.calls[0][1]).toEqual({ allowDownload: false });
    expect(Number(localStorage.getItem("kaczy.lastAutoExport"))).toBeGreaterThan(Date.now() - 1000);
  });

  it("kopia za duża do wczytania: poprzedni plik zostaje, a aplikacja mówi dlaczego i nie zalicza kopii", async () => {
    const { toast } = await import("sonner");
    vi.mocked(toast.warning).mockClear();
    lastBackup(2 * DAY);
    const before = localStorage.getItem("kaczy.lastAutoExport");
    exportFullBackup.mockResolvedValue({ filename: "k.json", size: 1, savedToFile: false, attachments: {}, oversize: true });
    renderHook(() => useBackupReminders(prefs, [note], []));
    await flush();
    expect(toast.warning).toHaveBeenCalledWith("Kopia automatyczna wstrzymana", expect.objectContaining({ description: expect.stringContaining("Poprzedni plik kopii zostaje") }));
    expect(localStorage.getItem("kaczy.lastAutoExport")).toBe(before);
  });

  it("sam Grafik (zero notatek i wpisów) dalej zapisuje plik; naprawdę pusty stan nie zapisuje i nie blokuje przypomnienia", async () => {
    lastBackup(2 * DAY);
    content.total = 0;
    const first = renderHook(() => useBackupReminders(prefs, [], []));
    await flush();
    first.unmount();
    expect(exportFullBackup).not.toHaveBeenCalled();
    expect(sessionStorage.getItem("kaczy.autoBackupDone")).toBeNull();
    content.other = true;
    renderHook(() => useBackupReminders(prefs, [], []));
    await flush();
    expect(exportFullBackup).toHaveBeenCalledTimes(1);
  });

  it("dane nie wczytały się z dysku: nic nie nadpisuje pliku, choć jest już nowa notatka", async () => {
    lastBackup(2 * DAY);
    content.loaded = false;
    renderHook(() => useBackupReminders(prefs, [note], []));
    await flush();
    await hide();
    expect(exportFullBackup).not.toHaveBeenCalled();
  });

  it("pusty stan i duży ubytek nie nadpisują pliku przy otwarciu ani przy schowaniu (1.D)", async () => {
    lastBackup(2 * DAY);
    lastWrite.mockReturnValue({ at: 1, bytes: 1, items: { notes: 40, total: 40 } });
    for (const total of [0, 12]) {
      content.total = total;
      sessionStorage.clear();
      const { unmount } = renderHook(() => useBackupReminders(prefs, [note], []));
      await flush();
      await hide();
      unmount();
    }
    expect(exportFullBackup).not.toHaveBeenCalled();
    content.total = 30;
    sessionStorage.clear();
    renderHook(() => useBackupReminders(prefs, [note], []));
    await flush();
    expect(exportFullBackup).toHaveBeenCalledTimes(1);
  });

  it("sama Praca, bez notatek: kopia też jest robiona (1.C)", async () => {
    content.work = Date.now() - 10 * DAY;
    renderHook(() => useBackupReminders(prefs, [], []));
    await flush();
    expect(exportFullBackup).toHaveBeenCalledTimes(1);
  });

  it("kopia dziś — nic; bez wybranego pliku — dalej czeka na interwał", async () => {
    lastBackup(2 * 60 * 60 * 1000);
    renderHook(() => useBackupReminders(prefs, [note], []));
    await flush();
    expect(exportFullBackup).not.toHaveBeenCalled();

    hasBackupFile.mockResolvedValue(false);
    lastBackup(2 * DAY);
    sessionStorage.clear();
    renderHook(() => useBackupReminders(prefs, [note], []));
    await flush();
    expect(exportFullBackup).not.toHaveBeenCalled();
  });

  it("schowanie aplikacji dzień po ostatniej kopii — cichy zapis do pliku", async () => {
    lastBackup(2 * 60 * 60 * 1000);
    renderHook(() => useBackupReminders(prefs, [note], []));
    await flush();
    expect(exportFullBackup).not.toHaveBeenCalled();
    lastBackup(26 * 60 * 60 * 1000);
    await hide();
    await vi.waitFor(() => expect(exportFullBackup).toHaveBeenCalledTimes(1));
  });

  it("auto-backup wyłączony (0 dni) — ani przy otwarciu, ani przy schowaniu", async () => {
    lastBackup(5 * DAY);
    renderHook(() => useBackupReminders({ ...prefs, autoExportDays: 0 }, [note], []));
    await flush();
    await hide();
    await act(async () => { await vi.advanceTimersByTimeAsync(100); });
    expect(exportFullBackup).not.toHaveBeenCalled();
  });
});
