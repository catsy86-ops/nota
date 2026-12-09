import { describe, it, expect } from "vitest";
import { embedPreview, EDITOR_EMBED_LINES, extractSection, isBlockEmbed, splitEmbedTarget, MAX_EMBED_DEPTH } from "./embeds";
import type { Note } from "@/lib/types/note";

const doc = [
  "# Plan",
  "wstęp",
  "## Etap 1",
  "- zrobić A",
  "### Szczegóły",
  "- detal",
  "## Etap 2",
  "- zrobić B",
  "# Inny dział",
  "tekst",
].join("\n");

describe("extractSection", () => {
  it("bierze sekcję do następnego nagłówka tego samego lub wyższego poziomu", () => {
    expect(extractSection(doc, "Etap 1")).toBe("## Etap 1\n- zrobić A\n### Szczegóły\n- detal");
  });

  it("sekcja najwyższego poziomu idzie aż do następnego takiego samego", () => {
    expect(extractSection(doc, "Plan")).toBe(doc.split("\n").slice(0, 8).join("\n"));
  });

  it("dopasowanie bez względu na wielkość liter i spacje; brak nagłówka → null", () => {
    expect(extractSection(doc, "  etap 2 ")).toBe("## Etap 2\n- zrobić B");
    expect(extractSection(doc, "nie ma")).toBeNull();
  });
});

describe("cele osadzeń", () => {
  it("dzieli tytuł i nagłówek", () => {
    expect(splitEmbedTarget("Plan#Etap 1")).toEqual({ title: "Plan", heading: "Etap 1" });
    expect(splitEmbedTarget("Plan")).toEqual({ title: "Plan", heading: null });
  });

  it("nagłówek z ^ to osadzenie bloku", () => {
    expect(isBlockEmbed("^abc")).toBe(true);
    expect(isBlockEmbed("Etap")).toBe(false);
    expect(isBlockEmbed(null)).toBe(false);
  });

  it("limit głębokości to 3", () => {
    expect(MAX_EMBED_DEPTH).toBe(3);
  });
});

describe("embedPreview — podgląd w edytorze", () => {
  const mk = (o: Partial<Note>): Note => ({
    id: "x", title: "", content: "", color: "default", pinned: false, archived: false, trashed: false, trashedAt: null,
    labels: [], reminder: null, priority: "none", images: [], checklist: [], folderId: null, order: 0, createdAt: 0, updatedAt: 0, ...o,
  });
  const plan = mk({ id: "p", title: "Plan", content: "Wstęp\n\n## Etap 1\nRury\nKrok ^k1\n## Etap 2\nBiały montaż" });

  it("cała notatka, sekcja nagłówka i blok ^id", () => {
    expect(embedPreview("Plan", [plan])).toEqual({ caption: "Plan", lines: ["Wstęp", "## Etap 1", "Rury", "Krok ^k1", "## Etap 2", "Biały montaż"], more: false });
    expect(embedPreview("plan#Etap 1", [plan])).toMatchObject({ caption: "Plan › Etap 1", lines: ["## Etap 1", "Rury", "Krok ^k1"] });
    expect(embedPreview("Plan#^k1", [plan])).toEqual({ caption: "Plan › ^k1", lines: ["Rury", "Krok"], more: false });
  });

  it("komunikaty: brak notatki, w Koszu, prywatna, brak nagłówka i bloku", () => {
    expect(embedPreview("Inna", [plan])).toEqual({ notice: "Nie ma notatki „Inna”." });
    expect(embedPreview("Plan", [mk({ title: "Plan", trashed: true })])).toEqual({ notice: "Nie ma notatki „Plan”." });
    expect(embedPreview("Sejf", [mk({ title: "Sejf", locked: true })])).toEqual({ notice: "Notatka prywatna — nie osadzam jej tutaj." });
    expect(embedPreview("Plan#Etap 9", [plan])).toEqual({ notice: "Nie ma nagłówka „Etap 9” w „Plan”." });
    expect(embedPreview("Plan#^zz", [plan])).toEqual({ notice: "Nie ma bloku ^zz w „Plan”." });
  });

  it("długa notatka: najwyżej EDITOR_EMBED_LINES linii i znacznik „więcej”", () => {
    const long = mk({ title: "Długa", content: Array.from({ length: EDITOR_EMBED_LINES + 3 }, (_, i) => `linia ${i}`).join("\n") });
    const res = embedPreview("Długa", [long]);
    expect("lines" in res && res.lines.length).toBe(EDITOR_EMBED_LINES);
    expect("more" in res && res.more).toBe(true);
  });
});
