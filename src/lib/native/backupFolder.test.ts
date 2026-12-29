import { beforeEach, describe, expect, it, vi } from "vitest";

const plugin = vi.hoisted(() => ({ status: vi.fn(), pick: vi.fn(), forget: vi.fn(), save: vi.fn(), saveAs: vi.fn() }));
const fs = vi.hoisted(() => ({ writeFile: vi.fn(async () => ({ uri: "file:///cache/out/1/0/k.json" })), appendFile: vi.fn(async () => {}), rmdir: vi.fn(async () => {}) }));
vi.mock("@capacitor/core", () => ({ registerPlugin: () => plugin }));
vi.mock("@capacitor/filesystem", () => ({ Directory: { Cache: "CACHE", External: "EXTERNAL" }, Filesystem: fs }));
const share = vi.hoisted(() => vi.fn(async () => ({})));
vi.mock("@capacitor/share", () => ({ Share: { share } }));
vi.mock("@/lib/native/platform", () => ({ isNativeShell: () => true }));

import { saveBackupBlob } from "@/lib/downloadBlob";
import { hasBackupFile, readLastFileWrite, tryWriteBackupToFile } from "@/lib/backupFileHandle";

const NAME = "notki-kopia-2026-12-29-0700.json";
beforeEach(() => {
  localStorage.clear();
  vi.clearAllMocks();
  plugin.status.mockResolvedValue({ chosen: true, ready: true, name: "NOTKI" });
  plugin.save.mockResolvedValue(undefined);
});

describe("kopia do folderu telefonu (APK)", () => {
  it("zapisuje nowy plik, notuje zapis i nie zostawia kopii w pamięci podręcznej", async () => {
    expect(await hasBackupFile()).toBe(true);
    expect(await tryWriteBackupToFile("{}", { notes: 1, total: 2 }, NAME)).toBe(true);
    expect(plugin.save).toHaveBeenCalledWith({ uri: "file:///cache/out/1/0/k.json", name: NAME });
    expect(readLastFileWrite()?.items).toEqual({ notes: 1, total: 2 });
    expect(fs.rmdir).toHaveBeenCalledTimes(1);
  });

  it("nieudany zapis nie udaje kopii, a plik tymczasowy i tak znika", async () => {
    plugin.save.mockRejectedValue(new Error("brak miejsca"));
    expect(await tryWriteBackupToFile("{}", undefined, NAME)).toBe(false);
    expect(readLastFileWrite()).toBeNull();
    expect(fs.rmdir).toHaveBeenCalledTimes(1);
  });

  it("cofnięty dostęp: nic nie zapisuje i wraca zwykłe przypomnienie", async () => {
    plugin.status.mockResolvedValue({ chosen: true, ready: false, name: "" });
    expect(await hasBackupFile()).toBe(false);
    expect(await tryWriteBackupToFile("{}", undefined, NAME)).toBe(false);
    expect(fs.writeFile).not.toHaveBeenCalled();
  });
});

describe("„Pobierz pełną kopię” w APK", () => {
  const blob = new Blob(["{}"], { type: "application/json" });

  it("otwiera „Zapisz jako”, a nie udostępnianie; rezygnacja to nie zapis", async () => {
    plugin.saveAs.mockResolvedValueOnce({ saved: true }).mockResolvedValueOnce({ saved: false });
    expect(await saveBackupBlob(blob, NAME)).toBe("saved");
    expect(plugin.saveAs).toHaveBeenCalledWith({ uri: "file:///cache/out/1/0/k.json", name: NAME, type: "application/json" });
    expect(await saveBackupBlob(blob, NAME)).toBe("cancelled");
    expect(share).not.toHaveBeenCalled();
    expect(fs.rmdir).toHaveBeenCalledTimes(2);
  });

  it("błąd zapisu mówi o błędzie, a telefon bez okna zapisu dostaje udostępnianie", async () => {
    plugin.saveAs.mockRejectedValueOnce(new Error("nie udało się zapisać pliku")).mockRejectedValueOnce(new Error("brak okna zapisu"));
    expect(await saveBackupBlob(blob, NAME)).toBe("failed");
    expect(share).not.toHaveBeenCalled();
    expect(await saveBackupBlob(blob, NAME)).toBe("saved");
    expect(share).toHaveBeenCalledTimes(1);
  });
});
