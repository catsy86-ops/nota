import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { IDB, IDB_RESET } from "./names";

/** Nazwa bazy IndexedDB żyje tylko w `IDB` (`names.ts`) — reset i spis nie mogą jej przeoczyć. */
const ROOT = join(__dirname, "..", "..", "..");
const SRC = join(ROOT, "src");
/**
 * Pierwszy argument otwarcia lub skasowania bazy: `IDB.*`, parametr (`dbName`, `name`) albo stała-alias z rejestru.
 * Literał albo inna stała (`const FOO_DB = "kaczy-foo"`) wywraca test.
 */
const OPEN_OUTSIDE_REGISTRY = /(?:createStore|indexedDB\.open|deleteDatabase|IndexeddbPersistence|createYjsStore|createImageStore)\(\s*(?!IDB\.|dbName\b|name\b|`\$\{dbName\}|EMBED_DB\b|PUSH_KEYS_DB\b|INDEX_DB\b)/;

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const path = join(dir, e.name);
    if (e.isDirectory()) return e.name === "test" ? [] : sourceFiles(path);
    return /\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name) ? [path] : [];
  });
}

describe("nazwy baz IndexedDB", () => {
  it("kod otwiera i kasuje bazy tylko po nazwie z rejestru", () => {
    const offenders = sourceFiles(SRC)
      .filter((p) => OPEN_OUTSIDE_REGISTRY.test(readFileSync(p, "utf8")))
      .map((p) => relative(ROOT, p).replace(/\\/g, "/"));
    expect(offenders).toEqual([]);
  });

  it("miniatury to baza obrazów z przyrostkiem `-thumbs` (imageStore ją tak wylicza)", () => {
    expect(IDB.thumbs).toBe(`${IDB.images}-thumbs`);
    expect(readFileSync(join(SRC, "lib", "imageStore.ts"), "utf8")).toContain("`${dbName}-thumbs`");
  });

  it("Service Worker powiadomień otwiera tę samą bazę kluczy push co strona", () => {
    expect(readFileSync(join(ROOT, "public", "sw-notifications.js"), "utf8")).toContain(`const PUSH_KEYS_DB = "${IDB.pushKeys}";`);
  });

  it("awaryjny reset kasuje wszystko poza kolejką zdjęć", () => {
    expect([...IDB_RESET].sort()).toEqual(Object.values(IDB).filter((n) => n !== IDB.photoQueue).sort());
    expect(IDB_RESET).toContain(IDB.relay);
  });

  it("każda baza jest opisana w docs/dane-spisy.md", () => {
    const spis = readFileSync(join(ROOT, "docs", "dane-spisy.md"), "utf8");
    expect(Object.values(IDB).filter((n) => !spis.includes(`\`${n}\``))).toEqual([]);
  });
});
