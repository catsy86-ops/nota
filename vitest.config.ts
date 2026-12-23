import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react-swc";
import { aliases } from "./vite.aliases";

// Grafik liczy dni i zmianę czasu w strefie lokalnej — testy mają ją stałą,
// także na CI w UTC.
process.env.TZ = "Europe/Warsaw";

export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["./src/test/setup.ts"],
    include: ["src/**/*.{test,spec}.{ts,tsx}"],
    coverage: {
      provider: "v8",
      reporter: ["text", "html"],
      include: ["src/**/*.{ts,tsx}"],
      // Zapadka (4.8 planu dopracowania): logika w `src/lib` nie może stracić pokrycia. Progi = pomiar z 2026-12-23
      // bez 1–2 punktów zapasu; podnosić, gdy pokrycie urośnie, nie obniżać.
      thresholds: { "src/lib/**": { lines: 88, statements: 84, functions: 82, branches: 80 } },
      exclude: [
        "src/components/ui/**",
        "src/test/**",
        "src/**/*.{test,spec}.{ts,tsx}",
        "src/vite-env.d.ts",
        "src/main.tsx",
        "*.config.ts",
      ],
    },
  },
  resolve: {
    alias: aliases,
  },
});
