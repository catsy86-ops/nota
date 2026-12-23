import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import * as names from "./names";
import { IDB, IDB_RESET, SIGNALS } from "./names";

/** 4.8 planu dopracowania: nowy klucz `localStorage` bez wiersza w spisie danych (`docs/dane-spisy.md`) wywraca test. */
describe("spis kluczy localStorage", () => {
  it("każdy klucz z rejestru jest opisany w docs/dane-spisy.md", () => {
    const spis = readFileSync(join(__dirname, "..", "..", "..", "docs", "dane-spisy.md"), "utf8");
    // Zdarzenia i kanały (`SIGNALS`) nie są pamięcią, a bazy IndexedDB pilnuje `idbNames.test.ts`.
    const groups = Object.values(names).filter((g) => typeof g === "object" && ![IDB, IDB_RESET, SIGNALS].includes(g as never)) as unknown as Record<string, unknown>[];
    const keys = groups.flatMap((g) => Object.values(g)).filter((v): v is string => typeof v === "string");
    expect(keys.length).toBeGreaterThan(100);
    expect(keys.filter((k) => !spis.includes(k))).toEqual([]);
  });
});
