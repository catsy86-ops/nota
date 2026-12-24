import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { lightRows } from "./litRows";

const lit = () => [...document.querySelectorAll("[data-lit]")].map((el) => el.id);
/** Jedna klatka przy 60 Hz; zegar vitest podmienia też `requestAnimationFrame`. */
const frame = () => vi.advanceTimersByTime(16);

describe("lightRows — podświetlenie rzeczy oddanych przez „Cofnij” (3.8)", () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); document.body.innerHTML = ""; });

  it("znajduje kafel, wiersz tabeli i wiersz innej listy, a sąsiadów zostawia", () => {
    document.body.innerHTML = `
      <div id="kafel" data-note-id-wrap="a"></div><div id="obok" data-note-id-wrap="x"></div>
      <table><tbody><tr id="tabela" data-note-row="b"></tr></tbody></table>
      <ul><li id="wpis" data-row-id="c"></li></ul>`;
    lightRows(["a", "b", "c"]);
    expect(lit()).toEqual([]);
    frame();
    expect(lit()).toEqual(["kafel", "tabela", "wpis"]);
  });

  it("czeka na wiersz, który wraca kilka klatek później, i na jego kopię po zmianie grupy", () => {
    lightRows(["a"]);
    frame(); frame();
    document.body.innerHTML = '<li id="stary" data-row-id="a"></li>';
    frame();
    expect(lit()).toEqual(["stary"]);
    document.body.innerHTML = '<li id="nowy" data-row-id="a"></li>';
    frame();
    expect(lit()).toEqual(["nowy"]);
  });

  it("gaśnie samo, a po chwili przestaje szukać", () => {
    document.body.innerHTML = '<li id="r" data-row-id="a"></li>';
    lightRows(["a"]);
    frame();
    vi.advanceTimersByTime(1500);
    expect(lit()).toEqual([]);
    document.body.innerHTML = '<li id="r2" data-row-id="a"></li>';
    vi.advanceTimersByTime(500);
    expect(lit()).toEqual([]);
  });

  it("bez id nic nie robi i nie rusza fokusu", () => {
    document.body.innerHTML = '<button id="b">x</button><li data-row-id="a"></li>';
    document.getElementById("b")!.focus();
    lightRows([]);
    lightRows(["a"]);
    frame();
    expect(lit()).toHaveLength(1);
    expect(document.activeElement?.id).toBe("b");
  });
});
