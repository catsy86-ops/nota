import { afterEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ downloadBlob: vi.fn(async () => "saved") }));
vi.mock("@/lib/downloadBlob", () => ({ downloadBlob: m.downloadBlob }));
import { reportFile, sendReport } from "./problemReport";

const sharing = (share: () => Promise<void>, can = true) => vi.stubGlobal("navigator", { canShare: () => can, share });
afterEach(() => { vi.unstubAllGlobals(); m.downloadBlob.mockClear(); });

/** jsdom nie ma `File.text()`. */
const textOf = (f: File) => new Promise((resolve) => { const r = new FileReader(); r.onload = () => resolve(r.result); r.readAsText(f); });

describe("zgłoszenie problemu (4.9)", () => {
  const file = reportFile("  Zniknęło zdjęcie ", "wersja: 1");

  it("plik zaczyna się od opisu, potem idzie raport", async () => {
    expect(await textOf(file)).toBe("Co się stało:\nZniknęło zdjęcie\n\nwersja: 1");
    expect(file.name).toMatch(/^notki-zgloszenie-\d{4}-\d{2}-\d{2}\.txt$/);
  });
  it("telefon: arkusz udostępniania, a jego zamknięcie niczego nie zapisuje", async () => {
    sharing(async () => {});
    expect(await sendReport(file)).toBe("shared");
    sharing(async () => { throw new DOMException("", "AbortError"); });
    expect(await sendReport(file)).toBe("cancelled");
    expect(m.downloadBlob).not.toHaveBeenCalled();
  });
  it("bez udostępniania albo po jego błędzie zapisuje plik", async () => {
    sharing(async () => {}, false);
    expect(await sendReport(file)).toBe("saved");
    sharing(async () => { throw new DOMException("", "NotAllowedError"); });
    expect(await sendReport(file)).toBe("saved");
    expect(m.downloadBlob).toHaveBeenCalledTimes(2);
  });
});
