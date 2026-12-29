import { describe, expect, it } from "vitest";
import { addShortage, bumpQty, bumpShortage, frequentShortages, type Shortage } from "./shortages";

const s = (id: string, text: string, at: number, status: Shortage["status"] = "missing", qty = ""): Shortage => ({ id, text, qty, status, at });

describe("szybkie braki (P1.4)", () => {
  it("częste: od najczęstszej, remis od ostatniej, jedna nazwa raz w ostatniej pisowni", () => {
    const a = [s("1", "Syfon 50", 1, "delivered"), s("2", "Taśma teflonowa", 5)];
    const b = [s("3", "syfon 50", 3), s("4", "Kolano 16", 4, "delivered"), s("5", "Taśma teflonowa", 2, "delivered")];
    expect(frequentShortages([a, b])).toEqual(["Taśma teflonowa", "syfon 50", "Kolano 16"]);
    expect(frequentShortages([a, b], 1)).toEqual(["Taśma teflonowa"]);
  });

  it("+1: otwarta pozycja dostaje większą ilość, inaczej nowa", () => {
    const list = [s("1", "Syfon 50", 1, "missing", "2 szt."), s("2", "Kolano 16", 1, "delivered", "4")];
    expect(bumpShortage(list, "syfon 50", 9).find((x) => x.id === "1")!.qty).toBe("3 szt.");
    const added = bumpShortage(list, "Kolano 16", 9, () => "n");
    expect(added).toHaveLength(3);
    expect(added[2]).toMatchObject({ id: "n", text: "Kolano 16", status: "missing", qty: "" });
  });

  it("bumpQty", () => {
    expect(bumpQty("")).toBe("2");
    expect(bumpQty("9 m")).toBe("10 m");
    expect(bumpQty("zwój")).toBe("zwój");
  });
});

it("nowa potrzeba na zamówiony materiał to nowa pozycja (przegląd 29.12, B4)", () => {
  const ordered = [{ id: "1", text: "Rura", qty: "50 m", status: "ordered" as const, at: 1 }];
  expect(addShortage(ordered, "rura", "20 m", 9, () => "n")).toMatchObject([{ id: "1", qty: "50 m", status: "ordered" }, { id: "n", qty: "20 m", status: "missing" }]);
  expect(bumpShortage(ordered, "Rura", 9, () => "n")).toHaveLength(2);
});
