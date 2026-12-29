import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import type { FullBackup } from "@/lib/noteSchema";
import { PRACA } from "@/lib/storage/names";

// DA-2: kroki przywracania kopii bez okien — logikę scalania sprawdzają testy `src/lib/backup/*`.
const m = vi.hoisted(() => ({
  pickFullBackup: vi.fn(),
  download: vi.fn(),
  buildFullBackup: vi.fn(),
  restoreFullBackup: vi.fn(),
  inSyncGroup: vi.fn(() => false),
  saveCurrentLocally: vi.fn(),
}));
const toast = vi.hoisted(() => Object.assign(vi.fn(), { success: vi.fn(), warning: vi.fn(), error: vi.fn(), info: vi.fn() }));

vi.mock("@/lib/backup/download", () => ({ pickFullBackup: m.pickFullBackup, download: m.download }));
vi.mock("@/lib/backup/build", () => ({ buildFullBackup: m.buildFullBackup }));
vi.mock("@/lib/backup/merge", async () => {
  const real = await vi.importActual<typeof import("@/lib/backup/merge")>("@/lib/backup/merge");
  return { RestoreCheckError: real.RestoreCheckError, restoreFullBackup: m.restoreFullBackup };
});
vi.mock("@/lib/docReplace", () => ({ inSyncGroup: m.inSyncGroup, saveCurrentLocally: m.saveCurrentLocally }));
vi.mock("sonner", () => ({ toast }));

import { RestoreCheckError } from "@/lib/backup/merge";
import { ALL_SECTIONS, restoreSections, restoreSummary, skippedInBackup, useRestoreBackup } from "./useRestoreBackup";

const FILE = { notes: [{ id: "a" }, { id: "b" }], exportedAt: 1 } as unknown as FullBackup;
const OK = { studyDropped: 0, schedulesSkipped: 0, failed: [] as string[] };

async function opened(reload = vi.fn()) {
  m.pickFullBackup.mockResolvedValue(FILE);
  const h = renderHook(() => useRestoreBackup(reload));
  await act(() => h.result.current.pick());
  return { h, reload };
}

beforeEach(() => {
  vi.clearAllMocks();
  m.inSyncGroup.mockReturnValue(false);
  m.saveCurrentLocally.mockResolvedValue(undefined);
  m.buildFullBackup.mockResolvedValue({ notes: [] });
  m.restoreFullBackup.mockResolvedValue(OK);
});
afterEach(() => vi.useRealTimers());

describe("restoreSections i restoreSummary", () => {
  it("sekcja Pracy obecna także z samym kluczem Pracy w ustawieniach", () => {
    const study = restoreSections({ ...FILE, settings: { [PRACA.store]: "{}" } } as unknown as FullBackup).find((s) => s.key === "study");
    expect(study?.present).toBe(true);
    expect(restoreSections(FILE).every((s) => !s.present)).toBe(true);
  });

  it("błąd sekcji to ostrzeżenie i dłuższa pauza przed odświeżeniem", () => {
    expect(restoreSummary(2, OK)).toEqual({ level: "success", title: "Przywrócono kopię — 2 notatki, odświeżam stronę…", description: undefined, reloadMs: 1200 });
    expect([1, 5, 22].map((n) => restoreSummary(n, OK).title)).toEqual(["1 notatka", "5 notatek", "22 notatki"].map((t) => `Przywrócono kopię — ${t}, odświeżam stronę…`));
    const s = restoreSummary(2, { studyDropped: 1, schedulesSkipped: 0, failed: ["Grafik"] });
    expect(s.level).toBe("warning");
    expect(s.title).toMatch(/^Przywrócono kopię z błędami/);
    expect(s.description).toBe("Pominięto 1 wpis Nauki o nieznanym kształcie. Nie udało się przywrócić: Grafik — ślad jest w diagnostyce.");
    expect(s.reloadMs).toBe(6000);
  });
});

describe("useRestoreBackup", () => {
  it("wybór pliku: anulowanie po cichu, zły plik z komunikatem", async () => {
    const h = renderHook(() => useRestoreBackup(vi.fn()));
    m.pickFullBackup.mockRejectedValueOnce(new Error("Nie wybrano pliku"));
    await act(() => h.result.current.pick());
    expect(toast.error).not.toHaveBeenCalled();
    m.pickFullBackup.mockRejectedValueOnce(new Error("zły JSON"));
    await act(() => h.result.current.pick());
    expect(toast.error).toHaveBeenCalledWith("Nie udało się wczytać kopii: zły JSON");
    expect(h.result.current.backup).toBeNull();
  });

  it("zwykła ścieżka: kopia w OPFS i plik sprzed przywrócenia, potem przywrócenie i odświeżenie", async () => {
    vi.useFakeTimers({ now: new Date("2026-12-26T23:30:00Z") }); // 27 grudnia, 00:30 w Polsce
    const { h, reload } = await opened();
    act(() => h.result.current.setSection("versions", false));
    await act(() => h.result.current.restore());
    expect(m.saveCurrentLocally).toHaveBeenCalledTimes(1);
    expect(m.download).toHaveBeenCalledWith(expect.any(String), "notki-przed-przywroceniem-2026-12-27.json", "application/json");
    expect(m.restoreFullBackup).toHaveBeenCalledWith(FILE, { ...ALL_SECTIONS, versions: false, skip: [] }, expect.objectContaining({ signal: expect.any(AbortSignal) }));
    expect(toast.success).toHaveBeenCalledWith("Przywrócono kopię — 2 notatki, odświeżam stronę…", undefined);
    expect(reload).not.toHaveBeenCalled();
    act(() => { vi.advanceTimersByTime(1200); });
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("sparowane urządzenia: najpierw pytanie, nic nie zapisane; potwierdzenie rusza przywracanie", async () => {
    m.inSyncGroup.mockReturnValue(true);
    const { h } = await opened();
    await act(() => h.result.current.restore());
    expect(h.result.current.syncAsk).toEqual([]);
    expect(m.saveCurrentLocally).not.toHaveBeenCalled();
    expect(m.restoreFullBackup).not.toHaveBeenCalled();
    await act(async () => { h.result.current.confirmSync(); });
    expect(h.result.current.syncAsk).toBeNull();
    expect(m.restoreFullBackup).toHaveBeenCalledTimes(1);
  });

  it("bez OPFS: pytanie, czy plik się zapisał; „Tak” przywraca bez drugiej kopii", async () => {
    m.saveCurrentLocally.mockRejectedValue(new Error("brak OPFS"));
    const { h } = await opened();
    await act(() => h.result.current.restore());
    expect(m.download).toHaveBeenCalledTimes(1);
    expect(h.result.current.askSaved).toEqual([]);
    expect(h.result.current.busy).toBe(false);
    expect(m.restoreFullBackup).not.toHaveBeenCalled();
    await act(async () => { h.result.current.confirmSaved(); });
    expect(m.restoreFullBackup).toHaveBeenCalledTimes(1);
    expect(m.download).toHaveBeenCalledTimes(1);
    expect(m.saveCurrentLocally).toHaveBeenCalledTimes(1);
  });

  it("bez OPFS i bez pliku kopii: przywracanie wstrzymane", async () => {
    m.saveCurrentLocally.mockRejectedValue(new Error("brak OPFS"));
    m.buildFullBackup.mockRejectedValue(new Error("brak miejsca"));
    const { h } = await opened();
    await act(() => h.result.current.restore());
    expect(toast.error).toHaveBeenCalledWith(expect.stringMatching(/przywracanie wstrzymane: brak miejsca$/));
    expect(m.restoreFullBackup).not.toHaveBeenCalled();
    expect(h.result.current.askSaved).toBeNull();
    expect(h.result.current.busy).toBe(false);
  });

  it("uszkodzone części: pytanie, potem przywrócenie bez nich i bez ponownej kopii", async () => {
    m.restoreFullBackup.mockRejectedValueOnce(new RestoreCheckError(["Grafik"]));
    const { h } = await opened();
    await act(() => h.result.current.restore());
    expect(h.result.current.broken).toEqual(["Grafik"]);
    expect(h.result.current.busy).toBe(false);
    await act(async () => { h.result.current.restoreWithoutBroken(); });
    expect(m.restoreFullBackup).toHaveBeenLastCalledWith(FILE, { ...ALL_SECTIONS, skip: ["Grafik"] }, expect.anything());
    expect(m.saveCurrentLocally).toHaveBeenCalledTimes(1);
  });

  it("przerwanie: komunikat, okno kopii zamknięte", async () => {
    m.restoreFullBackup.mockRejectedValue(new DOMException("stop", "AbortError"));
    const { h } = await opened();
    await act(() => h.result.current.restore());
    expect(toast.info).toHaveBeenCalledWith("Przerwano. Twoje notatki są takie jak przed przywracaniem, a nowe z kopii, które zdążyły wejść, zostają.");
    expect(h.result.current.backup).toBeNull();
    expect(h.result.current.progress).toBeNull();
  });

  it("w trakcie przywracania okna nie da się zamknąć; postęp przychodzi z restoreFullBackup", async () => {
    let finish!: (v: typeof OK) => void;
    m.restoreFullBackup.mockImplementation((_b, _o, { onProgress }) => { onProgress(1, 2); return new Promise((res) => { finish = res; }); });
    const { h } = await opened();
    let run!: Promise<void>;
    await act(async () => { run = h.result.current.restore(); });
    expect(h.result.current.busy).toBe(true);
    expect(h.result.current.progress).toEqual({ done: 1, total: 2 });
    act(() => h.result.current.dismiss());
    expect(h.result.current.backup).toBe(FILE);
    await act(async () => { finish(OK); await run; });
  });

  it("nowy plik zeruje sekcje i wymusza nową kopię sprzed przywrócenia", async () => {
    m.restoreFullBackup.mockRejectedValueOnce(new Error("dysk"));
    const { h } = await opened();
    act(() => h.result.current.setSection("study", false));
    await act(() => h.result.current.restore());
    expect(toast.error).toHaveBeenCalledWith("Nie udało się przywrócić kopii: dysk");
    await act(() => h.result.current.pick());
    expect(h.result.current.opts).toEqual(ALL_SECTIONS);
    await act(() => h.result.current.restore());
    expect(m.saveCurrentLocally).toHaveBeenCalledTimes(2);
  });
});

describe("pominięte pliki w kopii (B2.6)", () => {
  it("liczba z raportu kopii i dopisek w podsumowaniu przywracania", () => {
    expect(skippedInBackup(undefined)).toBe(0);
    expect(skippedInBackup({ tooLarge: 2, missing: 1, journalPhotos: 2, siteDocs: 1, recordings: 0 })).toBe(3);
    expect(skippedInBackup({ tooLarge: 1, missing: 1, journalPhotos: 0, siteDocs: 0 })).toBe(2);
    const s = restoreSummary(2, { studyDropped: 0, schedulesSkipped: 0, failed: [] }, 3);
    expect(s.level).toBe("success");
    expect(s.description).toMatch(/W kopii brakowało 3 plików/);
  });
});
