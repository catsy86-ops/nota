import { afterEach, describe, expect, it } from "vitest";
import { deleteCustomTemplate, saveCustomTemplate, templateForRole, type CustomTemplate } from "./customTemplates";
import { roleDraft } from "./roleTemplate";

const tpl = (id: string, over: Partial<CustomTemplate> = {}): CustomTemplate => ({ id, name: id, emoji: "", title: "", content: "", labels: [], ...over });
const builtin = { title: "Środa", content: "wbudowana", labels: ["dziennik"] };
const now = new Date(2026, 11, 23, 9, 5).getTime();

describe("własny szablon notatki dnia i okresu (N2)", () => {
  afterEach(() => { for (const id of ["a", "b"]) deleteCustomTemplate(id); });

  it("bez szablonu z rolą zostaje układ wbudowany", () => {
    saveCustomTemplate(tpl("a", { content: "zwykły" }));
    expect(roleDraft("day", builtin, now)).toEqual(builtin);
  });
  it("podstawia zmienne, dokłada etykiety i nie gubi wbudowanej", () => {
    saveCustomTemplate(tpl("a", { role: "day", title: "Dziennik {{data_iso}}", content: "{{godzina}} start", labels: ["dziennik", "dom"] }));
    expect(roleDraft("day", builtin, now)).toEqual({ title: "Dziennik 2026-12-23", content: "09:05 start", labels: ["dziennik", "dom"] });
    expect(roleDraft("week", builtin, now)).toEqual(builtin);
  });
  it("pusty tytuł szablonu zostawia tytuł wbudowany", () => {
    saveCustomTemplate(tpl("a", { role: "week", content: "x" }));
    expect(roleDraft("week", builtin, now).title).toBe("Środa");
  });
  it("rola przechodzi na ostatnio zapisany szablon", () => {
    saveCustomTemplate(tpl("a", { role: "day" }));
    saveCustomTemplate(tpl("b", { role: "day" }));
    expect(templateForRole("day")?.id).toBe("b");
    saveCustomTemplate(tpl("a", { role: "day" }));
    expect(templateForRole("day")?.id).toBe("a");
  });
});
