import { describe, expect, it } from "vitest";
import { reminderText } from "./plainText";

describe("reminderText — treść w dymku terminu", () => {
  it("lista zadań: ile zrobione i pierwsze otwarte, bez znaczników", () => {
    expect(reminderText({ content: "- [ ] zawór **kulowy**\n- [x] kolanka" })).toBe("1 z 2 zrobione · zawór kulowy");
    expect(reminderText({ content: "", checklist: [{ text: "rura", checked: true }] })).toBe("1 z 1 zrobione");
  });
  it("zwykła treść bez formatowania", () => {
    expect(reminderText({ content: "## Plan\n**ważne** [[Dom|dom]]" })).toBe("Plan\nważne dom");
    expect(reminderText({ content: "" })).toBe("");
  });
});
