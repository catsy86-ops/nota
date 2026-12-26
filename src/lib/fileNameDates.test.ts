import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { codeOf, sourceFiles } from "@/test/sourceScan";

// Krok 6.5: tuż po północy czasu polskiego UTC pokazuje jeszcze wczoraj — nazwa pliku ma mieć dzień z zegara użytkownika.
const m = vi.hoisted(() => ({ build: vi.fn(), downloadBlob: vi.fn() }));
vi.mock("@/lib/backup/build", () => ({ buildFullBackupWithReport: m.build, describeSkippedAttachments: () => null }));
vi.mock("@/lib/downloadBlob", () => ({ downloadBlob: m.downloadBlob, download: vi.fn() }));

import { downloadDiagReport } from "./diagnosticsReport";
import { saveEmergencyBackup } from "./emergencyBackup";
import { invoiceExportName } from "./ksef/invoiceExport";
import { exportNotesZip } from "./notesZip";

/** 27 grudnia 2026, 00:30 w Polsce (strefa testów z `vitest.config.ts`). */
const PO_POLNOCY = new Date("2026-12-26T23:30:00Z");

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(PO_POLNOCY);
  m.downloadBlob.mockReset().mockResolvedValue("saved");
  m.build.mockReset().mockResolvedValue({ backup: { notes: [{}] }, attachments: {} });
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("data w nazwie pliku tuż po północy", () => {
  it("faktury: zimą i latem", () => {
    expect(invoiceExportName()).toBe("faktury-2026-12-27.notki-faktury.json");
    expect(invoiceExportName(new Date("2026-07-14T22:30:00Z"))).toBe("faktury-2026-07-15.notki-faktury.json");
  });

  it("paczka ZIP z notatkami", async () => {
    await exportNotesZip([], [], []);
    expect(m.downloadBlob).toHaveBeenCalledWith(expect.anything(), "notatki-2026-12-27.zip");
  });

  it("kopia ratunkowa: lokalny dzień i lokalna godzina", async () => {
    await saveEmergencyBackup();
    expect(m.downloadBlob).toHaveBeenCalledWith(expect.anything(), "notki-kopia-awaria-2026-12-27-00-30.json");
  });

  it("raport diagnostyczny z Ustawień", async () => {
    vi.stubGlobal("URL", Object.assign(class extends URL {}, { createObjectURL: () => "blob:raport", revokeObjectURL: () => {} }));
    const names: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) { names.push(this.download); });
    await downloadDiagReport();
    expect(names).toEqual(["notatnik-diagnostyka-2026-12-27.txt"]);
  });

  it("żaden plik w src/ nie wkleja daty UTC po myślniku w nazwie — użyj `dayKey()`", () => {
    const utcName = /-\$\{[^}]*toISOString\(\)\.slice\(/;
    expect(utcName.test("`kopia-${new Date().toISOString().slice(0, 10)}.json`")).toBe(true);
    expect(sourceFiles("src").filter((f) => utcName.test(codeOf(readFileSync(f, "utf8"))))).toEqual([]);
  });
});
