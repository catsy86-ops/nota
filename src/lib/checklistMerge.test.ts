import { describe, expect, it } from "vitest";
import { mergeChecklist } from "./checklistMerge";

const i = (id: string, checked = false, text = id) => ({ id, text, checked });

describe("mergeChecklist", () => {
  const base = [i("a"), i("b"), i("c")];

  it("dopisane i odhaczone na drugim urządzeniu zostaje obok własnego odhaczenia", () => {
    const got = mergeChecklist(base, [i("a", true), i("b"), i("c")], [i("a"), i("x"), i("b", true), i("c")]);
    expect(got).toEqual([i("a", true), i("x"), i("b", true), i("c")]);
  });

  it("usunięte tutaj i usunięte tam znika; usunięte tam, ale poprawione tutaj, zostaje", () => {
    expect(mergeChecklist(base, [i("a"), i("c")], [i("a"), i("b"), i("c")])).toEqual([i("a"), i("c")]);
    expect(mergeChecklist(base, base, [i("a")])).toEqual([i("a")]);
    expect(mergeChecklist(base, [i("a"), i("b", false, "bb"), i("c")], [i("a")])).toEqual([i("a"), i("b", false, "bb")]);
  });

  it("pozycja z drugiego urządzenia dopisana na początku trafia na początek; wynik jest powtarzalny", () => {
    const current = [i("x"), ...base];
    const once = mergeChecklist(base, [...base, i("y")], current);
    expect(once.map((x) => x.id)).toEqual(["x", "a", "b", "c", "y"]);
    expect(mergeChecklist(current, once, current)).toEqual(once);
  });
});
