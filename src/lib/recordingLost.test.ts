import { expect, it, vi } from "vitest";

const t = vi.hoisted(() => ({ error: vi.fn().mockReturnValue(7), dismiss: vi.fn(), save: vi.fn() }));
vi.mock("@/lib/notify", () => ({ toast: { error: t.error, dismiss: t.dismiss } }));
vi.mock("@/lib/downloadBlob", () => ({ downloadBlob: t.save }));
const { recordingLostToast } = await import("./recordingLost");

it("obiecuje odzyskanie tylko przy całych fragmentach, inaczej daje pobrać plik", async () => {
  const file = new File(["x"], "nagranie.webm");
  await recordingLostToast("Nie dodano pliku", "Brak miejsca.", file, async () => true);
  expect(t.error.mock.calls[0][1]).toMatchObject({ description: expect.stringContaining("będzie można je odzyskać") });
  expect(t.error.mock.calls[0][1]).not.toHaveProperty("action");
  await recordingLostToast("Nie dodano pliku", "Brak miejsca.", file, async () => false);
  const opts = t.error.mock.calls[1][1];
  expect(opts.description).not.toContain("odzyskać");
  expect(opts.duration).toBe(Infinity);
  const e = { preventDefault: vi.fn() };
  t.save.mockResolvedValueOnce("failed");
  opts.action.onClick(e);
  await Promise.resolve();
  expect(e.preventDefault).toHaveBeenCalled();
  expect(t.dismiss).not.toHaveBeenCalled();
  t.save.mockResolvedValueOnce("saved");
  opts.action.onClick(e);
  await vi.waitFor(() => expect(t.dismiss).toHaveBeenCalledWith(7));
  expect(t.save).toHaveBeenCalledWith(file, "nagranie.webm");
});
