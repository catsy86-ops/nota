import { defineConfig } from "vitest/config";
import base from "./vitest.config";

// Testy mutacyjne (A4.7, `stryker.config.json`): tylko testy modułów, które Stryker mutuje.
// Pełny zestaw nie mieści się w czasie pierwszego przebiegu z pokryciem na test. Bez `mergeConfig`,
// bo ten dokleja listę `include` do pełnej zamiast ją zastąpić.
export default defineConfig({
  ...base,
  test: {
    ...base.test,
    include: [
      "src/lib/debts/**/*.test.ts",
      "src/lib/shifts/**/*.test.ts",
      "src/lib/ksef/**/*.test.ts",
    ],
  },
});