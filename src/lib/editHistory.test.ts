import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { HISTORY_LIMIT, TEXT_GROUP_MS, emptyHistory, rebaseHistory, rebaseText, recordEdit, redoEdit, undoEdit } from "./editHistory";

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

describe("rebaseText — tekst z drugiego urządzenia poza stosem Cofnij (Fala 1, 1.11)", () => {
  it("migawka równa stanowi sprzed zmiany peera dostaje jego tekst", () => {
    expect(rebaseText("ala", "ala", "ala ma kota")).toBe("ala ma kota");
  });

  it("zmiana peera przed własną poprawką i po niej trafia w starszą migawkę", () => {
    // Własna poprawka na końcu („!”), peer dopisał na początku.
    expect(rebaseText("Ala ma kota", "Ala ma kota!", "Dziś: Ala ma kota!")).toBe("Dziś: Ala ma kota");
    // Własna poprawka na początku („Dziś: ”), peer dopisał na końcu.
    expect(rebaseText("Ala ma kota", "Dziś: Ala ma kota", "Dziś: Ala ma kota i psa")).toBe("Ala ma kota i psa");
  });

  it("zmiana w tym samym miejscu co własna poprawka zostawia migawkę bez zmian (nie psuje treści)", () => {
    expect(rebaseText("Ala ma kota", "Ala ma psa", "Ala ma lisa")).toBe("Ala ma kota");
  });

  it("własne Cofnij nie zdejmuje tekstu peera: stos po zmianie peera cofa tylko własne kroki", () => {
    let h = emptyHistory<string>();
    h = recordEdit(h, "", "text", 0);
    h = recordEdit(h, "ala", "text", 5000);
    const remote = (v: string) => rebaseText(v, "ala ma", "peer: ala ma");
    h = rebaseHistory(h, remote);
    const r = undoEdit(h, remote("ala ma"));
    expect(r?.value).toBe("peer: ala");
  });

  it("własności: peer dopisuje na końcu, własna poprawka w środku — starsza migawka dostaje dokładnie jego dopisek", () => {
    const word = fc.string({ unit: fc.constantFrom("a", "b", "c", " "), minLength: 0, maxLength: 6 });
    // Tekst peera z osobnego alfabetu: przy powtórzonych znakach różnica dwóch tekstów bywa niejednoznaczna.
    const other = fc.string({ unit: fc.constantFrom("p", "q"), minLength: 0, maxLength: 5 });
    fc.assert(fc.property(word, word, word, word, other, (a, mid, z, own, peer) => {
      const snap = a + mid + z;
      const before = a + own + mid + z;
      return rebaseText(snap, before, before + peer) === snap + peer;
    }));
  });

  it("własności: peer dopisuje na początku — migawka dostaje go na początku", () => {
    const word = fc.string({ unit: fc.constantFrom("x", "y", " "), minLength: 0, maxLength: 5 });
    const other = fc.string({ unit: fc.constantFrom("p", "q"), minLength: 0, maxLength: 5 });
    fc.assert(fc.property(word, word, other, (core, own, peer) => {
      const snap = core;
      const before = core + own;
      return rebaseText(snap, before, peer + before) === peer + snap;
    }));
  });
  it("rebaseHistory nanosi zmianę na past i future, nie ruszając liczników", () => {
    let h = emptyHistory<string>();
    h = recordEdit(h, "a", "text", 0);
    h = recordEdit(h, "ab", "text", 5000);
    const u = undoEdit(h, "abc")!;
    const out = rebaseHistory(u.history, (s) => rebaseText(s, "abc", "abc+"));
    expect(out.past).toEqual(["a+"].map((x) => rebaseText("a", "abc", "abc+")));
    expect(out.future).toEqual([rebaseText("abc", "abc", "abc+")]);
    expect(out.lastKind).toBe(u.history.lastKind);
  });
});
