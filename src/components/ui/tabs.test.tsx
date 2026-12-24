import { useState } from "react";
import { describe, expect, it } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "./tabs";

function Demo() {
  const [tab, setTab] = useState("a");
  return (
    <Tabs value={tab} onValueChange={setTab}>
      <TabsList variant="plain" aria-label="Sekcje" className="flex gap-1">
        <TabsTrigger variant="plain" value="a" className="text-xs">Linki</TabsTrigger>
        <TabsTrigger variant="plain" value="b" className="text-xs">Graf</TabsTrigger>
      </TabsList>
      {/* Jak w czytniku: jeden panel, którego treść zależy od zakładki. */}
      <TabsContent value={tab} data-testid="panel">{tab}</TabsContent>
    </Tabs>
  );
}

describe("Tabs — wariant plain (4.9)", () => {
  it("nie dokłada wyglądu toru ani karty, ale zostawia pierścień fokusu", () => {
    render(<Demo />);
    expect(screen.getByRole("tablist", { name: "Sekcje" }).className).toBe("flex gap-1");
    const tab = screen.getByRole("tab", { name: "Linki" });
    expect(tab.className).not.toMatch(/border|bg-card|elevation/);
    expect(tab.className).toContain("focus-visible:ring-2");
  });

  it("strzałka przechodzi do następnej zakładki i otwiera jej treść w tym samym panelu", async () => {
    render(<Demo />);
    const [a, b] = screen.getAllByRole("tab");
    const panel = screen.getByTestId("panel");
    await act(async () => a.focus());
    fireEvent.keyDown(a, { key: "ArrowRight" });
    await waitFor(() => expect(b).toHaveFocus());
    expect(b).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tabpanel", { name: "Graf" })).toBe(panel);
    expect(panel).toHaveTextContent("b");
    fireEvent.keyDown(b, { key: "ArrowRight" });
    await waitFor(() => expect(a).toHaveFocus());
  });
});
