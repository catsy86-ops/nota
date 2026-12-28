import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { PrintRoot } from "./PrintRoot";

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

it("odświeżenie rodzica w trakcie drukowania nie otwiera okna drugi raz, a koniec woła aktualną funkcję", () => {
  const print = vi.fn();
  vi.stubGlobal("print", print);
  const old = vi.fn(), now = vi.fn();
  const { rerender } = render(<PrintRoot onDone={() => old()}>raport</PrintRoot>);
  rerender(<PrintRoot onDone={() => now()}>raport</PrintRoot>);
  expect(print).toHaveBeenCalledTimes(1);
  expect(document.documentElement).toHaveClass("printing-report");
  window.dispatchEvent(new Event("afterprint"));
  expect(now).toHaveBeenCalledTimes(1);
  expect(old).not.toHaveBeenCalled();
  expect(document.documentElement).not.toHaveClass("printing-report");
  vi.unstubAllGlobals();
});
