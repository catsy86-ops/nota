import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cancelWaiting, showWhenFree } from "./toastWhenFree";

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { document.documentElement.removeAttribute("data-typing"); vi.useRealTimers(); document.body.innerHTML = ""; });
const openDialog = () => { document.body.innerHTML = '<div role="dialog" data-state="open"></div>'; };

it("bez okna pokazuje od razu, z oknem po jego zamknięciu", () => {
  const show = vi.fn();
  showWhenFree("a", show);
  expect(show).toHaveBeenCalledTimes(1);
  openDialog();
  showWhenFree("a", show);
  vi.advanceTimersByTime(5000);
  expect(show).toHaveBeenCalledTimes(1);
  document.body.innerHTML = "";
  vi.advanceTimersByTime(500);
  expect(show).toHaveBeenCalledTimes(2);
});

it("czeka też na koniec pisania, ale nie dłużej niż dwie minuty", () => {
  document.documentElement.setAttribute("data-typing", "");
  const show = vi.fn();
  showWhenFree("b", show);
  vi.advanceTimersByTime(119_000);
  expect(show).not.toHaveBeenCalled();
  vi.advanceTimersByTime(1_000);
  expect(show).toHaveBeenCalledTimes(1);
});

it("termin załatwiony w międzyczasie nie wyskakuje", () => {
  openDialog();
  const show = vi.fn();
  showWhenFree("c", show);
  cancelWaiting("c");
  document.body.innerHTML = "";
  vi.advanceTimersByTime(130_000);
  expect(show).not.toHaveBeenCalled();
});

it("okno otwarte pod widocznym dymkiem chowa go i oddaje po zamknięciu", () => {
  const show = vi.fn();
  const hide = vi.fn(() => true);
  showWhenFree("d", show, hide);
  openDialog();
  vi.advanceTimersByTime(300);
  expect(hide).toHaveBeenCalledTimes(1);
  document.body.innerHTML = "";
  vi.advanceTimersByTime(300);
  expect(show).toHaveBeenCalledTimes(2);
});

it("dymek zamknięty przed otwarciem okna nie wraca", () => {
  const show = vi.fn();
  showWhenFree("e", show, () => false);
  openDialog();
  vi.advanceTimersByTime(300);
  document.body.innerHTML = "";
  vi.advanceTimersByTime(130_000);
  expect(show).toHaveBeenCalledTimes(1);
});

it("samo pole z fokusem, bez otwartej klawiatury, nie wstrzymuje dymku", () => {
  document.body.innerHTML = "<input>";
  document.querySelector("input")!.focus();
  const show = vi.fn();
  showWhenFree("f", show);
  expect(show).toHaveBeenCalledTimes(1);
});
