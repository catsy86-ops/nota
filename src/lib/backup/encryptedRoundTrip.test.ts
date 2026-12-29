import { afterEach, describe, expect, it, vi } from "vitest";

const PW = "koparka-na-budowie-2026";

// Przechwytujemy `download`, żeby dostać bajty, które trafiłyby do pliku.
const saved: { data: string; name: string }[] = [];
vi.mock("@/lib/downloadBlob", () => ({
  download: vi.fn(),
  saveBackupBlob: (blob: Blob, name: string) => { void blob.text().then((data) => saved.push({ data, name })); },
}));
const writeToHandle = vi.fn(async (_data: string) => false);
vi.mock("@/lib/backupFileHandle", () => ({ tryWriteBackupToFile: (d: string) => writeToHandle(d) }));

import { exportFullBackup, pickFullBackup } from "./download";

// jsdom nie ma `Blob.text()` — w przeglądarce jest.
if (!Blob.prototype.text) {
  Blob.prototype.text = function text(this: Blob) {
    return new Promise<string>((resolve, reject) => { const r = new FileReader(); r.onload = () => resolve(String(r.result)); r.onerror = () => reject(r.error); r.readAsText(this); });
  };
}

/** Podstawia `<input type=file>` z wybranym plikiem i klika „wybierz”. */
function chooseFile(text: string) {
  const file = new File([text], "kopia.json", { type: "application/json" });
  const real = document.createElement.bind(document);
  vi.spyOn(document, "createElement").mockImplementation((tag: string) => {
    if (tag !== "input") return real(tag);
    const input = real("input");
    input.click = () => queueMicrotask(() => { Object.defineProperty(input, "files", { value: [file] }); input.onchange?.({ target: input } as unknown as Event); });
    return input;
  });
}

afterEach(() => { vi.restoreAllMocks(); saved.length = 0; writeToHandle.mockClear(); });

describe("kopia zaszyfrowana hasłem — eksport i wczytanie (Fala 2.6)", () => {
  it("eksport z hasłem daje szyfrogram, nie dotyka zapamiętanego pliku, a wczytanie z hasłem oddaje kopię", async () => {
    const res = await exportFullBackup("kopia.json", { password: PW });
    expect(writeToHandle).not.toHaveBeenCalled();
    expect(res.filename).toBe("kopia-szyfrowana.json");
    await vi.waitFor(() => expect(saved).toHaveLength(1));
    expect(saved[0].data).toContain("notki-backup-enc");
    expect(saved[0].data).not.toContain('"notes"');

    chooseFile(saved[0].data);
    const backup = await pickFullBackup(PW);
    expect(Array.isArray(backup.notes)).toBe(true);
  });

  it("wczytanie bez hasła i ze złym hasłem odmawia czytelnym komunikatem", async () => {
    await exportFullBackup("kopia.json", { password: PW });
    await vi.waitFor(() => expect(saved).toHaveLength(1));
    const text = saved[0].data;
    chooseFile(text);
    await expect(pickFullBackup()).rejects.toThrow("zaszyfrowana");
    vi.restoreAllMocks();
    chooseFile(text);
    await expect(pickFullBackup("zupelnie-inne-haslo-1")).rejects.toThrow("Złe hasło");
  });

  it("eksport bez hasła zostaje jawny i idzie do zapamiętanego pliku", async () => {
    await exportFullBackup("kopia.json", { allowDownload: false });
    expect(writeToHandle).toHaveBeenCalledTimes(1);
  });
});
