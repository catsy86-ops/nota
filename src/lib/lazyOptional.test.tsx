import { Suspense } from "react";
import { render, screen, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { lazyPart } from "./lazyOptional";

const error = vi.hoisted(() => vi.fn());
vi.mock("@/lib/notify", () => ({ toast: { error } }));

it("nieudane pobranie części zostawia resztę ekranu i mówi o tym w dymku", async () => {
  const Part = lazyPart<() => null>(() => Promise.reject(new Error("Failed to fetch dynamically imported module")));
  render(<div>reszta<Suspense fallback={null}><Part /></Suspense></div>);
  await waitFor(() => expect(error).toHaveBeenCalledWith("Nie wczytała się ta część aplikacji", expect.anything()));
  expect(screen.getByText("reszta")).toBeInTheDocument();
});
