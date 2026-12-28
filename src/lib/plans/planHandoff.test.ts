import { beforeEach, describe, expect, it, vi } from "vitest";

const toast = vi.hoisted(() => vi.fn());
vi.mock("@/lib/notify", () => ({ toast }));

import { hiddenViewsStore, isViewShown } from "@/lib/hiddenViews";
import { openFileInPlans, PLANS_URL, takePlanHandoff } from "./planHandoff";

beforeEach(() => { hiddenViewsStore.set([]); toast.mockClear(); takePlanHandoff(); });

describe("plik z innej aplikacji do Planów", () => {
  it("odkłada plik i przechodzi na zakładkę", () => {
    const go = vi.fn();
    const file = new File(["x"], "rzut.pdf");
    openFileInPlans(file, go);
    expect(go).toHaveBeenCalledWith(PLANS_URL);
    expect(takePlanHandoff()?.file).toBe(file);
    expect(toast).not.toHaveBeenCalled();
  });

  it("schowaną zakładkę Plany włącza i mówi o tym, a innych nie rusza", () => {
    hiddenViewsStore.set(["plans", "debts"]);
    openFileInPlans(new File(["x"], "rzut.dxf"), vi.fn());
    expect(isViewShown(hiddenViewsStore.get(), "plans")).toBe(true);
    expect(isViewShown(hiddenViewsStore.get(), "debts")).toBe(false);
    expect(toast).toHaveBeenCalledTimes(1);
  });
});
