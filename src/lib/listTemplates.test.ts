import { describe, expect, it } from "vitest";
import { LIST_TEMPLATES, listTemplateChecklist, listTemplateMarkdown } from "./listTemplates";

const shopping = LIST_TEMPLATES.find((t) => t.id === "shopping")!;
const meds = LIST_TEMPLATES.find((t) => t.id === "meds")!;

describe("listTemplates (NN-2)", () => {
  it("działy są pozycjami głównymi, produkty podzadaniami", () => {
    let n = 0;
    const items = listTemplateChecklist(shopping, () => `i${n++}`);
    expect(items[0]).toEqual({ id: "i0", text: "Warzywa i owoce", checked: false });
    expect(items[1]).toEqual({ id: "i1", text: "pomidory", checked: false, indent: 1 });
    expect(items.filter((i) => !i.indent).map((i) => i.text)).toEqual(shopping.sections.map((s) => s.name));
    expect(new Set(items.map((i) => i.id)).size).toBe(items.length);
  });
  it("lista bez działów jest płaska", () => {
    const items = listTemplateChecklist(meds);
    expect(items.every((i) => i.indent === undefined)).toBe(true);
    expect(listTemplateMarkdown(meds)).toBe("- [ ] Nazwa — dawka — rano\n- [ ] Nazwa — dawka — wieczorem");
  });
  it("Markdown: dział jako ### i pusta linia między działami", () => {
    expect(listTemplateMarkdown(shopping)).toMatch(/^### Warzywa i owoce\n- \[ \] pomidory\n- \[ \] ziemniaki\n- \[ \] jabłka\n\n### Pieczywo\n/);
  });
  it("identyfikatory szablonów są unikalne", () => {
    expect(new Set(LIST_TEMPLATES.map((t) => t.id)).size).toBe(LIST_TEMPLATES.length);
  });
});
