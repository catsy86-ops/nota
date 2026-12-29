import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";

/**
 * Zwykłe `lazy()` w powłoce aplikacji: plik, który się nie pobierze (słaby zasięg, pierwsze otwarcie), rzuca do najbliższej
 * granicy błędu. Poza widokami z `ViewErrorBoundary` jest nią cała aplikacja — tak dodatek „Jesteś przy budowie” wyłączał
 * wszystkie ekrany. Dlatego dodatki są przez `lazyOptional`, a okna i narzędzia przez `lazyPart`.
 */
const GUARDED: Record<string, string> = {
  // Widoki w `Index.tsx`, każdy we własnym `ViewErrorBoundary`.
  RemindersView: "Terminy", WidgetPanel: "Widżet", StudyView: "Praca", DebtsView: "Długi", CanvasView: "Kanwa",
  CwiczeniaView: "Ćwiczenia", ShiftsView: "Grafik", ReminderCalendarView: "Kalendarz", WeekView: "Ten tydzień",
};
/** Własny zapas zamiast osłony: surowy tekst notatki. */
const OWN_FALLBACK = ["components/MarkdownRenderer.tsx:Impl", "components/WikiEmbed.tsx:MarkdownRenderer"];

it("leniwe części powłoki mają osłonę", () => {
  const files = ["pages", "components"].flatMap((dir) => readdirSync(join("src", dir)).filter((f) => /\.tsx?$/.test(f) && !f.includes(".test.")).map((f) => `${dir}/${f}`));
  const bare = files.flatMap((f) => [...readFileSync(join("src", f), "utf8").matchAll(/const (\w+) = lazy[(<]/g)].map((m) => `${f}:${m[1]}`));
  expect(bare.filter((x) => !(x.split(":")[1] in GUARDED) && !OWN_FALLBACK.includes(x))).toEqual([]);

  const index = readFileSync("src/pages/Index.tsx", "utf8");
  for (const name of Object.values(GUARDED)) expect(index).toContain(`<ViewErrorBoundary name="${name}">`);
});
