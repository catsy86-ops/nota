import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PRIVACY } from "./privacy";

describe("prywatność (4.9)", () => {
  it("strona dla sklepu i okna zgód Androida ma tę samą treść co „O aplikacji”", () => {
    const html = readFileSync("public/privacypolicy.html", "utf8").replace(/\r\n/g, "\n");
    const strona = [...html.matchAll(/<(?:h2|li)>(.*?)<\/(?:h2|li)>/g)].map((m) => m[1]);
    expect(strona).toEqual(PRIVACY.flatMap((g) => [g.title, ...g.items]));
    expect(html).not.toContain("<script");
  });
});
