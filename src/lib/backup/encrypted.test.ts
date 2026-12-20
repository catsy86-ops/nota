import { describe, expect, it } from "vitest";
import { decryptBackupText, encryptBackupText, encryptedBackupName, ENCRYPTED_BACKUP_FORMAT, isEncryptedBackup } from "./encrypted";

const PW = "koparka-na-budowie-2026";
const FAST = 1000;
const JSON_TEXT = JSON.stringify({ version: 3, notes: [{ id: "a", title: "Łódź" }] });

describe("zaszyfrowana kopia", () => {
  it("odszyfrowuje to, co zaszyfrowała, i jest rozpoznawana po początku pliku", async () => {
    const enc = await encryptBackupText(JSON_TEXT, PW, FAST);
    expect(isEncryptedBackup(enc)).toBe(true);
    expect(enc).not.toContain("Łódź");
    expect(await decryptBackupText(enc, PW, FAST)).toBe(JSON_TEXT);
  });

  it("jawna kopia nie jest rozpoznawana jako zaszyfrowana", () => {
    expect(isEncryptedBackup(JSON_TEXT)).toBe(false);
    expect(isEncryptedBackup(`{"notes":[],"format":"${ENCRYPTED_BACKUP_FORMAT}"}`)).toBe(false);
  });

  it("zły klucz albo zmieniony szyfrogram → decrypt-failed", async () => {
    const enc = await encryptBackupText(JSON_TEXT, PW, FAST);
    await expect(decryptBackupText(enc, "inne-haslo-12345", FAST)).rejects.toMatchObject({ code: "decrypt-failed" });
    const f = JSON.parse(enc) as { data: string };
    f.data = f.data.slice(0, -4) + (f.data.endsWith("AAAA") ? "BBBB" : "AAAA");
    await expect(decryptBackupText(JSON.stringify(f), PW, FAST)).rejects.toMatchObject({ code: "decrypt-failed" });
  });

  it("odrzuca słabe hasło, za mało iteracji i obcy format", async () => {
    await expect(encryptBackupText(JSON_TEXT, "krotkie")).rejects.toThrow("weak-password");
    const enc = await encryptBackupText(JSON_TEXT, PW, FAST);
    await expect(decryptBackupText(enc, PW)).rejects.toMatchObject({ code: "weak-params" });
    await expect(decryptBackupText("nie json", PW, FAST)).rejects.toMatchObject({ code: "bad-format" });
    await expect(decryptBackupText(JSON.stringify({ ...JSON.parse(enc), format: "notki-invoices" }), PW, FAST)).rejects.toMatchObject({ code: "bad-format" });
  });

  it("dopisuje „-szyfrowana” do nazwy pliku", () => {
    expect(encryptedBackupName("notki-kopia-2026-12-20-1200.json")).toBe("notki-kopia-2026-12-20-1200-szyfrowana.json");
  });
});

describe("zaszyfrowana kopia — parametry z pliku", () => {
  it("odrzuca iteracje poza zakresem i sól o złej długości", async () => {
    const f = JSON.parse(await encryptBackupText(JSON_TEXT, PW, FAST)) as Record<string, unknown>;
    for (const iter of [FAST - 1, 3_000_001, 1.5, NaN, "1000"]) {
      await expect(decryptBackupText(JSON.stringify({ ...f, iter }), PW, FAST)).rejects.toMatchObject({ code: "weak-params" });
    }
    await expect(decryptBackupText(JSON.stringify({ ...f, salt: "AAAA" }), PW, FAST)).rejects.toMatchObject({ code: "bad-format" });
  });
});
