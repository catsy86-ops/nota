import { describe, expect, it } from "vitest";
import { moveOpenItem } from "./checklistOrder";

const item = (id: string, checked = false) => ({ id, text: id, checked });

describe("przeciąganie pozycji listy", () => {
  it("przenosi w dół i w górę wśród nieodhaczonych", () => {
    const items = [item("a"), item("b"), item("c")];
    expect(moveOpenItem(items, "a", "c").map((i) => i.id)).toEqual(["b", "c", "a"]);
    expect(moveOpenItem(items, "c", "a").map((i) => i.id)).toEqual(["c", "a", "b"]);
  });

  it("odhaczone zostają na swoich miejscach", () => {
    const items = [item("a"), item("x", true), item("b"), item("c")];
    expect(moveOpenItem(items, "c", "a").map((i) => i.id)).toEqual(["c", "x", "a", "b"]);
  });

  it("bez zmiany zwraca tę samą tablicę", () => {
    const items = [item("a"), item("b")];
    expect(moveOpenItem(items, "a", "a")).toBe(items);
    expect(moveOpenItem(items, "a", "nie-ma")).toBe(items);
    const withDone = [item("a"), item("x", true)];
    expect(moveOpenItem(withDone, "a", "x")).toBe(withDone);
  });
});

describe("przeciąganie rodzica z podzadaniami (B2.3)", () => {
  const it_ = (id: string, indent?: 1) => ({ id, text: id, checked: false, ...(indent ? { indent } : {}) });
  const ids = (l: { id: string }[]) => l.map((i) => i.id).join(",");
  const list = [it_("A"), it_("a1", 1), it_("a2", 1), it_("B"), it_("b1", 1), it_("C")];
  it("w dół: blok A ląduje za blokiem B", () => {
    expect(ids(moveOpenItem(list, "A", "b1"))).toBe("B,b1,A,a1,a2,C");
    expect(ids(moveOpenItem(list, "A", "C"))).toBe("B,b1,C,A,a1,a2");
  });
  it("w górę: blok C ląduje przed blokiem B, nie w środku jego podzadań", () => {
    expect(ids(moveOpenItem(list, "C", "b1"))).toBe("A,a1,a2,C,B,b1");
    expect(ids(moveOpenItem(list, "B", "a2"))).toBe("B,b1,A,a1,a2,C");
  });
  it("podzadanie dalej przesuwa się samo; upuszczenie na własne dziecko nic nie zmienia", () => {
    expect(ids(moveOpenItem(list, "a2", "a1"))).toBe("A,a2,a1,B,b1,C");
    expect(moveOpenItem(list, "A", "a1")).toBe(list);
  });
});
