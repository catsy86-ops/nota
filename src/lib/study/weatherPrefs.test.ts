import { renderHook } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { setWeatherOn, useWeatherOn } from "./weatherPrefs";

const store = vi.hoisted(() => ({ on: false }));
vi.mock("@/lib/native/platform", () => ({ isStoreBuild: () => store.on }));

it("wersja z Google Play nie pobiera pogody, nawet gdy przełącznik był włączony (np. w aplikacji z pliku)", () => {
  setWeatherOn(true);
  expect(renderHook(() => useWeatherOn()).result.current).toBe(true);
  store.on = true;
  expect(renderHook(() => useWeatherOn()).result.current).toBe(false);
});
