import { describe, expect, it } from "vitest";
import { HISTORY_LIMIT, TEXT_GROUP_MS, emptyHistory, recordEdit, redoEdit, undoEdit } from "./editHistory";

describe("editHistory (NN-1)", () => {
  it("pisanie bez przerwy to jeden krok, przerwa zaczyna nowy", () => {
    let h = emptyHistory<string>();
    h = recordEdit(h, "", "text", 0);
    h = recordEdit(h, "a", "text", 300);
    h = recordEdit(h, "ab", "text", 600);
    expect(h.past).toEqual([""]);
    h = recordEdit(h, "abc", "text", 600 + TEXT_GROUP_MS);
    expect(h.past).toEqual(["", "abc"]);
  });

  it("zmiana listy jest osobnym krokiem i przerywa sklejanie tekstu", () => {
    let h = emptyHistory<string>();
    h = recordEdit(h, "t0", "text", 0);
    h = recordEdit(h, "t1", "list", 10);
    h = recordEdit(h, "l1", "text", 20);
    expect(h.past).toEqual(["t0", "t1", "l1"]);
  });

  it("cofnij i ponów przechodzą po stanach w obie strony; nowa zmiana kasuje ponów", () => {
    let h = emptyHistory<string>();
    h = recordEdit(h, "A", "list", 0); // A → B
    h = recordEdit(h, "B", "list", 1); // B → C
    const u1 = undoEdit(h, "C")!;
    expect(u1.value).toBe("B");
    const u2 = undoEdit(u1.history, "B")!;
    expect(u2.value).toBe("A");
    expect(undoEdit(u2.history, "A")).toBeNull();
    const r1 = redoEdit(u2.history, "A")!;
    expect(r1.value).toBe("B");
    const after = recordEdit(r1.history, "B", "text", 2);
    expect(after.future).toEqual([]);
    expect(redoEdit(after, "X")).toBeNull();
  });

  it("po cofnięciu pisanie nie skleja się z krokiem sprzed cofnięcia", () => {
    let h = recordEdit(emptyHistory<string>(), "", "text", 0);
    const u = undoEdit(h, "abc")!;
    h = recordEdit(u.history, "", "text", 10);
    expect(h.past).toEqual([""]);
    expect(undoEdit(h, "x")!.value).toBe("");
  });

  it("stos ma limit", () => {
    let h = emptyHistory<number>();
    for (let i = 0; i < HISTORY_LIMIT + 5; i++) h = recordEdit(h, i, "list", i);
    expect(h.past.length).toBe(HISTORY_LIMIT);
    expect(h.past[0]).toBe(5);
  });
});
