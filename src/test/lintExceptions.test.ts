import { readFileSync } from "node:fs";
import { relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { sourceFiles } from "./sourceScan";

/** 4.8 planu dopracowania: każde wyłączenie reguły ESLint ma powód — po ` -- ` albo w komentarzu tuż nad nim. */
describe("wyłączenia ESLint", () => {
  it("mają zapisany powód", () => {
    const root = process.cwd();
    const offenders = [...sourceFiles(resolve(root, "src")), ...sourceFiles(resolve(root, "e2e"))].flatMap((path) => {
      const lines = readFileSync(path, "utf8").split("\n");
      return lines.flatMap((line, i) =>
        /eslint-disable/.test(line) && !/ -- \S/.test(line) && !/^\s*(\/\/|\*|\/\*)/.test(lines[i - 1] ?? "")
          ? [`${relative(root, path).replace(/\\/g, "/")}:${i + 1}`] : []);
    });
    expect(offenders).toEqual([]);
  });
});
