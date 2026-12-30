import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { apkStore, useNewApk } from "@/lib/native/apkNews";
import { UpdateSettings } from "./UpdateSettings";

vi.mock("@/lib/native/platform", async (orig) => ({ ...(await orig<object>()), isPackagedApp: () => true, isStoreBuild: () => true }));
afterEach(cleanup);

it("wersja z Google Play nie pyta o wydania i nie pokazuje kropki nowej wersji", () => {
  apkStore.set({ at: 1, told: "", latest: "2099.1.1" });
  const Dot = () => <span data-testid="dot">{String(useNewApk())}</span>;
  render(<><UpdateSettings /><Dot /></>);
  expect(screen.getByText(/Nowe wersje instaluje Google Play/)).toBeTruthy();
  expect(screen.queryByRole("button")).toBeNull();
  expect(screen.queryByRole("switch")).toBeNull();
  expect(screen.getByTestId("dot").textContent).toBe("null");
});
