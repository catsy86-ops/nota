import "fake-indexeddb/auto";
import { set } from "idb-keyval";
import { beforeEach, describe, expect, it, vi } from "vitest";

const writeToHandle = vi.hoisted(() => vi.fn(async (_data: string) => true));
vi.mock("@/lib/backupFileHandle", () => ({ tryWriteBackupToFile: (d: string) => writeToHandle(d) }));

import { DANE } from "@/lib/storage/names";
import { yjsStore } from "@/lib/yjsStore";
import { BackupKeyMissingError, clearBackupKey, createBackupKey, readBackupKey, saveBackupKey } from "./backupKey";
import { exportFullBackup } from "./download";
import { decryptBackupText, encryptBackupWithKey } from "./encrypted";
import { isEncryptedBackup } from "./parse";

const PW = "koparka-na-budowie-2026";
const FAST = 1000;

beforeEach(async () => { await clearBackupKey(); writeToHandle.mockClear(); await yjsStore.ready(); });

describe("klucz kopii (krok 30)", () => {
  it("kopia automatyczna idzie do zapamiętanego pliku zaszyfrowana, a hasło i kod awaryjny ją otwierają", async () => {
    vi.spyOn(yjsStore, "loadedFromDisk").mockReturnValue(true);
    const { backupKey, recoveryCode } = await createBackupKey(PW, FAST);
    expect(await readBackupKey()).toBeNull(); // utworzony, ale jeszcze niewłączony
    await saveBackupKey(backupKey);
    const res = await exportFullBackup("kopia.json", { allowDownload: false });
    expect(res).toMatchObject({ savedToFile: true, encrypted: true });
    const text = writeToHandle.mock.calls[0][0];
    expect(isEncryptedBackup(text)).toBe(true);
    expect(text).not.toContain('"notes"');
    for (const secret of [PW, recoveryCode, recoveryCode.toLowerCase().replace(/-/g, " ")]) {
      expect(JSON.parse(await decryptBackupText(text, secret, FAST))).toHaveProperty("notes");
    }
    await expect(decryptBackupText(text, "inne-haslo-12345", FAST)).rejects.toMatchObject({ code: "decrypt-failed" });
  });

  it("brak klucza przy włączonym szyfrowaniu zatrzymuje kopię, zamiast zapisać ją jawnie", async () => {
    await saveBackupKey((await createBackupKey(PW, FAST)).backupKey);
    await set(DANE.backupKey, undefined);
    await expect(readBackupKey()).rejects.toBeInstanceOf(BackupKeyMissingError);
    await expect(exportFullBackup("kopia.json", { allowDownload: false })).rejects.toBeInstanceOf(BackupKeyMissingError);
    expect(writeToHandle).not.toHaveBeenCalled();
  });

  it("klucza nie da się wyjąć z bazy, a słabe hasło nie przechodzi", async () => {
    const { backupKey } = await createBackupKey(PW, FAST);
    expect(backupKey.key.extractable).toBe(false);
    await expect(createBackupKey("krotkie", FAST)).rejects.toThrow("weak-password");
  });

  it("zmieniony nagłówek albo treść nie przechodzą; po zmianie hasła starą kopię otwiera stare hasło", async () => {
    const old = (await createBackupKey(PW, FAST)).backupKey;
    const next = (await createBackupKey(`${PW}-nowe`, FAST)).backupKey;
    const text = await encryptBackupWithKey("treść", old);
    expect(await decryptBackupText(text, PW, FAST)).toBe("treść");
    const f = JSON.parse(text) as Record<string, unknown>;
    await expect(decryptBackupText(JSON.stringify({ ...f, key: next.meta }), `${PW}-nowe`, FAST)).rejects.toMatchObject({ code: "decrypt-failed" });
    await expect(decryptBackupText(JSON.stringify({ ...f, key: { v: 1 } }), PW, FAST)).rejects.toMatchObject({ code: "bad-format" });
    await expect(decryptBackupText(text, PW)).rejects.toMatchObject({ code: "weak-params" });
  });
});
