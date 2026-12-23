import { describe, expect, it } from "vitest";
import { newToday } from "./learnActions";
import { reviewCard } from "./srs";
import { buildRound, examPoolSize, examRound, FLASH_MISS, isFlash, scoreRound } from "./quiz";
import { cleanCustom } from "./custom";

const TODAY = "2026-12-23";
const YESTERDAY = "2026-12-22";

describe("nowe pytania dziennie (NA1)", () => {
  const ids = ["a", "b", "c-moje", "d"];

  it("limit 0 = same powtórki; własne pytania przed wbudowanymi", () => {
    expect(newToday({ review: {} }, ids, 0, TODAY)).toEqual([]);
    expect(newToday({ review: {} }, ids, 3, TODAY)).toEqual(["c-moje", "a", "b"]);
  });

  it("zaczęte dziś zmniejszają limit, zaczęte wcześniej nie", () => {
    const review = { a: reviewCard(undefined, true, TODAY), b: reviewCard(undefined, false, YESTERDAY) };
    expect(newToday({ review }, ids, 3, TODAY)).toEqual(["c-moje", "d"]);
    expect(newToday({ review }, ids, 1, TODAY)).toEqual([]);
  });

  it("pytanie powtórzone tego samego dnia dalej liczy się do limitu, a wczorajsze nie (audyt B14)", () => {
    const twice = reviewCard(reviewCard(undefined, false, TODAY), true, TODAY);
    const old = reviewCard(reviewCard(undefined, false, YESTERDAY), true, TODAY);
    expect(newToday({ review: { a: twice } }, ids, 1, TODAY)).toEqual([]);
    expect(newToday({ review: { a: old } }, ids, 1, TODAY)).toEqual(["c-moje"]);
  });
});

describe("fiszka (NA3)", () => {
  const raw = { kind: "question", id: "c-1", topic: "t", question: "Spadek kanalizacji?", correct: "2%", wrong: [], explanation: "" };
  const flash = { id: "c-1", topic: "t", question: "Spadek?", options: ["2%"] as [string], explanation: "" };
  const four = { id: "q", topic: "t", question: "?", options: ["a", "b", "c", "d"] as [string, string, string, string], explanation: "" };

  it("puste błędne odpowiedzi są poprawne, niepełne i brakujące nie", () => {
    expect(cleanCustom(raw)).toMatchObject({ correct: "2%", wrong: [] });
    expect(cleanCustom({ ...raw, wrong: ["1%"] })).toBeNull();
    expect(cleanCustom({ ...raw, wrong: undefined })).toBeNull();
  });

  it("wchodzi do rundy, a „Nie umiem” liczy się jako pomyłka", () => {
    const [q] = buildRound(1, new Set(), () => 0.5, [flash]);
    expect(isFlash(q)).toBe(true);
    expect(scoreRound([q], [q.correct])).toBe(1);
    expect(scoreRound([q], [FLASH_MISS])).toBe(0);
  });

  it("nie wchodzi do egzaminu", () => {
    expect(examRound(5, [flash, four], [], () => 0.5).map((q) => q.id)).toEqual(["q"]);
    expect(examPoolSize([flash, four], [])).toBe(1);
  });
});
